// Некит presents himself: 10 screens, autoplay with pause, swipe, arrows and #1..#10 links.
// Each screen plays a short scene: elements with data-at="ms:action ..." get their cue on time.
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const prog = document.getElementById('prog');
  const countEl = document.getElementById('count');
  const btnPrev = document.getElementById('prev');
  const btnNext = document.getElementById('next');
  const btnPlay = document.getElementById('play');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = slides.length;
  const fmt = (n) => Number(n).toLocaleString('ru-RU');
  const catState = ['waiting', 'idle', 'working', 'working', 'thinking', 'working', 'thinking', 'working', 'done', 'waiting'];

  let cur = -1;
  let playing = !reduce;
  let slideTimer = null;
  let timers = [];
  let left = 0;
  let startedAt = 0;
  const later = (ms, fn) => { const t = setTimeout(fn, reduce ? 0 : ms); timers.push(t); return t; };
  const clearScene = () => { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(rafId); };
  let rafId = 0;

  // remember the start state of everything a scene touches, to replay it from scratch
  const cued = [...document.querySelectorAll('[data-at]')];
  cued.forEach((el) => { el._cls = el.className; el._txt = el.classList.contains('typed') || el.classList.contains('cnt') || el.classList.contains('clock') || el.classList.contains('state') ? el.textContent : null; });

  slides.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Экран ${i + 1}: ${s.getAttribute('aria-label')}`);
    b.innerHTML = '<i></i>';
    b.addEventListener('click', () => go(i));
    prog.appendChild(b);
  });
  const ticks = [...prog.children];

  function type(el) {
    const text = el.dataset.type;
    el.classList.remove('done');
    if (reduce) { el.textContent = text; el.classList.add('done'); return; }
    let k = 0;
    const step = () => {
      el.textContent = text.slice(0, ++k);
      if (k < text.length) later(32 + Math.random() * 30, step); else later(900, () => el.classList.add('done'));
    };
    step();
  }

  function count(el) {
    const to = Number(el.dataset.to);
    if (reduce) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const dur = to > 500 ? 1800 : 1300;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 4))));
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  const POST = ['Черновик', 'Кай одобрил', 'Вышло'];
  function act(el, a) {
    if (a === 'run') return type(el);
    if (a === 'count') return count(el);
    if (a === 'x') return el.classList.remove('on');
    if (/^c\d{4}$/.test(a)) { el.textContent = `${a.slice(1, 3)}:${a.slice(3)}`; return; }
    if (/^t\d$/.test(a)) { const n = Number(a[1]); el.textContent = POST[n]; el.dataset.s = ['', 'ok', 'live'][n]; return; }
    el.classList.add(a);
  }

  function reset(s) {
    s.querySelectorAll('[data-at]').forEach((el) => {
      el.className = el._cls;
      if (el._txt !== null) el.textContent = el.classList.contains('typed') ? '' : el._txt;
      if (el.classList.contains('cnt')) el.textContent = '0';
      if (el.classList.contains('state')) { el.textContent = POST[0]; el.dataset.s = ''; }
    });
  }

  function play(s, i) {
    s.querySelectorAll('[data-at]').forEach((el) => {
      el.dataset.at.trim().split(/\s+/).forEach((cue) => {
        const [ms, a] = cue.split(':');
        later(Number(ms), () => act(el, a));
      });
    });
    (SCENES[i] || (() => {}))(s);
  }

  // scene extras that are easier in code
  const SCENES = {
    0: () => {
      const cat = document.getElementById('heroCat');
      cat.setState?.('waiting');
      later(3400, () => cat.setState?.('done'));
      later(5600, () => cat.setState?.('idle'));
    },
    3: () => {
      const page = document.getElementById('abPage');
      const url = document.getElementById('abUrl');
      const tag = document.getElementById('abTag');
      const cells = [...document.querySelectorAll('#abGrid i')];
      const looks = [
        ['78%', '#e2602b', '#f3c9a8', '12px'], ['92%', '#1c7064', '#bfe3da', '50%'], ['64%', '#0d5a7a', '#cfe1ee', '4px'],
        ['86%', '#d93a2b', '#f6d2c9', '24px'], ['70%', '#3a3d44', '#e4dccf', '50%'], ['96%', '#e2602b', '#ffe3cc', '6px'],
        ['74%', '#5a43b8', '#ddd3f5', '18px'], ['88%', '#1c7064', '#f3c9a8', '50%'], ['60%', '#b65b3d', '#f1e1c9', '10px'], ['82%', '#0d5a7a', '#d8ecef', '30px'],
      ];
      cells.forEach((c) => c.classList.remove('on'));
      const show = (k) => {
        const [w, b, im, r] = looks[k];
        page.style.setProperty('--w', w); page.style.setProperty('--b', b); page.style.setProperty('--im', im);
        page.querySelector('.img').style.borderRadius = r;
        url.textContent = `everydayagent.app/?v=${k + 1}`;
        tag.textContent = `Вариант ${k + 1} из 10`;
        cells[k].classList.add('on');
      };
      if (reduce) { looks.forEach((_, k) => show(k)); return; }
      for (let k = 0; k < 10; k++) later(300 + k * 560, () => show(k));
    },
    6: () => {
      const mem = document.getElementById('mem');
      const hit = document.getElementById('memHit');
      mem.classList.remove('found'); hit.classList.remove('hit');
      later(3200, () => { mem.classList.add('found'); hit.classList.add('hit'); });
    },
    7: () => {
      const mac = document.getElementById('mac');
      const cur = document.getElementById('macCur');
      const rip = document.getElementById('macRip');
      const row = document.getElementById('macRow');
      const field = document.getElementById('macField');
      const ph = document.getElementById('macPh');
      const typed = document.getElementById('macTyped');
      const text = 'Здравствуйте! Конечно, когда удобно созвониться?';
      row.classList.remove('sel'); ph.style.display = ''; typed.textContent = ''; typed.classList.remove('done');
      const at = (el) => {
        const m = mac.getBoundingClientRect(); const r = el.getBoundingClientRect();
        return [((r.left + r.width * 0.45 - m.left) / m.width) * 100, ((r.top + r.height * 0.5 - m.top) / m.height) * 100];
      };
      const moveTo = (el) => { const [x, y] = at(el); cur.style.left = `${x}%`; cur.style.top = `${y}%`; };
      const click = (el) => { const [x, y] = at(el); rip.style.left = `${x}%`; rip.style.top = `${y}%`; rip.classList.remove('go'); void rip.offsetWidth; rip.classList.add('go'); };
      cur.style.left = '78%'; cur.style.top = '30%';
      later(500, () => moveTo(row));
      later(1600, () => { click(row); row.classList.add('sel'); });
      later(3200, () => moveTo(field));
      later(4200, () => {
        click(field); ph.style.display = 'none';
        if (reduce) { typed.textContent = text; return; }
        let k = 0;
        const step = () => { typed.textContent = text.slice(0, ++k); if (k < text.length) later(24, step); };
        step();
      });
      later(6400, () => { ph.style.display = ''; typed.textContent = ''; });
      if (reduce) { row.classList.add('sel'); typed.textContent = ''; }
    },
    8: () => {
      const chips = [...document.querySelectorAll('#chips .chip')];
      chips.forEach((c) => c.classList.remove('busy'));
      if (reduce) { chips.forEach((c) => c.classList.add('busy')); return; }
      chips.forEach((c, k) => later(300 + k * 180, () => c.classList.add('busy')));
    },
    9: () => {
      const cat = document.getElementById('ctaCat');
      later(3000, () => cat.setState?.('done'));
      later(6000, () => cat.setState?.('waiting'));
    },
  };

  function schedule(ms) {
    clearTimeout(slideTimer);
    left = ms; startedAt = Date.now();
    if (playing && cur < N - 1) slideTimer = setTimeout(() => go(cur + 1), ms);
  }

  function go(i, from = cur) {
    i = Math.max(0, Math.min(N - 1, i));
    clearScene();
    slides.forEach((s, k) => {
      s.classList.toggle('on', k === i);
      s.classList.toggle('back', k < i);
      s.setAttribute('aria-hidden', k === i ? 'false' : 'true');
      s.inert = k !== i;
    });
    cur = i;
    const s = slides[i];
    reset(s);
    // let the reset paint before the scene starts
    requestAnimationFrame(() => requestAnimationFrame(() => play(s, i)));
    const d = Number(s.dataset.d || 9) * 1000;
    ticks.forEach((t, k) => { t.className = k < i ? 'done' : ''; t.removeAttribute('aria-current'); });
    void ticks[i].offsetWidth;
    ticks[i].style.setProperty('--d', `${d}ms`);
    ticks[i].className = i === N - 1 ? 'done' : 'now';
    ticks[i].setAttribute('aria-current', 'step');
    countEl.textContent = `${i + 1} из ${N}`;
    btnPrev.disabled = i === 0;
    btnNext.disabled = i === N - 1;
    document.getElementById('dockCat').setState?.(catState[i]);
    if (i === N - 1) { setPlaying(false, true); } else if (from === N - 1 && i === 0 && !reduce) setPlaying(true);
    schedule(d);
    if (location.hash !== `#${i + 1}`) history.replaceState(null, '', `#${i + 1}`);
  }

  function setPlaying(on, ended = false) {
    playing = on;
    document.body.classList.toggle('paused', !on && !reduce);
    document.body.classList.toggle('static', reduce && !on);
    btnPlay.setAttribute('aria-label', on ? 'Пауза' : ended ? 'Смотреть сначала' : 'Продолжить показ');
    btnPlay.dataset.ended = ended ? '1' : '';
  }

  btnPlay.addEventListener('click', () => {
    if (btnPlay.dataset.ended) { setPlaying(true); go(0); return; }
    if (playing) { setPlaying(false); clearTimeout(slideTimer); left -= Date.now() - startedAt; }
    else { setPlaying(true); if (reduce) schedule(Number(slides[cur].dataset.d || 9) * 1000); else schedule(Math.max(800, left)); }
  });
  btnPrev.addEventListener('click', () => go(cur - 1));
  btnNext.addEventListener('click', () => go(cur + 1));

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('a, button') && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(cur + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(cur - 1); }
    else if (e.key === ' ') { e.preventDefault(); btnPlay.click(); }
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(N - 1);
  });

  // swipe left and right; a vertical drag is left alone
  let sx = 0; let sy = 0; let st = 0;
  const deck = document.getElementById('deck');
  deck.addEventListener('touchstart', (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
  deck.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0]; const dx = t.clientX - sx; const dy = t.clientY - sy;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - st < 900) go(cur + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // the tab in the background: hold the show, resume when back
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) { clearTimeout(slideTimer); left -= Date.now() - startedAt; }
    else if (!document.hidden && playing) schedule(Math.max(800, left));
  });
  window.addEventListener('hashchange', () => { const n = parseInt(location.hash.slice(1), 10); if (n >= 1 && n <= N && n - 1 !== cur) go(n - 1); });

  setPlaying(playing);
  const start = parseInt(location.hash.slice(1), 10);
  const boot = () => go(start >= 1 && start <= N ? start - 1 : 0);
  if (customElements.get('mf-spark')) boot();
  else customElements.whenDefined('mf-spark').then(boot);
  setTimeout(() => { if (cur < 0) boot(); }, 1500);
})();
