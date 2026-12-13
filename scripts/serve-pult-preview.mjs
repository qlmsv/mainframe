// Serves only the self-contained synthetic file, never the checkout or an API.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
const local = (ip) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
const interfaces = Object.entries(networkInterfaces())
  .filter(([name]) => /^en\d+$/.test(name))
  .flatMap(([, list]) => list);
const wifi = interfaces.find((x) => x.family === 'IPv4' && !x.internal && local(x.address));
const host = process.argv.includes('--wifi') ? wifi?.address : '127.0.0.1';
if (!host) throw Error('Локальная сеть Wi-Fi недоступна');
const html = await readFile('/tmp/mainframe-style-preview/Pult-Preview.html', 'utf8');
if (!html.includes("connect-src 'none'") || !html.includes('Отдельный вариант'))
  throw Error('Сначала собери синтетическое демо');
const route = '/' + randomBytes(18).toString('hex') + '/app';
const server = createServer((req, res) => {
  if (
    (req.socket.remoteAddress !== '127.0.0.1' && !local(req.socket.remoteAddress)) ||
    req.url !== route ||
    req.method !== 'GET'
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(html);
});
server.listen(0, host, () => console.log('http://' + host + ':' + server.address().port + route));
setTimeout(() => server.close(), 15 * 60 * 1000).unref();
