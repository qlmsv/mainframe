import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
let failed = false;
function walk(dir) {
  for (const item of fs.readdirSync(dir, {withFileTypes:true})) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) { if (!['personal','node_modules','vendor'].includes(item.name)) walk(file); }
    else if (item.isFile() && /\.(js|mjs|cjs)$/.test(item.name)) {
      if (spawnSync(process.execPath,['--check',file],{stdio:'inherit'}).status !== 0) failed = true;
    }
  }
}
for (const d of ['src','public','scripts','test']) walk(d);
if (failed) process.exitCode = 1;
