import { rich, promptText, resultParts } from './rich.js';
import {
  d,
  s,
  mask,
  $,
  offline,
  e,
  enc,
  I,
  person,
  find,
  fmt,
  request,
  btn,
  icon,
  form,
  row,
  avatar,
  split,
  search,
  match,
  write,
  empty,
  register,
  notice,
  redraw,
  go,
  guard,
  fold,
  select,
  submit,
  tag,
} from './core.js';
import { contactMatches, queueState } from '../public/glass/context.js';
const draft = (key, text = '') => {
  if (!s.drafts.has(key)) s.drafts.set(key, { text, quote: '', files: [], revision: 0 });
  return s.drafts.get(key);
};
const active = () => $('.compose')?.dataset.key;
const locks = new Set();
const hist = new Map(),
  past = new Map();
export async function timeline(id, run, ticket, earlier = false) {
  const prev = hist.get(id);
  let page = earlier && prev?.nextCursor;
  let items = earlier ? [...prev.items] : [];
  const seen = new Set();
  do {
    const result = await request(
      '/api/projects/' + enc(id) + '/timeline?paged=1' + (page ? '&before=' + enc(page) : ''),
    );
    if (ticket !== s.ticket) return;
    const rows = Array.isArray(result) ? result : result.items;
    items = [...rows, ...items];
    if (!earlier && prev?.expanded) {
      const start = prev.items.findIndex((x) => find(rows, x.id));
      if (start >= 0) {
        items = [...prev.items.slice(0, start), ...items];
        page = prev.nextCursor;
        break;
      }
    }
    page = result.nextCursor;
    if (seen.has(page)) break;
    seen.add(page);
  } while (page && run && !find(items, run));
  hist.set(id, { items, nextCursor: page, expanded: earlier || seen.size > 1 || !!prev?.expanded });
}
function update() {
  const key = active();
  if (!key) return;
  const x = draft(key),
    box = $('#message');
  box.style.height = 'auto';
  box.style.height =
    Math.min(
      Math.max(44, box.scrollHeight),
      160,
      Math.max(44, (window.visualViewport?.height || innerHeight) * 0.3),
    ) + 'px';
  $('#send').disabled = locks.has(key) || x.files.some((f) => f.busy) || (!x.text.trim() && !x.files.length);
  $('#attachments').innerHTML =
    (x.quote
      ? btn(
          e(x.quote.slice(0, 55)) + ' ×',
          () => {
            x.quote = '';
            x.revision++;
            update();
          },
          'chip',
          'Снять цитату',
        )
      : '') +
    x.files
      .map((f) =>
        btn(
          e(f.name) + (f.busy ? ' …' : ' ×'),
          () => {
            x.files = x.files.filter((i) => i !== f);
            x.revision++;
            update();
          },
          'chip',
          'Убрать ' + f.name,
        ),
      )
      .join('');
}
export function syncComposer() {
  update();
}
function addText(key, value, quote = false) {
  const x = draft(key);
  if (quote) x.quote = value;
  else x.text = value;
  x.revision++;
  if (active() === key) {
    $('#message').value = x.text;
    update();
    $('#message').focus({ preventScroll: true });
  }
}
async function upload(files) {
  const x = draft(active());
  for (const file of files) {
    if (x.files.length >= 6) {
      notice('До шести вложений в сообщении');
      break;
    }
    if (file.size > 25e6) {
      notice('Файл больше 25 МБ');
      continue;
    }
    const f = { busy: true, name: file.name };
    x.files.push(f);
    x.revision++;
    update();
    try {
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onerror = () => reject(Error('Ошибка чтения'));
        r.onload = () => resolve(r.result);
        r.readAsDataURL(file);
      });
      f.path = (await request('/api/upload', 'POST', { name: file.name, data })).path;
      if (!f.path) throw Error('Не удалось загрузить файл');
      f.busy = false;
    } catch (err) {
      x.files = x.files.filter((i) => i !== f);
      notice(err.message);
    }
    update();
  }
}
async function send(key, path, override) {
  if (locks.has(key)) return;
  const x = draft(key),
    rev = x.revision;
  let text = override ?? x.text.trim();
  const external = key.startsWith('in:');
  if (override == null) {
    if (x.files.some((f) => f.busy) || (!text && !x.files.length)) return;
    if (x.quote)
      text =
        x.quote
          .slice(0, 500)
          .split('\n')
          .map((l) => '> ' + l)
          .join('\n') +
        '\n\n' +
        text;
    if (x.files.length && !text) text = 'Посмотри вложение.';
    if (x.files.length)
      text +=
        '\n\nВложения (открой через Read, это скриншоты или файлы от владельца):\n' +
        x.files.map((f) => '- ' + f.path).join('\n');
  }
  if (text.length > 8000) return notice('Сократи сообщение до 8000 символов');
  locks.add(key);
  update();
  try {
    if (offline && !external && s.failNext) {
      s.failNext = false;
      await new Promise((ok) => setTimeout(ok, 400));
      throw Error('Демо');
    }
    await request('/api/' + path, 'POST', external ? { text } : { prompt: text });
    if (override == null && x.revision === rev) {
      x.text = '';
      x.quote = '';
      x.files = [];
      x.revision++;
      if (active() === key) $('#message').value = '';
    }
    if (active() === key && $('#feed') && !s.page.q.has('run')) $('#feed').dataset.end = '1';
    await s.refresh();
  } catch (err) {
    if (err.auth) s.login();
    else notice('Отправка не подтверждена. Проверь историю. Черновик сохранён.');
  } finally {
    locks.delete(key);
    update();
  }
}
function composer(key, path, text = '') {
  const ai = !key.startsWith('in:');
  const file = ai
    ? icon('plus', 'Прикрепить файл', () => $('#upload').click()) +
      `<input hidden multiple type="file" id="upload" data-change="${register((el) => {
        upload([...el.files]);
        el.value = '';
      })}">`
    : '';
  const input = `<textarea id="message" name="message" maxlength="8000" aria-label="Сообщение" rows="1" placeholder="${ai ? 'Сообщение' : 'Ответ клиенту'}">${e(draft(key, text).text)}</textarea>`;
  return `<div class="compose" data-key="${e(key)}"><div id="attachments"></div>${form(file + input + '<button type="submit" id="send" disabled aria-label="Отправить">' + I('send', 21) + '</button>', () => send(key, path), ai ? 'bar' : 'bar external')}</div>`;
}
document.addEventListener('input', (ev) => {
  if (ev.target.id !== 'message') return;
  const x = draft(active());
  x.text = ev.target.value;
  x.revision++;
  update();
});
document.addEventListener('keydown', (ev) => {
  if (
    ev.target.id === 'message' &&
    ev.key === 'Enter' &&
    !ev.isComposing &&
    !ev.shiftKey &&
    !ev.altKey &&
    !matchMedia('(pointer:coarse)').matches
  ) {
    ev.preventDefault();
    ev.target.form.requestSubmit();
  }
});
document.addEventListener('paste', (ev) => {
  if (ev.target.id === 'message' && $('#upload') && ev.clipboardData.files.length) {
    ev.preventDefault();
    upload([...ev.clipboardData.files]);
  }
});
const bubble = (text, me = false, actions = '', format = false) =>
  text
    ? `<div class="bubble ${me ? 'mine' : format ? 'formatted' : ''}">${format ? rich(mask(text)) : e(mask(text))}${actions}</div>`
    : '';
