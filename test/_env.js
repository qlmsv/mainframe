// Every test file imports this first: a throwaway data folder, no bot, no Telegram, no tunnel.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mf-test-'));
process.env.BOT_TOKEN = '';
process.env.TELEGRAM_SESSION_STRING = '';
process.env.TUNNEL = 'off';
process.env.TOOL_ROUTING = 'true';
// «Что сейчас» takes its first step by rule: no model call from tests.
process.env.FOCUS_STEPS = 'rule';
// A made-up product that is not the owner's: its releases need a direct «да».
process.env.DEPLOY_ASK_RE = 'client-prod';
process.env.KEEP_ASK_RE = '';
// The throwaway folder goes when the test ends: hundreds of them filled /tmp (audit 6.12.2026).
process.on('exit', () => { try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch { /* best effort */ } });
