import path from 'node:path';
import { pathToFileURL } from 'node:url';

// For operators and the isolated smoke test. Never print the contents of /api/state.
export async function readLocalHealth(port, { idle = false } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Неверный порт пульта');
  const opts = { redirect: 'error', signal: AbortSignal.timeout(2500) };
  const base = `http://127.0.0.1:${port}`;
  const [shell, api] = await Promise.all([
    fetch(`${base}/app`, opts),
    fetch(`${base}/api/state`, { ...opts, headers: { 'x-mf-client': '1' } }),
  ]);
  if (!shell.ok || !shell.headers.get('content-type')?.includes('text/html') || !api.ok) throw new Error('Пульт или API не отвечает');
  // Consume the HTML: a truncated response is not healthy.
  const html = await shell.text();
  if (!/<html[\s>]/i.test(html)) throw new Error('Пульт вернул неполную страницу');
  const state = await api.json();
  if (!Array.isArray(state?.running) || typeof state.paused !== 'boolean') throw new Error('API пульта вернул неожиданный ответ');
  if (idle) {
    const res = await fetch(`${base}/api/home`, { ...opts, signal: AbortSignal.timeout(2500), headers: { 'x-mf-client': '1' } });
    if (!res.ok) throw new Error('Не удалось проверить очередь');
    const home = await res.json();
    if (!Array.isArray(home?.running)) throw new Error('Не удалось проверить очередь');
    if (state.running.length || home.running.length) throw new Error('Есть активные задачи или очередь');
  }
  return { running: state.running.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await readLocalHealth(Number(process.argv[2]), { idle: process.argv[3] === '--idle' });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
