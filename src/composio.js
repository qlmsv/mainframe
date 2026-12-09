// @ts-check
// Прямой вызов инструментов Composio из кода сервера, без агента (Kai 9.12.2026): Главная пульта берёт
// так цифры Meta Ads, YouTube Analytics и страницы Facebook. Ключ тот же, что у MCP-сервера «composio»
// в mcp.json (COMPOSIO_API_KEY, Bearer на connect.composio.dev). Только чтение: сюда не передаются
// инструменты, которые что-то создают или тратят.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { config } from './config.js';

const URL_MCP = 'https://connect.composio.dev/mcp';
// Читающие инструменты, которые сервер вызывает сам. Остальное только через агента и «да» владельца.
const READ_ONLY = new Set(['METAADS_GET_INSIGHTS', 'METAADS_GET_AD_ACCOUNTS', 'METAADS_GET_OBJECT', 'YOUTUBE_QUERY_ANALYTICS']);

export const composioReady = () => Boolean(config.composio?.key);

/** @type {Promise<Client> | null} */
let client = null;
function connect() {
  client ??= (async () => {
    const c = new Client({ name: 'mainframe-home', version: '0.1.0' });
    await c.connect(new StreamableHTTPClientTransport(new URL(URL_MCP), { requestInit: { headers: { Authorization: `Bearer ${config.composio.key}` } } }));
    return c;
  })().catch((e) => { client = null; throw e; });
  return client;
}

/** Один инструмент Composio: его data или ошибка с текстом от сервиса. */
export async function composioExec(slug, args) {
  if (!READ_ONLY.has(slug)) throw new Error(`${slug}: сервер вызывает сам только читающие инструменты`);
  if (!composioReady()) throw new Error('нет COMPOSIO_API_KEY');
  let res;
  try {
    const c = await connect();
    res = await c.callTool({ name: 'COMPOSIO_MULTI_EXECUTE_TOOL', arguments: { tools: [{ tool_slug: slug, arguments: args }], sync_response_to_workbench: false } }, undefined, { timeout: 60000 });
  } catch (e) {
    client = null;
    throw e;
  }
  const text = (/** @type {any[]} */ (res.content) || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`${slug}: ответ не JSON`); }
  const r = body?.data?.results?.[0]?.response;
  if (!r?.successful) throw new Error(`${slug}: ${String(r?.error || body?.error || 'ошибка').slice(0, 300)}`);
  return r.data;
}
