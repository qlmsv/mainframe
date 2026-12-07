// Spark: the assistant's face. Некит, a little cat that shows what the assistant does ("не кот, не кит").
// Usage: <mf-spark state="thinking" size="40"></mf-spark>, or el.setState('done').
// States: idle (breathes, blinks, tail sways), thinking, working, done, error, waiting. Size 24 to 160 px.
// Below 50 px (avatars, the chats button) only the head is drawn, so the cat stays readable. Glow color: --spark-acc; dots: --spark-ink.
// No libraries; respects prefers-reduced-motion.
(() => {
  if (customElements.get('mf-spark')) return;
  const STATES = ['idle', 'thinking', 'working', 'done', 'error', 'waiting'];
  let uid = 0;

  const CSS = `
:host { display: inline-block; width: var(--s, 40px); height: var(--s, 40px); flex: none; vertical-align: middle; line-height: 0;
  --acc: var(--spark-acc, #e2602b); --ink: var(--spark-ink, #f6a77c); }
svg { width: 100%; height: 100%; overflow: visible; display: block; }
svg * { transform-box: fill-box; transform-origin: center; }
.all, .hpos { transform-box: view-box; transform-origin: 0 0; }
.hpos { transform: translate(50px, 44px) scale(.84) translate(-50px, -50px); transition: transform .4s; }
.glow { animation: glow 3.4s ease-in-out infinite; }
@keyframes glow { 50% { opacity: .55; transform: scale(1.06); } }
.torso { animation: breath 3.4s ease-in-out infinite; }
@keyframes breath { 50% { transform: scale(1.04, .97); } }
.head { transition: transform .4s; }
.tail { transform-origin: 10% 80%; animation: sway 3s ease-in-out infinite; }
@keyframes sway { 50% { transform: rotate(-14deg); } }
.ear { transition: transform .35s; }
.ear.el { transform-origin: 85% 90%; } .ear.er { transform-origin: 15% 90%; }
.eyes { transition: opacity .2s; } .eh, .ee { opacity: 0; }
.look { transition: transform .3s; }
.eo { transition: transform .1s; }
:host(.blink) .eo { transform: scaleY(.12); }
.blush { opacity: .4; transition: opacity .3s; }
.fx { opacity: 0; transition: opacity .3s ease; }
/* thinking: eyes up, paw at the chin, three dots */
:host([state=thinking]) .fx-think { opacity: 1; }
:host([state=thinking]) .look { transform: translate(2px, -3px); }
:host([state=thinking]) .head { transform: rotate(-6deg); }
:host([state=thinking]) .pr { opacity: 0; }
.dots circle { animation: dot 1.1s infinite ease-in-out; }
.dots circle:nth-child(2) { animation-delay: .15s; } .dots circle:nth-child(3) { animation-delay: .3s; }
@keyframes dot { 50% { transform: translateY(-3px); opacity: .35; } }
/* working: taps the keys with both paws */
:host([state=working]) .fx-work { opacity: 1; }
:host([state=working]) .look { transform: translateY(2.5px); }
:host([state=working]) .pl { animation: tap .36s ease-in-out infinite; }
:host([state=working]) .pr { animation: tap .36s ease-in-out -.18s infinite; }
@keyframes tap { 50% { transform: translateY(-4px); } }
:host([state=working]) .head { animation: nod .72s ease-in-out infinite; }
@keyframes nod { 50% { transform: translateY(1.5px); } }
/* done: happy arcs for eyes, bounces, tail up, sparkles */
:host([state=done]) .eo { opacity: 0; } :host([state=done]) .eh { opacity: 1; }
:host([state=done]) .fx-done { opacity: 1; }
:host([state=done]) .all { animation: hop 1s cubic-bezier(.3,.7,.3,1) 2; }
@keyframes hop { 0%, 70%, 100% { transform: translateY(0); } 35% { transform: translateY(-7px); } }
:host([state=done]) .tail { animation-duration: .5s; }
.sp { animation: tw 1.2s ease-in-out infinite; }
.sp:nth-child(2) { animation-delay: .3s; } .sp:nth-child(3) { animation-delay: .6s; }
@keyframes tw { 0%, 100% { transform: scale(.4); opacity: .2; } 50% { transform: scale(1.1); opacity: 1; } }
/* error: shy, ears pressed down, looks down, blushes, a drop of sweat */
:host([state=error]) .fx-error { opacity: 1; }
:host([state=error]) .ear.el { transform: rotate(-34deg); } :host([state=error]) .ear.er { transform: rotate(34deg); }
:host([state=error]) .eo { opacity: 0; } :host([state=error]) .ee { opacity: 1; }
:host([state=error]) .blush { opacity: .85; }
:host([state=error]) .head { transform: translateY(2px) rotate(4deg); }
:host([state=error]) .tail { animation: none; transform: rotate(30deg); }
/* waiting: looks at you, blinks slowly, head tilted */
:host([state=waiting]) .head { transform: rotate(8deg); }
:host([state=waiting]) .eo { animation: slow 3s ease-in-out infinite; }
@keyframes slow { 0%, 60%, 100% { transform: scaleY(1); } 70%, 78% { transform: scaleY(.12); } }
:host([state=waiting]) .tail { animation-duration: 1.8s; }
/* tiny sizes: only the head, a bit bigger */
:host(.xs) .glow, :host(.xs) .bodyg, :host(.xs) .fx-think, :host(.xs) .fx-done, :host(.xs) .fx-error { display: none; }
:host(.xs) .hpos { transform: translate(50px, 55px) scale(1.06) translate(-50px, -50px); }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;

  const svg = (id) => `<svg viewBox="0 0 100 100" aria-hidden="true">
  <defs>
    <radialGradient id="${id}g"><stop offset="0" style="stop-color:var(--acc)" stop-opacity=".34"/><stop offset=".6" style="stop-color:var(--acc)" stop-opacity=".1"/><stop offset="1" style="stop-color:var(--acc)" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}f" cx="40%" cy="28%" r="78%"><stop offset="0" stop-color="#ffd2a6"/><stop offset=".5" stop-color="#f7a065"/><stop offset="1" stop-color="#e2722f"/></radialGradient>
    <linearGradient id="${id}e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9fa0"/><stop offset="1" stop-color="#ffc9b8"/></linearGradient>
    <radialGradient id="${id}b"><stop offset="0" stop-color="#ff7b7b" stop-opacity=".75"/><stop offset="1" stop-color="#ff7b7b" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}i" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="#5a3420"/><stop offset=".6" stop-color="#22140c"/><stop offset="1" stop-color="#120a06"/></radialGradient>
  </defs>
  <circle class="glow" cx="50" cy="52" r="46" fill="url(#${id}g)"/>
  <g class="all">
    <g class="bodyg">
      <path class="tail" d="M65 90C81 95 91 85 88 71.5C87 66.5 83 64.5 80.5 67" fill="none" stroke="url(#${id}f)" stroke-width="7.5" stroke-linecap="round"/>
      <path class="torso" d="M29 86C29 74 38 69 50 69S71 74 71 86C71 94 62 97 50 97S29 94 29 86Z" fill="url(#${id}f)" stroke="#c45a22" stroke-opacity=".35" stroke-width="1"/>
      <path d="M41 88C41 80 45 77 50 77S59 80 59 88C59 93 55 95 50 95S41 93 41 88Z" fill="#fff4ea"/>
      <g class="fx fx-work"><rect x="26" y="91.5" width="48" height="8" rx="3" fill="#2d3038"/><path d="M31 95.5h4M38 95.5h4M45 95.5h10M58 95.5h4M65 95.5h4" stroke="#7d828d" stroke-width="1.7" stroke-linecap="round"/></g>
      <g class="paw pl"><ellipse cx="40.5" cy="94" rx="6.2" ry="4.4" fill="#fff4ea" stroke="#d98a5a" stroke-opacity=".45" stroke-width=".8"/><path d="M38.6 95.6v-1.6M42.4 95.6v-1.6" stroke="#d98a5a" stroke-width="1" stroke-linecap="round" opacity=".7"/></g>
      <g class="paw pr"><ellipse cx="59.5" cy="94" rx="6.2" ry="4.4" fill="#fff4ea" stroke="#d98a5a" stroke-opacity=".45" stroke-width=".8"/><path d="M57.6 95.6v-1.6M61.4 95.6v-1.6" stroke="#d98a5a" stroke-width="1" stroke-linecap="round" opacity=".7"/></g>
    </g>
    <g class="hpos"><g class="head">
      <g class="ear el"><path d="M20 44C16 30 18 17 23.5 11C26.5 8 30.5 8.5 33.5 11.5L48 26Z" fill="url(#${id}f)" stroke="#c45a22" stroke-opacity=".35" stroke-width="1"/><path d="M26.5 34C25 26 25.8 19.5 28.3 16.5L39.5 27.5Z" fill="url(#${id}e)"/></g>
      <g class="ear er"><path d="M80 44C84 30 82 17 76.5 11C73.5 8 69.5 8.5 66.5 11.5L52 26Z" fill="url(#${id}f)" stroke="#c45a22" stroke-opacity=".35" stroke-width="1"/><path d="M73.5 34C75 26 74.2 19.5 71.7 16.5L60.5 27.5Z" fill="url(#${id}e)"/></g>
      <path class="face" d="M50 23C70 23 83.5 35 83.5 52C83.5 60 80.5 66 76 69.5L80.5 73.5L72.5 73.5C66.5 78.5 58.5 80.5 50 80.5S33.5 78.5 27.5 73.5L19.5 73.5L24 69.5C19.5 66 16.5 60 16.5 52C16.5 35 30 23 50 23Z" fill="url(#${id}f)" stroke="#c45a22" stroke-opacity=".35" stroke-width="1"/>
      <ellipse cx="39" cy="32" rx="10" ry="4.5" fill="#fff" opacity=".2"/>
      <g fill="#d2632a" opacity=".8"><path d="M50 24.5C48.4 28.5 48.4 32 50 35.5C51.6 32 51.6 28.5 50 24.5Z"/><path d="M42 25.6C41.4 29 42.2 32 44.4 34.4C44.8 31 44.2 28 42 25.6Z"/><path d="M58 25.6C58.6 29 57.8 32 55.6 34.4C55.2 31 55.8 28 58 25.6Z"/><path d="M17 49C20.5 48.6 23.5 49.4 25.5 51C23 52.4 20 52.6 17.2 52Z"/><path d="M83 49C79.5 48.6 76.5 49.4 74.5 51C77 52.4 80 52.6 82.8 52Z"/></g>
      <path d="M50 60.5C46.5 57.5 38.5 58.5 38.5 65C38.5 70.5 44.5 72.5 50 70C55.5 72.5 61.5 70.5 61.5 65C61.5 58.5 53.5 57.5 50 60.5Z" fill="#fff4ea"/>
      <g class="blush"><ellipse cx="29" cy="62.5" rx="6" ry="3.6" fill="url(#${id}b)"/><ellipse cx="71" cy="62.5" rx="6" ry="3.6" fill="url(#${id}b)"/></g>
      <g class="eyes eo"><g class="look"><ellipse cx="36.5" cy="52" rx="6.4" ry="7.6" fill="url(#${id}i)"/><ellipse cx="63.5" cy="52" rx="6.4" ry="7.6" fill="url(#${id}i)"/><circle cx="38.9" cy="48.8" r="2.6" fill="#fff"/><circle cx="65.9" cy="48.8" r="2.6" fill="#fff"/><circle cx="34.4" cy="55.4" r="1.1" fill="#fff" opacity=".8"/><circle cx="61.4" cy="55.4" r="1.1" fill="#fff" opacity=".8"/></g></g>
      <path class="eyes eh" d="M30.5 54Q36.5 46 42.5 54M57.5 54Q63.5 46 69.5 54" fill="none" stroke="#2a170d" stroke-width="3.2" stroke-linecap="round"/>
      <path class="eyes ee" d="M31 53Q36.5 57.5 42 53M58 53Q63.5 57.5 69 53" fill="none" stroke="#2a170d" stroke-width="3" stroke-linecap="round"/>
      <path d="M46.8 59.6h6.4q1 0 .4.8l-2.6 2.9q-1 1-2 0l-2.6-2.9q-.6-.8.4-.8z" fill="#ff8a95"/>
      <ellipse cx="49" cy="60.4" rx="1.3" ry=".6" fill="#fff" opacity=".6"/>
      <path class="mouth" d="M45.2 65.4q2.4 2.8 4.8.3q2.4 2.5 4.8-.3" stroke="#5a2a16" stroke-width="1.6" stroke-linecap="round" fill="none"/>
      <path d="M30.5 60.5 19.5 58.5M30.5 64.5 20 65.5M69.5 60.5 80.5 58.5M69.5 64.5 80 65.5" stroke="#fff4ea" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>
      <path class="fx fx-error" d="M81 29q-4.2 6.2 0 8.4q4.2-2.2 0-8.4z" fill="#8fd3ff"/>
    </g></g>
    <ellipse class="fx fx-think chin" cx="62" cy="73" rx="6.2" ry="4.6" fill="#fff4ea" stroke="#d98a5a" stroke-opacity=".45" stroke-width=".8"/>
  </g>
  <g class="fx fx-think dots" style="fill:var(--ink)"><circle cx="76" cy="12" r="3.2"/><circle cx="85" cy="12" r="3.2"/><circle cx="94" cy="12" r="3.2"/></g>
  <g class="fx fx-done"><path class="sp" d="M10 14 l2.2 5.5 5.5 2.2 -5.5 2.2 -2.2 5.5 -2.2 -5.5 -5.5 -2.2 5.5 -2.2z" fill="#ffb020"/><path class="sp" d="M90 10 l1.8 4.5 4.5 1.8 -4.5 1.8 -1.8 4.5 -1.8 -4.5 -4.5 -1.8 4.5 -1.8z" fill="#1f9d55"/><path class="sp" d="M92 78 l1.5 3.8 3.8 1.5 -3.8 1.5 -1.5 3.8 -1.5 -3.8 -3.8 -1.5 3.8 -1.5z" fill="#f6a77c"/></g>
