// The pult (public/glass) is native ES modules without a bundler: a wrong import name would only
// show up as a blank page in the browser. Check every named import against the target's exports,
// and that the service worker keeps every module for offline use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../public/glass');
const modules = fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => f.split(path.sep).join('/'));
const exportsOf = (file) => {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const names = [...text.matchAll(/^export (?:async )?(?:function\*?|const|let|class) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  // A bundled library (vendor/) exports a list: export{a as Marked,b as Renderer}.
  for (const m of text.matchAll(/export\s*\{([^}]+)\}/g)) names.push(...m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean));
  return new Set(names);
};

test('every named import in the pult exists in its module', () => {
  const problems = [];
  for (const file of modules) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const m of text.matchAll(/^import \{([^}]+)\} from '([^']+)';/gm)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[2]));
      if (!modules.includes(target)) { problems.push(`${file}: нет файла ${m[2]}`); continue; }
      const have = exportsOf(target);
      for (const name of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
        if (!have.has(name)) problems.push(`${file}: ${target} не экспортирует ${name}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

// Modules the pult actually loads: app.js and everything it imports (presets.js is kept only for
// old cached shells).
function reachable() {
  const seen = new Set(), todo = ['app.js'];
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const m of text.matchAll(/^import (?:\{[^}]+\} from )?'([^']+)';/gm)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])));
  }
  return [...seen];
}

test('the service worker caches every pult module', () => {
  const loaded = reachable();
  const sw = fs.readFileSync(path.resolve(root, '../sw.js'), 'utf8');
  const listed = new Set([.../const MODULES = \[([^\]]+)\]/.exec(sw)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
  assert.deepEqual(loaded.filter((m) => !listed.has(m)), []);
  assert.deepEqual([...listed].filter((m) => !loaded.includes(m)), []);
});
