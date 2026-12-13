// Separate synthetic preview. Never touches the current dashboard or a remote server.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || '/tmp/mainframe-style-preview');
if (out.startsWith(resolve(root, 'public')) || out === root) throw Error('Choose a private output directory');
await mkdir(out, { recursive: true });
const result = await build({
  entryPoints: [resolve(root, 'public/glass/preview/app.js')],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'safari15.4',
  legalComments: 'inline',
  metafile: true,
  plugins: [
    {
      name: 'synthetic',
      setup(b) {
        b.onResolve({ filter: /^\.\/transport\.js$/ }, () => ({
          path: resolve(root, 'scripts/pult-preview-demo.js'),
        }));
        b.onLoad({ filter: /demo\/mock\/server\.js$/ }, async ({ path }) => ({
          contents: (await readFile(path, 'utf8'))
            .replace(
              "const KEY = 'demo_db_v1';",
              "const localStorage={getItem:()=>null,setItem(){},removeItem(){}};\nconst KEY='preview_memory_only';",
            )
            .replace('new URL(url, location.origin)', "new URL(url,'https://synthetic.invalid')"),
          loader: 'js',
        }));
      },
    },
  ],
});
if (Object.keys(result.metafile.inputs).some((p) => p.endsWith('preview/transport.js')))
  throw Error('Live transport present in synthetic build');
if (Object.keys(result.metafile.inputs).some((p) => /glass\/views\/|glass\/render\.js/.test(p)))
  throw Error('Legacy view imported');
const css =
  (await readFile(resolve(root, 'public/glass/style.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '') +
  '\n' +
  (await readFile(resolve(root, 'public/glass/preview/preview.css'), 'utf8'));
const js = result.outputFiles[0].text.replaceAll('ждёт Кая', 'ждёт Алекса').replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html><html lang="ru" data-theme="glass"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; form-action 'none'; base-uri 'none'">
<title>Пульт · Отдельный вариант · Демо</title><style>${css}</style></head><body class="pv-body"><div class="bg"></div><div id="preview"></div><div id="pv-notice" role="status" aria-live="polite"></div><script>${js}</script></body></html>`;
await writeFile(resolve(out, 'Pult-Preview.html'), html);
console.log('Built separate synthetic preview', out);
