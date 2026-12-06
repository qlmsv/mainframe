// Past Claude Code sessions on this machine: the list for the pult and a session's messages.
// Split out of agent.js (6.12.2026): it reads the SDK's session files and shares no run state.
import { listSessions, getSessionMessages } from '@anthropic-ai/claude-agent-sdk';
import { all, get } from './db.js';

export async function claudeSessions(limit = 60) {
  const list = await listSessions({ limit, includeProgrammatic: false });
  const attached = new Map(all('SELECT id, session_id FROM projects WHERE session_id IS NOT NULL').map((p) => [p.session_id, p.id]));
  const byCwd = new Map(all('SELECT id, cwd FROM projects').map((p) => [p.cwd, p.id]));
  return list.map((s) => ({
    sessionId: s.sessionId,
    title: s.customTitle || s.summary || s.firstPrompt || s.sessionId.slice(0, 8),
    cwd: s.cwd,
    lastModified: s.lastModified,
    branch: s.gitBranch || null,
    projectId: attached.get(s.sessionId) || null,
    folderProjectId: byCwd.get(s.cwd) || null,
  }));
}

// What happened in an attached Claude Code session before the mainframe took it over:
// the transcript up to the first prompt the mainframe sent, as plain chat items.
const blockText = (content) => (typeof content === 'string' ? content : Array.isArray(content)
  ? content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '');

const SERVICE_TAGS = 'mainframe-recall|mainframe-worklog|mainframe-status|handoff|task-notification|system-reminder|local-command-stdout|local-command-stderr|local-command-caveat|command-name|command-message|command-args|bash-input|bash-stdout|bash-stderr|user-prompt-submit-hook|tool-use-id|output-file';
function cleanUserText(raw) {
  let t = String(raw || '');
  t = t.replace(new RegExp(`<(${SERVICE_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1>`, 'g'), '');
  t = t.replace(/<pasted_content\b[^>]*>([\s\S]*?)<\/pasted_content>/g, '📋 $1');
  t = t.replace(/^\s*Caveat: The messages below were generated[\s\S]*?\n\n/, '');
  t = t.replace(/<[a-z_-]+\s*\/>/gi, '');
  if (/This session is being continued from a previous conversation/.test(t.slice(0, 800))) return '⋯ контекст сессии сжат, начало ниже не показано';
  t = t.trim();
  if (/^<[a-z_-]+[\s>]/i.test(t) && !/^📋/.test(t)) return '';
  return t;
}

export async function pastMessages(project, limit = 60) {
  if (!project?.session_id) return [];
  let msgs;
  try {
    msgs = await getSessionMessages(project.session_id, { dir: project.cwd });
  } catch {
    msgs = null;
  }
  if (!msgs?.length) msgs = await getSessionMessages(project.session_id).catch(() => []);
  const first = get('SELECT prompt FROM runs WHERE project_id = ? AND session_id = ? ORDER BY id LIMIT 1', project.id, project.session_id)
    || get('SELECT prompt FROM runs WHERE project_id = ? ORDER BY id LIMIT 1', project.id);
  const items = [];
  for (const m of msgs) {
    if (m.parent_tool_use_id) continue; // subagent chatter
    const content = m.message?.content;
    if (m.type === 'user') {
      // Service blocks Claude Code injects as "user" turns: background task notices,
      // reminders, slash-command echoes. Pasted text keeps its content, without the wrapper.
      const text = cleanUserText(blockText(content));
      if (!text) continue;
      if (first?.prompt && text === first.prompt.trim()) break; // the mainframe's own runs start here
      items.push({ role: 'user', text: text.slice(0, 4000) });
    } else if (m.type === 'assistant' && Array.isArray(content)) {
      const text = blockText(content).trim();
      if (text) items.push({ role: 'ai', text: text.slice(0, 6000) });
      for (const b of content.filter((x) => x?.type === 'tool_use')) {
        items.push({ role: 'tool', text: `${String(b.name || '').replace(/^mcp__/, '').replace(/__/g, ' · ')}` });
      }
    }
  }
  // Runs of tool calls collapse into one line.
  const out = [];
  for (const it of items) {
    const prev = out[out.length - 1];
    if (it.role === 'tool' && prev?.role === 'tool') { prev.count = (prev.count || 1) + 1; if (!prev.text.includes(it.text)) prev.text += `, ${it.text}`; continue; }
    out.push({ ...it });
  }
  return { total: out.length, items: out.slice(-limit) };
}
