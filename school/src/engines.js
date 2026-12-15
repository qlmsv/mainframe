// How the curator reaches Claude.
// - "claude": the Claude login already on the server (the one the mainframe's agents use), through
//   the Claude Agent SDK, with every tool switched off: the curator only reads the text it is given.
// - "api": a Claude API key, through the Messages API with prompt caching.
import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import path from 'node:path';

/**
 * @typedef {{ system: string, knowledge: string, history: Array<{ role: string, content: string }>, question: string }} Ask
 * @typedef {{ name: string, complete: (ask: Ask) => Promise<{ text: string, refused: boolean }> }} Engine
 */

/** @param {import('./config.js').Config} config @returns {Engine} */
export function pickEngine(config) {
  const { curator } = config;
  const kind = curator.engine || (curator.apiKey ? 'api' : 'claude');
  if (kind === 'off') return null;
  if (kind === 'api') return curator.apiKey ? apiEngine(config) : null;
  return agentEngine(config);
}

/** @param {import('./config.js').Config} config */
export function apiEngine(config, client = new Anthropic({ apiKey: config.curator.apiKey, maxRetries: 2 })) {
  const { curator } = config;
  return {
    name: 'api',
    async complete({ system, knowledge, history, question }) {
      const response = await client.beta.messages.create({
        model: curator.model,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: curator.effort },
        system: [
          { type: 'text', text: system },
          { type: 'text', text: knowledge, cache_control: { type: 'ephemeral', ttl: '1h' } },
        ],
        messages: [...history, { role: 'user', content: question }],
      });
      const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      return { text, refused: response.stop_reason === 'refusal' };
    },
  };
}

/** Earlier turns as plain text: the Agent SDK takes one prompt per stateless call. */
export function transcript(history, question) {
  if (!history.length) return question;
  const lines = history.map((m) => `${m.role === 'user' ? 'Участник' : 'Куратор'}: ${m.content}`);
  return `Предыдущий разговор:\n${lines.join('\n\n')}\n\nНовое сообщение участника:\n${question}`;
}

/**
 * @param {import('./config.js').Config} config
 * @param {{ query?: Function, maxParallel?: number, timeoutMs?: number }} [options]
 */
export function agentEngine(config, { query, maxParallel = 2, timeoutMs = 120_000 } = {}) {
  const { curator } = config;
  // Each call starts a Claude Code process; the server is small, so at most a couple at once.
  let running = 0;
  const waiting = [];
  const acquire = () => (running < maxParallel ? (running++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else running--;
  };
  // An empty working folder: nothing from the server's files or settings reaches the model.
  const cwd = path.join(config.dataDir, 'curator');

  return {
    name: 'claude',
    async complete({ system, knowledge, history, question }) {
      const run = query ?? (await import('@anthropic-ai/claude-agent-sdk')).query;
      fs.mkdirSync(cwd, { recursive: true });
      await acquire();
      const abortController = new AbortController();
      const timer = setTimeout(() => abortController.abort(), timeoutMs);
      try {
        let text = '';
        let failure = '';
        const options = {
          model: curator.model, cwd, abortController, maxTurns: 1, persistSession: false,
          settingSources: [], tools: [], allowedTools: [], mcpServers: {}, permissionMode: 'dontAsk',
          systemPrompt: `${system}\n\n${knowledge}`,
          env: { ...process.env, ENABLE_CLAUDEAI_MCP_SERVERS: 'false' },
        };
        for await (const m of run({ prompt: transcript(history, question), options })) {
          if (m.type !== 'result') continue;
          if (m.subtype === 'success' && !m.is_error) text = String(m.result ?? '');
          else failure = String(m.result || m.subtype || 'error');
        }
        if (failure) throw new Error(`claude: ${failure.slice(0, 200)}`);
        return { text, refused: false };
      } finally {
        clearTimeout(timer);
        release();
      }
    },
  };
}
