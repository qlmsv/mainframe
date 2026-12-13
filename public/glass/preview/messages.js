import { Marked } from '../vendor/marked.esm.js';
import { contactMatches, queueState } from '../context.js';
import {
  $,
  state,
  data,
  synthetic,
  request,
  mask,
  esc,
  encode,
  byId,
  member,
  stamp,
  avatar,
  row,
  pill,
  form,
  submit,
  button,
  icon,
  split,
  empty,
  fold,
  filterSearch,
  matches,
  mutation,
  notice,
  render,
  action,
} from './core.js';
const timelines = new Map(),
  archives = new Map(),
  sending = new Set();
export function draft(key, initial = '') {
  if (!state.drafts.has(key)) state.drafts.set(key, { text: initial, quote: '', files: [], revision: 0 });
  return state.drafts.get(key);
}
const active = () => $('.pv-compose')?.dataset.key;
const keyFor = (id) => 'ai:' + id;
export async function loadTimeline(id, target, ticket, earlier = false) {
  const current = timelines.get(id);
  let cursor = earlier ? current?.cursor : null;
  let items = earlier ? [...current.items] : [];
  const cursors = new Set();
  do {
    const page = await request(
      '/api/projects/' + encode(id) + '/timeline?paged=1' + (cursor ? '&before=' + encode(cursor) : ''),
    );
    if (ticket !== state.ticket) return;
    const rows = Array.isArray(page) ? page : page.items;
    if (!Array.isArray(rows)) throw Error('Не удалось прочитать историю');
    items = [...rows, ...items];
    cursor = page.nextCursor;
    if (!earlier && current?.expanded) {
      const overlap = current.items.findIndex((x) => byId(rows, x.id));
      if (overlap >= 0) {
        items = [...current.items.slice(0, overlap), ...items];
        cursor = current.cursor;
        break;
      }
    }
    if (!cursor || cursors.has(cursor)) break;
    cursors.add(cursor);
  } while (target && !byId(items, target));
  timelines.set(id, {
    items: [...new Map(items.map((x) => [x.id, x])).values()],
    cursor,
    expanded: earlier || cursors.size > 1 || current?.expanded,
  });
}
function updateComposer() {
  const key = active();
  if (!key) return;
  const x = draft(key),
    field = $('#pv-message'),
    send = $('#pv-send');
  field.style.height = '44px';
  field.style.height =
    Math.min(160, Math.max(44, field.scrollHeight), (window.visualViewport?.height || innerHeight) * 0.3) + 'px';
  send.disabled = sending.has(key) || x.files.some((f) => f.busy) || (!x.text.trim() && !x.files.length);
  const filechips = x.files
    .map((f) =>
      button(
        esc(f.name) + (f.busy ? ' · загрузка' : ' ×'),
        () => {
          x.files = x.files.filter((y) => y !== f);
          x.revision++;
          updateComposer();
        },
        'pv-chip',
        'Убрать вложение ' + f.name,
      ),
    )
    .join('');
  $('#pv-files').innerHTML =
    (x.quote
      ? button(
          'Цитата · ' + esc(x.quote.slice(0, 40)) + ' ×',
          () => {
            x.quote = '';
            x.revision++;
            updateComposer();
          },
          'pv-chip',
          'Снять цитату',
        )
      : '') + filechips;
}
export { updateComposer };
function quote(text) {
  const x = draft(active());
  x.quote = text;
  x.revision++;
  updateComposer();
  $('#pv-message').focus({ preventScroll: true });
}
async function files(selected) {
  const x = draft(active());
  for (const file of selected) {
    if (x.files.length >= 6) {
      notice('Можно добавить до шести файлов');
      break;
    }
    if (file.size > 25e6) {
      notice(file.name + ' больше 25 МБ');
      continue;
    }
    const f = { name: file.name, busy: true };
    x.files.push(f);
    x.revision++;
    updateComposer();
    try {
      const bytes = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error('Не удалось прочитать файл'));
        reader.readAsDataURL(file);
      });
      f.path = (await request('/api/upload', { method: 'POST', body: { name: file.name, data: bytes } })).path;
      if (!f.path) throw Error('Не удалось загрузить файл');
    } catch (error) {
      x.files = x.files.filter((y) => y !== f);
      notice(error.message);
    }
    f.busy = false;
    updateComposer();
  }
}
async function send(key, path, value) {
  if (sending.has(key)) return;
  const x = draft(key),
    revision = x.revision;
  let prompt = value ?? x.text.trim();
  if (value == null) {
    if (x.files.some((f) => f.busy) || (!prompt && !x.files.length)) return;
    if (x.quote)
      prompt =
        x.quote
          .slice(0, 500)
          .split('\n')
          .map((l) => '> ' + l)
          .join('\n') +
        '\n\n' +
        prompt;
    if (x.files.length)
      prompt =
        (prompt || 'Посмотри вложение.') +
        '\n\nВложения (открой через Read, это скриншоты или файлы от владельца):\n' +
        x.files.map((f) => '- ' + f.path).join('\n');
  }
  if (prompt.length > 40000) return notice('Сообщение слишком длинное');
  sending.add(key);
  updateComposer();
  try {
    if (synthetic && state.failNext) {
      state.failNext = false;
      await new Promise((ok) => setTimeout(ok, 250));
      throw Error('Демо');
    }
    await request('/api/' + path, {
      method: 'POST',
      body: key.startsWith('external:') ? { text: prompt } : { prompt },
    });
    if (value == null && x.revision === revision) {
      x.text = '';
      x.quote = '';
      x.files = [];
      x.revision++;
      if (active() === key) $('#pv-message').value = '';
    }
    if (active() === key) state.jumpBottom = key;
    await state.refresh();
  } catch (error) {
    if (error.auth) state.login();
    else notice('Отправка не подтверждена. Черновик сохранён. Проверь историю перед повтором.');
  } finally {
    sending.delete(key);
    updateComposer();
  }
}
function compose(key, path, initial = '') {
  const x = draft(key, initial),
    internal = key.startsWith('ai:');
  const fileInput = internal
    ? icon('plus', 'Прикрепить файл', () => $('#pv-upload').click()) +
      `<input type="file" id="pv-upload" hidden multiple data-change="${action((el) => {
        files([...el.files]);
        el.value = '';
      })}">`
    : '';
  return `<div class="pv-compose" data-key="${esc(key)}"><div id="pv-files"></div>${form('composer', fileInput + `<textarea id="pv-message" name="text" rows="1" maxlength="40000" placeholder="${internal ? 'Сообщение' : 'Ответить клиенту'}" aria-label="Сообщение">${esc(x.text)}</textarea><button type="submit" id="pv-send" aria-label="Отправить" disabled>${state.icons.send}</button>`, () => send(key, path), 'pv-composer ' + (internal ? '' : 'pv-external'))}</div>`;
}
document.addEventListener('input', (event) => {
  if (event.target.id !== 'pv-message') return;
  const x = draft(active());
  x.text = event.target.value;
  x.revision++;
  updateComposer();
});
document.addEventListener('keydown', (event) => {
  if (
    event.target.id === 'pv-message' &&
    event.key === 'Enter' &&
    !event.isComposing &&
    !event.shiftKey &&
    !event.altKey &&
    !matchMedia('(pointer:coarse)').matches
  ) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
});
document.addEventListener('paste', (event) => {
  if (event.target.id === 'pv-message' && $('#pv-upload') && event.clipboardData.files.length) {
    event.preventDefault();
    files([...event.clipboardData.files]);
  }
});
const md = new Marked({ gfm: true, breaks: true, async: false });
md.use({
  renderer: {
    html(t) {
      return esc(t.raw);
    },
    image(t) {
      return esc(t.text);
    },
    link(t) {
      const label = this.parser.parseInline(t.tokens);
      return /^https?:\/\//i.test(t.href) && !synthetic
        ? `<a href="${esc(t.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label;
    },
  },
});
function rich(text) {
  try {
    return md.parse(text);
  } catch {
    return esc(text);
  }
}
const bubble = (body, mine = false, html = false) =>
  body
    ? `<div class="pv-bubble ${mine ? 'pv-mine' : ''} ${html ? 'pv-markdown' : ''}">${html ? rich(mask(body)) : esc(mask(body))}</div>`
    : '';
function historyRow(p, r, target) {
  const ask = (data.home?.asked || []).find((a) => a.project_id === p.id && String(a.id) === String(r.id));
  const outputs = (r.events || []).filter((e) => e.kind === 'text').map((e) => e.content);
  let answer = r.result || outputs.at(-1) || ask?.text || '';
  let photos = 0;
  const copies = [];
  answer = answer
    .split('\n')
    .filter((line) => {
      const m = /^\[\[(кнопки|buttons|фото|photo|копировать|copy|реакция|react|тихо|quiet):?\s*(.*?)\]\]$/i.exec(
        line.trim(),
      );
      if (!m) return true;
      if (/^(фото|photo)$/i.test(m[1])) photos++;
      if (/^(копировать|copy)$/i.test(m[1])) {
        const [label, ...v] = m[2].split('|');
        copies.push(button(esc(label), () => navigator.clipboard.writeText(v.join('|').trim()), 'pv-soft'));
      }
      return false;
    })
    .join('\n');
  const choices = (ask?.choices || [])
    .map((v) => button(esc(v), () => send(keyFor(p.id), 'projects/' + p.id + '/message', v), 'pv-soft'))
    .join('');
  const actions = answer
    ? '<div class="pv-actions">' +
      icon('reply', 'Цитировать', () => quote(answer)) +
      icon('copy', 'Копировать', () => navigator.clipboard.writeText(answer)) +
      icon('fwd', 'Переслать', () => {
        state.forward = state.forward === r.id ? null : r.id;
        render();
      }) +
      '</div>'
    : '';
  const transfer =
    state.forward === r.id
      ? form(
          'forward-' + r.id,
          `<label class="pv-field">Получатель<select name="recipient">${(data.projects || [])
            .filter((x) => x.id !== p.id)
            .map((x) => '<option value="' + x.id + '">' + esc(member(x)) + '</option>')
            .join('')}</select></label>` + submit('Переслать'),
          async (v) => {
            state.forward = null;
            await send(
              keyFor(v.recipient),
              'projects/' + v.recipient + '/message',
              'Переслано, автор: ' + member(p) + '\n\n' + answer,
            );
            render();
          },
        )
      : '';
  const tools = (r.events || [])
    .filter((e) => e.kind === 'tool' || e.kind === 'error')
    .map((e) => row(e.kind === 'error' ? 'Ошибка' : 'Действие', String(e.content || '').slice(0, 300)))
    .join('');
  const progress = ['running', 'queued'].includes(r.status)
    ? row(
        'В работе',
        '',
        null,
        '',
        button('Остановить', () => mutation('runs/' + r.id + '/stop')),
      )
    : r.status === 'error'
      ? empty('Ошибка выполнения')
      : '';
  const pictures =
    photos && !synthetic
      ? Array.from(
          { length: Math.min(photos, 10) },
          (_, i) =>
            '<img class="pv-photo" data-image="/api/runs/' +
            r.id +
            '/photo/' +
            i +
            '" alt="Изображение ' +
            (i + 1) +
            '">',
        ).join('')
      : '';
  const prompt = String(r.prompt || '').replace(
    /\n\nВложения \(открой через Read[^\n]*\n([\s\S]+)/,
    (_, paths) =>
      '\n\n' +
      paths
        .split('\n')
        .filter(Boolean)
        .map((f) => '📎 ' + f.split('/').pop())
        .join('\n'),
  );
  return `<div data-run="${r.id}" class="pv-turn ${String(r.id) === target ? 'pv-target' : ''}"><small>${stamp(r.started_at)}</small>${bubble(prompt, true)}${bubble(answer, false, true)}${actions}${copies.join('')}${pictures}${progress}${transfer}${tools ? fold('Ход работы', tools) : ''}<div class="pv-actions">${choices}</div></div>`;
}
export function chats(q) {
  const id = q.get('proj'),
    target = q.get('run'),
    project = byId(data.projects, id),
    key = keyFor(id);
  const list =
    filterSearch('chat', 'Поиск бесед') +
    (data.projects || [])
      .filter((p) => !data.team?.[p.id]?.archived && matches('chat', member(p)))
      .map((p) => {
        const pending = (data.home?.asked || []).find((a) => a.project_id === p.id);
        return row(
          member(p),
          draft(keyFor(p.id)).text ? 'Черновик' : pending?.question || p.last?.prompt || p.description,
          'chat?proj=' + p.id,
          avatar(member(p), 'pv-lime'),
          pending ? pill('!') : '',
        );
      })
      .join('');
  if (!project) return split(list, id ? empty('Переписка недоступна') : '');
  const timeline = timelines.get(id);
  if (!timeline) return split(list, empty('Не удалось загрузить историю'));
  const engine = data.state?.gpt?.webChat
    ? /^GPT/i.test(data.state.gpt.model || '')
      ? data.state.gpt.model
      : 'GPT' + (data.state.gpt.model ? ' · ' + data.state.gpt.model : '')
    : data.state?.model?.name || 'Модель не указана';
  const menu = state.chatMenu
    ? `<div class="pv-chat-menu">${button('Уточнить', () => {
        state.chatMenu = false;
        const x = draft(key);
        if (!x.text) {
          x.text = 'Уточни, пожалуйста: ';
          x.revision++;
        }
        render();
        $('#pv-message').value = x.text;
        $('#pv-message').focus();
        updateComposer();
      })}${button('Второе мнение GPT', () => mutation('projects/' + id + '/gpt', { prompt: draft(key).text }))}${button('Профиль', 'team?member=' + id)}${
        synthetic
          ? button('Имитировать ошибку', () => {
              state.failNext = true;
              state.chatMenu = false;
              render();
              notice('Следующая отправка завершится тестовой ошибкой');
            })
          : ''
      }</div>`
    : '';
  const header = `<header class="pv-thread-header">${avatar(member(project), 'pv-lime')}<div class="pv-grow"><b>${esc(member(project))}</b><small>${esc(engine)}</small></div>${icon(
    'dots',
    'Меню чата',
    () => {
      state.chatMenu = !state.chatMenu;
      render();
    },
  )}</header>`;
  const earlier = timeline.cursor
    ? button('Предыдущие сообщения', async () => {
        const el = $('#pv-feed'),
          top = el.scrollTop,
          height = el.scrollHeight,
          ticket = state.ticket;
        await loadTimeline(id, null, ticket, true);
        if (ticket !== state.ticket) return;
        render();
        $('#pv-feed').scrollTop = top + $('#pv-feed').scrollHeight - height;
      })
    : '';
  const archive = archives.has(id)
    ? fold(
        'Архив сессии',
        (archives.get(id)?.items || []).map((m) => bubble(m.text, m.role === 'user')).join('') ||
          empty('Архив пуст'),
      )
    : project.session_id
      ? button('Архив сессии', async () => {
          const result = await request('/api/projects/' + id + '/past?limit=60');
          archives.set(id, result);
          if (state.route.q.get('proj') === id) render();
        })
      : '';
  return split(
    list,
    header +
      menu +
      `<div id="pv-feed" class="pv-feed pv-scroll" data-scroll="feed">${archive}${earlier}${target && !byId(timeline.items, target) ? empty('Сообщение не найдено в этой переписке') : ''}${timeline.items.map((r) => historyRow(project, r, target)).join('') || empty('Переписка пуста')}</div>` +
      compose(key, 'projects/' + id + '/message'),
    true,
  );
}
const meta = (i) => {
  try {
    return typeof i.meta === 'string' ? JSON.parse(i.meta) : i.meta || {};
  } catch {
    return {};
  }
};
const conversation = (i) =>
  [i.source, i.chat_id || i.id, i.source === 'threads' ? meta(i).post_id || i.id : ''].join('|');
export function inbox(q) {
  const bucket = q.get('status') || 'needs',
    channel = q.get('channel') || '';
  const grouped = new Map();
  for (const i of data.inbox || []) {
    const key = conversation(i);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(i);
  }
  const base = 'inbox?status=' + encode(bucket) + '&channel=' + encode(channel);
  const list =
    '<div class="pv-tabs">' +
    [
      ['needs', 'Нужен ответ'],
      ['working', 'У ИИ'],
      ['done', 'Завершено'],
      ['all', 'Все'],
    ]
      .map(([k, t]) =>
        button(t, 'inbox?status=' + k + '&channel=' + encode(channel), k === bucket ? 'pv-selected' : ''),
      )
      .join('') +
    '</div>' +
    `<label class="pv-field">Канал<select data-change="${action((el) => state.navigate('inbox?status=' + bucket + '&channel=' + encode(el.value)))}">${['', ...new Set((data.inbox || []).map((x) => x.source))].map((v) => '<option value="' + esc(v) + '" ' + (v === channel ? 'selected' : '') + '>' + esc(v || 'Все каналы') + '</option>').join('')}</select></label>` +
    ([...grouped.values()]
      .filter((g) => (!channel || g[0].source === channel) && (bucket === 'all' || queueState(g) === bucket))
      .map((g) => {
        const i = g.find((x) => queueState([x]) === queueState(g)) || g[0];
        return row(
          i.name || i.chat_id,
          i.source + ' · ' + stamp(i.created_at),
          base + '&msg=' + i.id,
          avatar(i.name || '?', 'pv-blue'),
          pill({ needs: 'Ответить', working: 'У ИИ', done: 'Готово' }[queueState(g)]),
        );
      })
      .join('') || empty('В этой очереди нет сообщений')) +
    fold(
      'Управление',
      button('Прочитать все', () => mutation('inbox/read', { all: true })) +
        row('Подключения и игнорируемые чаты', '', 'system'),
    );
  const i = data.message;
  if (!q.has('msg')) return split(list, '');
  if (!i || String(i.id) !== q.get('msg')) return split(list, empty('Сообщение недоступно'));
  const key = 'external:' + i.id,
    path = 'inbox/' + i.id,
    detail = meta(i);
  const links = (data.crm?.clients || [])
    .filter((c) => contactMatches(i, c))
    .map((c) => row('Сделка · ' + c.name, c.company, 'crm?deal=' + c.id + '&originMsg=' + i.id))
    .join('');
  const blocked = ['sending', 'send_uncertain'].includes(i.status);
  const actions = blocked
    ? empty('Доставка не подтверждена. Проверь исходную переписку.') +
      (i.status === 'send_uncertain'
        ? [true, false]
            .map((delivered) =>
              button(delivered ? 'Ответ есть' : 'Ответа нет', () => {
                if (confirm('Проверил исходящие?')) return mutation(path + '/reconcile', { delivered });
              }),
            )
            .join('')
        : '')
    : '<div class="pv-actions">' +
      button('Предложить ответ', async () => {
        const revision = draft(key).revision;
        const result = await request('/api/' + path + '/suggest', { method: 'POST', body: {} });
        if (draft(key).revision === revision) {
          draft(key).text = result.text || result.draft || result.reply || '';
          draft(key).revision++;
          if (active() === key) {
            $('#pv-message').value = draft(key).text;
            updateComposer();
          }
        }
      }) +
      button('Пропустить', () => mutation(path + '/ignore')) +
      '</div>';
  return split(
    list,
    `<header class="pv-thread-header">${avatar(i.name || '?', 'pv-blue')}<div class="pv-grow"><b>${esc(i.name)}</b><small>${esc(i.source)} · ${stamp(i.created_at)}</small></div></header><div id="pv-feed" class="pv-feed pv-scroll" data-scroll="feed">${links}${detail.subject ? row('Тема', detail.subject) : ''}${detail.post_text ? row('Под публикацией', detail.post_text) : ''}${i.decision?.summary ? row('Коротко', i.decision.summary) : ''}${fold('История', (data.history || []).map((m) => bubble(m.text, m.out)).join('') || empty('История пуста'))}${bubble(i.text)}${actions}</div>` +
      (!blocked && !i.draftCut
        ? compose(key, path + '/reply', ['new', 'routed', 'error'].includes(i.status) ? i.draft || '' : '')
        : i.draftCut
          ? empty('Полный черновик ещё не загружен')
          : ''),
    true,
  );
}

const imageCache = new Map();
export function updateImages() {
  for (const image of document.querySelectorAll('[data-image]')) {
    const path = image.dataset.image;
    if (!imageCache.has(path))
      imageCache.set(
        path,
        request(path, { binary: true }).then((blob) => URL.createObjectURL(blob)),
      );
    imageCache
      .get(path)
      .then((url) => {
        if (image.isConnected) image.src = url;
      })
      .catch(() => {
        image.alt = 'Изображение недоступно';
        imageCache.delete(path);
      });
  }
}
window.addEventListener('pagehide', () => {
  for (const pending of imageCache.values()) pending.then((url) => URL.revokeObjectURL(url)).catch(() => {});
  imageCache.clear();
});
