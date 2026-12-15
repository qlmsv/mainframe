// What the bot takes from a Telegram message the owner sends or forwards: text with its
// formatting, and at most one attached file.

const MEDIA_TYPES = ['video', 'animation', 'document', 'audio', 'voice', 'video_note'];

/**
 * @param {any} msg Telegram Message
 * @returns {{ text: string, entities: any[], media: { type: string, fileId: string } | null }}
 */
export function readPost(msg) {
  const text = msg?.text ?? msg?.caption ?? '';
  const entities = msg?.entities ?? msg?.caption_entities ?? [];
  let media = null;
  if (msg?.photo?.length) media = { type: 'photo', fileId: msg.photo[msg.photo.length - 1].file_id };
  for (const type of MEDIA_TYPES) {
    if (!media && msg?.[type]?.file_id) media = { type, fileId: msg[type].file_id };
  }
  return { text, entities, media };
}

/**
 * Cut `from` code units off the front of a text and move its entities along; entities that
 * straddle the cut are clipped to what remains.
 */
export function sliceEntities(entities, from, to = Infinity) {
  const out = [];
  for (const e of entities ?? []) {
    const start = Math.max(e.offset, from);
    const end = Math.min(e.offset + e.length, to);
    if (end > start) out.push({ ...e, offset: start - from, length: end - start });
  }
  return out;
}

/**
 * First line is the title, the rest is the body.
 * @returns {{ title: string, body: string, entities: any[] }}
 */
export function splitTitle(text, entities) {
  const src = String(text || '');
  const lead = src.length - src.trimStart().length;
  const nl = src.indexOf('\n', lead);
  const titleEnd = nl < 0 ? src.length : nl;
  const title = src.slice(lead, titleEnd).trim().slice(0, 120);
  if (nl < 0) return { title, body: '', entities: [] };
  let bodyStart = nl + 1;
  while (bodyStart < src.length && src[bodyStart] === '\n') bodyStart++;
  return { title, body: src.slice(bodyStart), entities: sliceEntities(entities, bodyStart) };
}

/**
 * Text after a command such as "/post Hello", with entities moved to match.
 * @returns {{ text: string, entities: any[] }}
 */
export function afterCommand(text, entities) {
  const src = String(text || '');
  const m = src.match(/^\/\S+\s*/);
  if (!m) return { text: src, entities: entities ?? [] };
  return { text: src.slice(m[0].length), entities: sliceEntities(entities, m[0].length) };
}
