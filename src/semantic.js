// Meaning search over the recall index: every document is cut into ~700-character pieces, each
// piece becomes a vector from a small local model (embed-worker.js). «Соглашение с Аней» then
// finds «договор с Михаилом» even with no word in common. No cloud, no subscription use.
// The model process starts on demand and quits after 5 idle minutes to give the memory back.
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { all, get, run, addLog, kvGet, kvSet, transaction } from './db.js';
import { DATA_DIR, config } from './config.js';
import { logged } from './oops.js';

const CHUNK = 700;
const MAX_CHUNKS = 30;
const IDLE_MS = 5 * 60000; // the server has 1.8 GB; the model holds ~550 MB
const DIM = 384;

// The same cut every time, so a piece's text is found again from its number.
export function chunksOf(title, body) {
  const text = String(body || '');
  const out = [];
  for (let i = 0; i < text.length && out.length < MAX_CHUNKS; i += CHUNK) {
    let piece = text.slice(i, i + CHUNK + 80); // a small overlap keeps a sentence on the border whole
    out.push(`${title ? `${title}\n` : ''}${piece}`);
  }
  return out;
}

// ---------- the model process ----------
let current = null;
let warm = false;
let seq = 0;
let stopping = false;
let firstTick = null;
let indexTimer = null;
let indexTask = null;
const children = new Set();

function retire(state, error, terminate = true) {
  clearTimeout(state.idleTimer);
  for (const w of state.waiting.values()) w.reject(error);
  state.waiting.clear();
  if (current === state) { current = null; warm = false; }
  if (terminate && !state.terminating) {
    state.terminating = true;
    state.child.kill();
  }
}

function scheduleIdle(state) {
  clearTimeout(state.idleTimer);
  if (stopping || current !== state || state.waiting.size) return;
  state.idleTimer = setTimeout(() => retire(state, new Error('Модель поиска по смыслу выгружена')), IDLE_MS).unref();
}

function worker() {
  if (current) return current;
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'embed-worker.js');
  const child = fork(file, [], { env: { ...process.env, EMBED_CACHE: path.join(DATA_DIR, 'models') }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  const state = { child, waiting: new Map(), idleTimer: null, closed: null, terminating: false };
  current = state;
  children.add(state);
  state.closed = new Promise((resolve) => child.once('close', () => {
    children.delete(state);
    retire(state, new Error('Модель поиска по смыслу остановилась'), false);
    resolve();
  }));
  // An asynchronous spawn or IPC error is not an unhandled EventEmitter error.
  child.on('error', (e) => retire(state, e));
  child.once('disconnect', () => retire(state, new Error('Связь с моделью поиска по смыслу потеряна')));
  child.once('exit', () => retire(state, new Error('Модель поиска по смыслу остановилась'), false));
  try { os.setPriority(child.pid, 10); } catch { /* optional */ }
  child.stderr?.on('data', (d) => {
    const s = String(d);
    if (stopping || !/error/i.test(s) || /warn/i.test(s)) return;
    try { addLog('error', `Поиск по смыслу: ${s.slice(0, 160)}`); } catch { /* logging must not crash the process */ }
  });
  child.on('message', (m) => {
    const w = state.waiting.get(m?.id);
    if (current !== state || !w) return;
    state.waiting.delete(m.id);
    if (m.error) w.reject(new Error(m.error));
    else if (m.dims?.[0] !== w.count || m.dims?.[1] !== DIM || !Array.isArray(m.data) || m.data.length !== w.count * DIM) {
      w.reject(new Error('Неверный формат ответа модели поиска по смыслу'));
    } else {
      warm = true;
      const vecs = [];
      for (let i = 0; i < w.count; i++) vecs.push(Float32Array.from(m.data.slice(i * DIM, (i + 1) * DIM)));
      w.resolve(vecs);
    }
    scheduleIdle(state);
  });
  return state;
}

async function embed(texts, timeout = 120000) {
  if (stopping) throw new Error('Поиск по смыслу останавливается');
  const state = worker();
  clearTimeout(state.idleTimer);
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      // UI deadlines can be much shorter than a cold model load. Do not kill a healthy
      // worker just because a foreground search stopped waiting for this one answer.
      state.waiting.delete(id);
      reject(new Error('Поиск по смыслу не ответил вовремя'));
      scheduleIdle(state);
    }, timeout);
    state.waiting.set(id, {
      count: texts.length,
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    try { state.child.send({ id, texts }, (e) => { if (e) retire(state, e); }); }
    catch (e) { retire(state, e); }
  });
}

export const semanticWarm = () => warm;
export function warmUp() { if (config.semantic && !current && !stopping) embed(['query: привет']).catch(logged('Векторы: прогрев')); }

export async function stopSemantic() {
  stopping = true;
  clearTimeout(firstTick);
  clearInterval(indexTimer);
  const remaining = [...children];
  for (const state of remaining) retire(state, new Error('Поиск по смыслу останавливается'));
  const force = setTimeout(() => {
    for (const { child } of children) child.kill('SIGKILL');
  }, 1000).unref();
  try { await Promise.allSettled([...remaining.map((state) => state.closed), indexTask]); }
  finally { clearTimeout(force); }
}

