#!/usr/bin/env node
// Builds the open demo of the pult: a static copy of public/glass where every /api call is answered in the
// browser by demo/mock (invented data, changes kept in localStorage). No server, no real data.
//   node scripts/build-demo.mjs [outDir]           build into outDir (default demo/dist), then check it
//   node scripts/build-demo.mjs --check [outDir]   only check: grep the result for personal data
// Extra words to check for (names of real clients and so on) can be listed one per line in
// personal/demo-denylist.txt: that file stays out of git, the build fails if any of them shows up.
// Only public/ and demo/ are copied: never data/, personal/ or the database.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const OUT = path.resolve(ROOT, args.find((a) => !a.startsWith('--')) || 'demo/dist');
const MOCK = ['boot.js', 'server.js', 'seed.js', 'replies.js'];

// Owner-specific words in the pult's source (comments, one status value, a placeholder path) become the
// demo owner's. The status value must match demo/mock/seed.js (WAIT).
const REPLACE = [
  [/ждёт Кая/g, 'ждёт Алекса'],
  [/(?<![\p{L}])Кая(?![\p{L}])/gu, 'Алекса'],
  [/(?<![\p{L}])Каю(?![\p{L}])/gu, 'Алексу'],
  [/(?<![\p{L}])Каем(?![\p{L}])/gu, 'Алексом'],
  [/(?<![\p{L}])Кай(?![\p{L}])/gu, 'Алекс'],
  [/(?<![\p{L}])Kai(?![\p{L}])/gu, 'Owner'],
  [/Некита/g, 'Милы'], [/Некит/g, 'Мила'],
  [/\/Users\/kulmashev(\/Assistant)?/g, '/home/alex'],
  [/\.kai\b/g, '.own'],
  [/Крипто-бот на Bybit/g, 'Крипто-бот на бирже'], [/Ключи Bybit/g, 'Ключи биржи'],
];
// Whole-line comments carry notes about the owner and dates of his decisions: not needed in the demo.
function stripJs(src) {
  const out = []; let inBlock = false;
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (inBlock) { if (t.includes('*/')) inBlock = false; continue; }
    if (t.startsWith('//')) continue;
    if (t.startsWith('/*') && !t.includes('*/')) { inBlock = true; continue; }
    if (t.startsWith('/*') && t.endsWith('*/')) continue;
    out.push(line);
  }
  return out.join('\n');
}
const stripCss = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '');
const transform = (text) => REPLACE.reduce((s, [re, to]) => s.replace(re, to), text);

// Must never appear in the built demo: the owner's name and logins, phones, @-handles, tokens, his banks and city.
const PHONE = /(?<![\d.])(?:\+\d{1,3}[\s-]?)?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?![\d.])/;
const FORBIDDEN = [
  /qulmashev|kulmashev|qlmsv|кулмашев/i, /(?<![\p{L}])ка[йяюе](?![\p{L}])|(?<![\p{L}])каем(?![\p{L}])/iu, /\bkai\b/i, /kai-it/i, /некит/i,
  PHONE, /@(?!media|keyframes|import|font-face|supports|container|layer|property|charset|page|namespace)[a-z][\w.]{3,}/i,
  /\b(sk-[a-z0-9-]{10,}|ghp_[a-z0-9]{20,}|xox[bp]-[\w-]{10,}|\d{8,10}:[\w-]{30,}|EAA[\w]{20,}|AIza[\w-]{30,})/i,
  /BIDV|(?<!\/)bybit|T-?Банк|Нячанг|Asia\/Saigon/i,
];
// Placeholders and invented addresses that are fine inside the demo.
const ALLOW = [/^@telegram$/, /^@[\w-]+\.example$/];

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function denylist() {
  const f = path.join(ROOT, 'personal/demo-denylist.txt');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').map((x) => x.trim()).filter((x) => x.length >= 4 && !x.startsWith('#'))
    .map((w) => new RegExp(`(?<![\\p{L}])${escRe(w)}(?![\\p{L}])`, 'iu'));
}

