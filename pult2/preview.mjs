// Private physical-device review. No application server, API, repo directory or filesystem routes.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
const local = (ip) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
const available = Object.entries(networkInterfaces())
  .filter(([name]) => /^en\d+$/.test(name))
  .flatMap(([, entries]) => entries)
  .filter((x) => x.family === 'IPv4' && !x.internal && local(x.address));
const host = process.argv.includes('--wifi') ? available.at(0)?.address : '127.0.0.1';
if (!host) throw Error('Нет локального подключения Wi-Fi');
const html = await readFile('/tmp/pult2-final/Pult-2-Safari.html', 'utf8');
if (!html.includes("connect-src 'none'") || !html.includes('Пульт · Демо') || /<script[^>]* src=/.test(html))
  throw Error('Нужна автономная демосборка');
const address = '/' + randomBytes(18).toString('hex') + '/app';
const server = createServer((req, res) => {
  const peer = req.socket.remoteAddress;
  if ((!local(peer) && peer !== '127.0.0.1') || req.url !== address || req.method !== 'GET') {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  });
  res.end(html);
});
server.listen(0, host, () => console.log('http://' + host + ':' + server.address().port + address));
setTimeout(() => server.close(), 15 * 60 * 1000).unref();