// ---------- vectors in memory (a few MB) ----------
let cache = null; // doc_id -> [{ chunk, vec }]
function loadCache() {
  if (cache) return cache;
  cache = new Map();
  for (const r of all('SELECT doc_id, chunk, vec FROM recall_vec')) {
    const v = new Float32Array(r.vec.buffer.slice(r.vec.byteOffset, r.vec.byteOffset + r.vec.byteLength));
    if (!cache.has(r.doc_id)) cache.set(r.doc_id, []);
    cache.get(r.doc_id).push({ chunk: r.chunk, vec: v });
  }
  return cache;
}

// ---------- indexing ----------
let busy = false;
export async function indexVectors({ maxDocs = 60 } = {}) {
  if (!config.semantic) return 0;
  if (busy || stopping) return 0;
  busy = true;
  let done = 0;
  try {
    const docs = all(`SELECT d.id, d.title, d.body FROM recall_docs d LEFT JOIN recall_vec_done v ON v.doc_id = d.id
      WHERE v.doc_id IS NULL ORDER BY d.at DESC LIMIT ?`, maxDocs);
    for (const d of docs) {
      const pieces = chunksOf(d.title, d.body);
      const vecs = [];
      for (let i = 0; i < pieces.length; i += 8) vecs.push(...await embed(pieces.slice(i, i + 8).map((p) => `passage: ${p}`)));
      // The document may have changed while it was being embedded: then it waits for the next pass.
      if (stopping) break;
      const still = get('SELECT body, title FROM recall_docs WHERE id = ?', d.id);
      if (!still || still.body !== d.body || still.title !== d.title) continue;
      // A document's vectors are replaced all at once: a crash midway must not leave half of them.
      transaction(() => {
        run('DELETE FROM recall_vec WHERE doc_id = ?', d.id);
        vecs.forEach((v, i) => run('INSERT INTO recall_vec (doc_id, chunk, vec) VALUES (?, ?, ?)', d.id, i, Buffer.from(v.buffer)));
        run('INSERT OR IGNORE INTO recall_vec_done (doc_id) VALUES (?)', d.id);
      });
      if (cache) cache.set(d.id, vecs.map((vec, chunk) => ({ chunk, vec })));
      done++;
    }
    // Deleted or changed documents: drop their stale vectors from memory too.
    if (!stopping && cache && docs.length < maxDocs) {
      const live = new Set(all('SELECT doc_id FROM recall_vec_done').map((r) => r.doc_id));
      for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
    }
  } catch (e) {
    if (!stopping) addLog('error', `Поиск по смыслу, индексация: ${e.message.slice(0, 150)}`);
  } finally {
    busy = false;
  }
  return done;
}

export const vectorStats = () => ({
  docs: get('SELECT COUNT(*) AS n FROM recall_vec_done').n,
  pieces: get('SELECT COUNT(*) AS n FROM recall_vec').n,
  waiting: get('SELECT COUNT(*) AS n FROM recall_docs d LEFT JOIN recall_vec_done v ON v.doc_id = d.id WHERE v.doc_id IS NULL').n,
  modelLoaded: warm,
});

// Indexing runs when the model is loaded anyway, and at least every 30 minutes; a big backlog
// (first start) is worked through in one go.
export function startSemantic() {
  if (stopping || indexTimer) return;
  const index = async () => {
    const due = Date.now() - kvGet('semantic_index_at', 0) > 30 * 60000;
    if (!warm && !due) return;
    kvSet('semantic_index_at', Date.now());
    let n;
    do { n = await indexVectors(); } while (!stopping && n >= 60);
  };
  const tick = () => {
    if (stopping || indexTask) return;
    indexTask = index().catch((e) => {
      if (!stopping) addLog('error', `Поиск по смыслу, индексация: ${e.message.slice(0, 150)}`);
    }).finally(() => { indexTask = null; });
  };
  firstTick = setTimeout(tick, 90000).unref();
  indexTimer = setInterval(tick, 3 * 60000).unref();
}

// ---------- search ----------
const dot = (a, b) => { let s = 0; for (let i = 0; i < DIM; i++) s += a[i] * b[i]; return s; };

// Best-matching documents by meaning: [{ id, score, chunk }]. Cold model and wait = false: [] at
// once (the caller falls back to word search) and the model starts loading for next time.
// only: a Set of document ids to search among (for example, only memory notes).
export async function semanticSearch(query, { limit = 10, wait = true, timeout = 20000, only = null } = {}) {
  if (!config.semantic || stopping || !String(query || '').trim()) return [];
  if (!warm && !wait) { warmUp(); return []; }
  const [q] = await embed([`query: ${String(query).slice(0, 1500)}`], timeout);
  if (stopping) return [];
  const scored = [];
  for (const [id, pieces] of loadCache()) {
    if (only && !only.has(id)) continue;
    let best = -1; let chunk = 0;
    for (const p of pieces) { const s = dot(q, p.vec); if (s > best) { best = s; chunk = p.chunk; } }
    scored.push({ id, score: best, chunk });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