export function check(dir) {
  const hits = [], extra = denylist();
  for (const f of walk(dir)) {
    if (!/\.(js|mjs|css|html|json|webmanifest|svg|txt)$/.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    // Third-party libraries (glass/vendor) carry no owner data: only the fixed patterns, not the private word list.
    const own = f.includes(`${path.sep}vendor${path.sep}`) ? [] : extra;
    text.split('\n').forEach((line, i) => {
      for (const re of [...FORBIDDEN, ...own]) {
        const m = re.exec(line);
        if (!m || ALLOW.some((a) => a.test(m[0]))) continue;
        // Numbers in SVG paths and CSS are not phones.
        if (re === PHONE && (/\.(css|svg)$/.test(f) || /<path|<svg|viewBox| d="|points=/.test(line))) continue;
        // Words from the private list are reported without the word itself.
        hits.push(`${path.relative(dir, f)}:${i + 1}: ${extra.includes(re) ? '(слово из списка)' : m[0].slice(0, 40)}`);
      }
    });
  }
  return hits;
}

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'glass'), { recursive: true });
  // The pult itself.
  const GL = path.join(ROOT, 'public/glass');
  for (const f of walk(GL)) {
    const rel = path.relative(GL, f);
    if (rel === 'presets.js' || rel === 'index.html') continue;
    const to = path.join(OUT, 'glass', rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    let text = fs.readFileSync(f, 'utf8');
    if (f.endsWith('.js')) text = stripJs(text);
    if (f.endsWith('.css')) text = stripCss(text);
    fs.writeFileSync(to, transform(text));
  }
  fs.writeFileSync(path.join(OUT, 'glass/presets.js'), '');
  // The cat (assistant's face) and icons.
  fs.writeFileSync(path.join(OUT, 'spark.js'), transform(stripJs(fs.readFileSync(path.join(ROOT, 'public/spark.js'), 'utf8'))));
  for (const f of fs.readdirSync(path.join(ROOT, 'public'))) if (/^icon.*\.(png|svg)$/.test(f)) fs.copyFileSync(path.join(ROOT, 'public', f), path.join(OUT, f));
  // The pretend mainframe.
  fs.mkdirSync(path.join(OUT, 'demo'), { recursive: true });
  for (const f of MOCK) fs.writeFileSync(path.join(OUT, 'demo', f), stripJs(fs.readFileSync(path.join(ROOT, 'demo/mock', f), 'utf8')));
  // The page: no Telegram script, no install manifest, the mock loads before the pult.
  let html = fs.readFileSync(path.join(GL, 'index.html'), 'utf8');
  html = html
    .replace(/\s*<script src="https:\/\/telegram\.org[^>]*><\/script>/, '')
    .replace(/\s*<link rel="manifest"[^>]*>/, '')
    .replace('<title>Пульт</title>', '<title>Пульт ИИ-команды: демо</title>\n<meta name="description" content="Открытое демо пульта: ИИ-сотрудники, продажи, маркетинг и деньги малого бизнеса. Данные вымышленные.">\n<meta property="og:title" content="Пульт ИИ-команды: демо">\n<meta property="og:description" content="Кликабельное демо пульта на вымышленных данных">')
    .replace('<script type="module" src="/glass/app.js"></script>', '<script type="module" src="/demo/boot.js"></script>\n<script type="module" src="/glass/app.js"></script>')
    .replace('>В</span>', '>А</span>');
  fs.writeFileSync(path.join(OUT, 'index.html'), transform(html));
  fs.writeFileSync(path.join(OUT, 'vercel.json'), `${JSON.stringify({
    headers: [{ source: '/(.*)', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] }],
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n');
}

if (!checkOnly) build();
const hits = check(OUT);
if (hits.length) { console.error(`Найдено в демо (${hits.length}):\n${hits.slice(0, 50).join('\n')}`); process.exit(1); }
console.log(`${checkOnly ? 'Проверено' : 'Собрано'}: ${path.relative(ROOT, OUT) || OUT}, личных данных не найдено`);
