// Build a self-contained private demo. The production transport is excluded at build time.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild');
const root = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] || '/tmp/pult2-final');
await mkdir(out, { recursive: true });
const bundle = await build({
  entryPoints: [resolve(root, 'app.js')],
  bundle: true,
  platform: 'browser',
  target: 'safari15.4',
  write: false,
  metafile: true,
  plugins: [
    {
      name: 'offline',
      setup(b) {
        b.onResolve({ filter: /^\.\/transport\.js$/ }, () => ({ path: resolve(root, 'offline.js') }));
        b.onLoad({ filter: /mock\/seed\.js$/ }, async ({ path }) => ({
          contents: (await readFile(path, 'utf8'))
            .replace(/ {2}const school = [\s\S]*?(?= {2}\/\* -+ Trading)/, '')
            .replace('meet, school, trading', 'meet, trading'),
          loader: 'js',
        }));
        b.onLoad({ filter: /mock\/server\.js$/ }, async ({ path }) => {
          const raw = await readFile(path, 'utf8');
          const contents = raw
            .replace(
              'import { ASSISTANT, OWNER, WAIT, seed }',
              'import { ASSISTANT, OWNER, WAIT, seed as initial }',
            )
            .replace('const KEY =', (await readFile(resolve(root, 'fixture.txt'), 'utf8')) + '\nconst KEY =')
            .replace('new URL(url, location.origin)', "new URL(url, 'https://demo.invalid')")
            .replace("route('GET', '/api/school', () => db.school);", '');
          return { contents, loader: 'js' };
        });
      },
    },
  ],
});
if (Object.keys(bundle.metafile.inputs).some((k) => k.endsWith('/transport.js')))
  throw Error('Network adapter in demo');
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(resolve(root, 'app.css'), 'utf8');
await writeFile(
  resolve(out, 'Pult-2-Safari.html'),
  `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Пульт · Демо</title><style>${css}</style><body><div id="app"></div><div id="notice" role="status"></div><script>${js}</script></body></html>`,
);
console.log('Offline demo:', out);
