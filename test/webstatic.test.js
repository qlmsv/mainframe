import './_env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { staticPublic, resolveStatic } from '../src/webstatic.js';

test('the dashboard shell and showcase pages are public', () => {
  for (const p of ['/', '/index.html', '/glass/', '/glass/app.js', '/glass/style.css', '/glass/presets.js', '/promo/', '/spark.js', '/icon.svg', '/manifest.webmanifest', '/me/', '/me', '/me/me.js', '/tour/', '/setup/', '/setup/setup.js']) {
    assert.equal(staticPublic(p), true, p);
  }
});
test('everything else needs the token', () => {
  for (const p of ['/journey/', '/journey', '/journey/map/x.png', '/shots/design-3/', '/variants2/1/', '/characters/', '/media/a.mp4', '/me/../journey/', '/%2e%2e/.env', '/meme/', '/nextx/', '/next/', '/app.js', '/glass/../journey/']) {
    assert.equal(staticPublic(p), false, p);
  }
});

test('personal/public is served over public/, nothing outside the roots', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-static-'));
  const mine = path.join(tmp, 'personal-public'), shared = path.join(tmp, 'public');
  const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  put(path.join(shared, 'glass', 'presets.js'), 'shared');
  put(path.join(shared, 'glass', 'app.js'), 'app');
  put(path.join(mine, 'glass', 'presets.js'), 'mine');
  put(path.join(mine, 'deck', 'index.html'), 'deck');
  put(path.join(mine, 'empty', 'x.txt'), 'x');
  put(path.join(tmp, 'secret.txt'), 'no');
  const roots = [mine, shared];
  assert.deepEqual(resolveStatic(roots, '/glass/presets.js'), { root: mine, file: path.join(mine, 'glass', 'presets.js') });
  assert.deepEqual(resolveStatic(roots, '/glass/app.js'), { root: shared, file: path.join(shared, 'glass', 'app.js') });
  assert.deepEqual(resolveStatic(roots, '/deck'), { root: mine, dir: path.join(mine, 'deck'), file: path.join(mine, 'deck', 'index.html') });
  assert.equal(resolveStatic(roots, '/empty/').file, null);
  for (const p of ['/nope.js', '/../secret.txt', '/%2e%2e/secret.txt', '/glass/../../secret.txt', '/%E0%A4%A', '/']) assert.equal(resolveStatic(roots, p), null, p);
  // A missing personal/public/ is fine: public/ alone.
  assert.equal(resolveStatic([path.join(tmp, 'none'), shared], '/glass/presets.js').root, shared);
});