</svg>`;

  class Spark extends HTMLElement {
    static get observedAttributes() { return ['size', 'state']; }
    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style>${svg(`spk${++uid}`)}`;
    }
    connectedCallback() {
      if (!this.hasAttribute('state')) this.setAttribute('state', 'idle');
      this.applySize();
      this.setAttribute('role', 'img');
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Помощник');
      const blink = () => {
        if (!this.isConnected) return;
        this.classList.add('blink');
        setTimeout(() => this.classList.remove('blink'), 140);
        this.timer = setTimeout(blink, 2400 + Math.random() * 3600);
      };
      this.timer = setTimeout(blink, 600 + Math.random() * 2400);
    }
    disconnectedCallback() { clearTimeout(this.timer); }
    attributeChangedCallback(name) { if (name === 'size') this.applySize(); }
    applySize() {
      const s = Math.max(24, Math.min(160, Number(this.getAttribute('size')) || 40));
      this.style.setProperty('--s', `${s}px`);
      this.classList.toggle('xs', s < 50);
    }
    setState(name) { this.setAttribute('state', STATES.includes(name) ? name : 'idle'); return this; }
    get state() { return this.getAttribute('state') || 'idle'; }
  }
  customElements.define('mf-spark', Spark);
  window.MFSpark = { STATES, html: (state = 'idle', size = 40, extra = '') => `<mf-spark state="${state}" size="${size}" ${extra}></mf-spark>` };
})();
