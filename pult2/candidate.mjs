// Produces a private staging directory, never changes public/ or deploys anything.
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild');
const root = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] || '/tmp/pult2-candidate');
if (out.startsWith(resolve(root, '..'))) throw Error('Select a staging directory outside this checkout');
await mkdir(out, { recursive: true });
const bundle = await build({
  entryPoints: [resolve(root, 'app.js')],
  bundle: true,
  write: false,
  target: 'safari15.4',
  platform: 'browser',
  metafile: true,
});
if (Object.keys(bundle.metafile.inputs).some((k) => k.includes('mock/') || k.endsWith('offline.js')))
  throw Error('Demo in candidate');
const js = bundle.outputFiles[0].text;
const css = await readFile(resolve(root, 'app.css'), 'utf8');
const version = createHash('sha256').update(js).update(css).digest('hex').slice(0, 12);
await writeFile(resolve(out, 'app.js'), js);
await writeFile(resolve(out, 'app.css'), css);
await writeFile(
  resolve(out, 'index.html'),
  `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#142f29">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon-180.png">
<title>Пульт</title><link rel="stylesheet" href="/glass/app.css?v=${version}">
<script defer src="https://telegram.org/js/telegram-web-app.js"></script><script defer src="/glass/app.js?v=${version}"></script>
</head><body><div id="app"></div><div id="notice" role="status"></div></body></html>`,
);
console.log('Candidate', out, version);