function runHtml(p, r, key, run) {
  const a = d.home?.asked?.find((x) => String(x.id) === String(r.id) && x.project_id === p.id);
  const { text, extras, choices: buttons } = resultParts(r, a);
  const path = 'projects/' + p.id + '/message';
  const pending = a && a.project_id === p.id;
  const choices = pending
    ? (a.choices?.length ? a.choices : buttons).map((c) => btn(e(c), () => send(key, path, c), 'soft')).join('')
    : '';
  const actions = text
    ? '<div class="actions">' +
      icon('reply', 'Цитировать', () => addText(key, text, true)) +
      icon('copy', 'Скопировать', async () => {
        await navigator.clipboard.writeText(text);
        notice('Скопировано');
      }) +
      icon('fwd', 'Переслать', () => {
        s.forward = s.forward === r.id ? null : r.id;
        redraw();
      }) +
      '</div>'
    : '';
  const forward =
    s.forward === r.id
      ? form(
          select(
            'Получатель',
            'to',
            d.projects.filter((x) => x.id !== p.id).map((x) => [x.id, person(x)]),
          ) + submit('Переслать'),
          ({ to }) => {
            if (to) {
              s.forward = null;
              return send(
                'chat:' + to,
                'projects/' + to + '/message',
                'Переслано, автор: ' + person(p) + '\n\n' + text,
              );
            }
          },
        )
      : '';
  const progress = ['running', 'queued'].includes(r.status)
    ? row(
        'В работе',
        '',
        null,
        '',
        btn(
          'Остановить',
          guard('Остановить задачу?', () => write('runs/' + r.id + '/stop')),
        ),
      )
    : r.status === 'error'
      ? empty('Ошибка выполнения')
      : '';
  return `<div data-run="${e(r.id)}" class="turn ${String(r.id) === run ? 'target' : ''}"><small>${fmt(r.started_at)}</small>${bubble(promptText(r), true)}${bubble(text, false, actions, true)}${extras}${progress}${forward}<div class="actions">${choices}</div></div>`;
}
export function chat(q) {
  const id = q.get('proj'),
    run = q.get('run'),
    p = find(d.projects, id),
    key = 'chat:' + id;
  const list =
    search('Поиск бесед', 'threads') +
    (d.projects || [])
      .filter((x) => !d.team?.[x.id]?.archived && match('threads', person(x)))
      .map((x) => {
        const a = d.home?.asked?.find((a) => a.project_id === x.id);
        return row(
          person(x),
          draft('chat:' + x.id).text ? 'Черновик' : a?.question || x.last?.prompt || x.description,
          'chat?proj=' + x.id,
          avatar(person(x)),
          a ? tag('!') : '',
        );
      })
      .join('');
  if (!p) return split(list, id ? empty('Переписка недоступна') : '');
  const h = hist.get(id);
  if (!h) return split(list, empty('История недоступна'));
  const model = d.state?.gpt?.webChat ? d.state.gpt.model || 'GPT' : d.state?.model?.name || 'Модель не указана';
  const menu =
    btn('Уточнить', () => {
      s.chatMenu = false;
      redraw();
      addText(key, draft(key).text || 'Уточни, пожалуйста: ');
    }) +
    btn('Второе мнение GPT', () => write('projects/' + id + '/gpt', { prompt: draft(key).text })) +
    btn('Профиль', 'team?member=' + id) +
    (offline
      ? btn('Имитировать ошибку', () => {
          s.failNext = true;
          s.chatMenu = false;
          redraw();
          notice('Следующая отправка в чат завершится ошибкой');
        })
      : '');
  const head = `<header>${avatar(person(p))}<div class="grow"><b>${e(person(p))}</b><small>${e(model)}</small></div>${icon(
    'dots',
    'Меню чата',
    () => {
      s.chatMenu = !s.chatMenu;
      redraw();
    },
  )}</header>`;
  const history = past.get(id);
  const archive = !p.session_id
    ? ''
    : history
      ? fold(
          'Архив сессии',
          (history.items || []).map((x) => bubble(x.text, x.role === 'user')).join('') || empty('История пуста'),
        )
      : btn('Архив сессии', async () => {
          past.set(id, await request('/api/projects/' + id + '/past?limit=60'));
          if (active() === key) redraw();
        });
  const more = h.nextCursor
    ? btn('Ранее', async () => {
        const feed = $('#feed'),
          height = feed.scrollHeight,
          scroll = feed.scrollTop,
          ticket = s.ticket;
        await timeline(id, null, ticket, true);
        if (ticket !== s.ticket) return;
        redraw();
        $('#feed').scrollTop = scroll + $('#feed').scrollHeight - height;
      })
    : '';
  return split(
    list,
    head +
      `${s.chatMenu ? '<div class="menuitems">' + menu + '</div>' : ''}<div id="feed" class="scroll">${archive}${more}${run && !find(h.items, run) ? empty('Сообщение не найдено в этой переписке') : ''}${h.items.map((r) => runHtml(p, r, key, run)).join('') || empty('Напиши первое сообщение')}</div>` +
      composer(key, 'projects/' + id + '/message'),
    true,
  );
}
function meta(i) {
  try {
    return typeof i.meta === 'string' ? JSON.parse(i.meta) : i.meta || {};
  } catch {
    return {};
  }
}
function promo(i) {
  return (
    i.source === 'mail' &&
    /(?:noreply|no-reply|newsletter|marketing|mailer|notifications)@/i.test(meta(i).email || '')
  );
}
function conv(i) {
  let post = '';
  if (i.source === 'threads')
    try {
      post = JSON.parse(i.meta).post_id || i.id;
    } catch {
      post = i.id;
    }
  return [i.source, i.chat_id || i.id, post].join('|');
}
export function inbox(q) {
  const grouped = (d.inbox || []).filter((i) => s.filters.promo || !promo(i));
  const groups = Array.from(
    grouped.reduce((m, x) => m.set(conv(x), [...(m.get(conv(x)) || []), x]), new Map()).values(),
  );
  const state = q.get('state') || 'needs',
    source = q.get('source') || '';
  const url = 'inbox?state=' + enc(state) + '&source=' + enc(source);
  const options = [
    ['needs', 'Нужен ответ'],
    ['working', 'У ИИ'],
    ['done', 'Готово'],
    ['all', 'Все'],
  ];
  const list =
    `<div class="tabs">${options.map(([id, t]) => btn(t, 'inbox?state=' + id + '&source=' + enc(source), state === id ? 'active' : '')).join('')}</div>` +
    `<select aria-label="Канал" data-change="${register((el) => go('inbox?state=' + enc(state) + '&source=' + enc(el.value)))}">${['', ...new Set((d.inbox || []).map((i) => i.source))].map((v) => `<option value="${e(v)}" ${v === source ? 'selected' : ''}>${e(v || 'Все каналы')}</option>`).join('')}</select>` +
    (groups
      .filter((g) => (!source || source === g[0].source) && (state === 'all' || queueState(g) === state))
      .map((g) => {
        const x = g.find((i) => queueState([i]) === queueState(g)) || g[0];
        return row(
          x.name || x.chat_id,
          x.source +
            ' · ' +
            fmt(x.created_at) +
            ' · ' +
            { needs: 'Нужен ответ', working: 'У ИИ', done: 'Завершено' }[queueState(g)],
          url + '&msg=' + x.id,
          avatar(x.name || '?', 'lilac'),
        );
      })
      .join('') || empty('Здесь нет сообщений')) +
    (s.inboxTools?.() || '');
  if (!q.has('msg')) return split(list, '');
  const x = d.message;
  if (!x || String(x.id) !== q.get('msg')) return split(list, empty('Сообщение недоступно'));
  const related = (d.crm?.clients || []).filter((c) => contactMatches(x, c));
  const deals = related
    .map((c) => row('Сделка · ' + c.name, c.company, 'crm?deal=' + c.id + '&originMsg=' + x.id, I('deals')))
    .join('');
  const key = 'in:' + x.id,
    path = 'inbox/' + x.id;
  const blocked = ['sending', 'send_uncertain'].includes(x.status);
  const context = meta(x);
  const caption =
    (context.subject ? row('Тема', context.subject) : '') +
    (context.post_text ? row('Под постом', context.post_text) : '') +
    (x.decision?.summary ? row('Коротко', x.decision.summary) : '');
  const hist = (d.history || []).map((i) => bubble(i.text, i.out)).join('');
  const actions = blocked
    ? empty('Доставка не подтверждена') +
      (x.status === 'send_uncertain'
        ? [true, false]
            .map((delivered) =>
              btn(
                delivered ? 'Ответ есть' : 'Ответа нет',
                guard('Проверил исходящие?', () => write(path + '/reconcile', { delivered })),
              ),
            )
            .join('')
        : '')
    : ['new', 'routed', 'error'].includes(x.status)
      ? btn('Предложить ответ', async () => {
          const rev = draft(key).revision;
          const r = await request('/api/' + path + '/suggest', 'POST', {});
          if (rev === draft(key).revision && active() === key) addText(key, r.text || r.draft || r.reply || '');
        }) +
        btn(
          'Пропустить',
          guard('Пропустить сообщение?', () => write(path + '/ignore')),
        )
      : '';
  return split(
    list,
    `<header>${avatar(x.name || '?', 'lilac')}<div class="grow"><b>${e(x.name)}</b><small>${e(x.source)} · ${fmt(x.created_at)}</small></div></header><div id="feed" class="scroll">${deals}${caption}${hist && fold('Переписка', hist)}${bubble(x.text)}${actions}</div>` +
      (!blocked && !x.draftCut
        ? composer(key, path + '/reply', ['new', 'routed', 'error'].includes(x.status) ? x.draft || '' : '')
        : x.draftCut
          ? empty('Полный черновик ещё не загружен')
          : ''),
    true,
  );
}
