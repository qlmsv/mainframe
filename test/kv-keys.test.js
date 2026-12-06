import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { KV_KEYS } from '../src/kv-keys.js';

test('every kv key used in src/ (and its subfolders) is listed in src/kv-keys.js', () => {
  const dir = path.resolve(import.meta.dirname, '../src');
  const used = new Set();
  for (const f of fs.readdirSync(dir, { recursive: true }).filter((x) => x.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of text.matchAll(/kv(?:Get|Set)\('([^']+)'/g)) used.add(m[1]);
    // Keys kept in a constant: const SUBS = 'push_subs'; ... kvGet(SUBS)
    for (const m of text.matchAll(/kv(?:Get|Set)\(([A-Z_]+)\b/g)) {
      const def = new RegExp(`const ${m[1]} = '([^']+)'`).exec(text);
      if (def) used.add(def[1]);
    }
  }
  const missing = [...used].filter((k) => !Object.hasOwn(KV_KEYS, k));
  assert.deepEqual(missing, [], 'добавь ключ и его смысл в src/kv-keys.js');
  const stale = Object.keys(KV_KEYS).filter((k) => !used.has(k));
  assert.deepEqual(stale, [], 'ключ больше не используется: убери его из src/kv-keys.js');
});
