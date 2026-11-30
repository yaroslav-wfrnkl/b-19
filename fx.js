// fx.js — «кинетика» поверх 3D: вспышка с лучами, слоган из летящих букв со сменой слова, имя в финале.
// Всё на DOM: лёгкие слои с transform/opacity, видеокарта их почти не замечает.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const rnd = (() => { let s = 19061206; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

/* ───────── вспышка с лучами ───────── */
const COLORS = {
  gold: ['255,247,224', '255,206,110', '255,150,40'],
  white: ['255,255,255', '255,240,214', '255,205,150'],
  green: ['236,255,244', '120,255,190', '30,200,120'],
};
function drawBurst(cv, color) {
  const S = cv.width, c = S / 2, g = cv.getContext('2d'), [hot, mid, edge] = COLORS[color] || COLORS.gold;
  g.clearRect(0, 0, S, S); g.globalCompositeOperation = 'lighter';
  // лучи разной длины и толщины, сужаются к концу
  const N = 64;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.09, L = S * (0.2 + rnd() * 0.3) * (i % 4 === 0 ? 1.0 : 0.72), w = S * (0.0025 + rnd() * 0.006);
    g.save(); g.translate(c, c); g.rotate(a);
    const lg = g.createLinearGradient(0, 0, L, 0);
    lg.addColorStop(0, `rgba(${hot},.95)`); lg.addColorStop(0.35, `rgba(${mid},.55)`); lg.addColorStop(1, `rgba(${edge},0)`);
    g.fillStyle = lg; g.beginPath(); g.moveTo(S * 0.02, -w); g.lineTo(L, 0); g.lineTo(S * 0.02, w); g.closePath(); g.fill();
    g.restore();
  }
  const halo = g.createRadialGradient(c, c, 0, c, c, S * 0.5);
  halo.addColorStop(0, `rgba(${mid},.42)`); halo.addColorStop(0.35, `rgba(${edge},.14)`); halo.addColorStop(1, `rgba(${edge},0)`);
  g.fillStyle = halo; g.fillRect(0, 0, S, S);
  const core = g.createRadialGradient(c, c, 0, c, c, S * 0.11);
  core.addColorStop(0, `rgba(${hot},1)`); core.addColorStop(0.5, `rgba(${hot},.75)`); core.addColorStop(1, `rgba(${mid},0)`);
  g.fillStyle = core; g.fillRect(0, 0, S, S);
}
export class Burst {
  constructor(parent, cls = '') {
    this.el = document.createElement('canvas'); this.el.className = 'burst ' + cls; this.el.width = this.el.height = 640;
    parent.appendChild(this.el); this.t = -1; this.color = ''; this.spin = 0;
  }
  fire(color = 'gold', dur = 1.3, peak = 1) { if (color !== this.color) { drawBurst(this.el, color); this.color = color; } this.t = 0; this.dur = dur; this.peak = peak; this.spin = (rnd() - 0.5) * 30; }
  update(dt) {
    if (this.t < 0) return;
    this.t += dt; const k = this.t / this.dur;
    if (k >= 1) { this.t = -1; this.el.style.opacity = '0'; return; }
    const s = 0.2 + 1.25 * easeOut(this.t / 0.55), r = this.spin + 26 * k;
    const o = this.peak * (k < 0.06 ? k / 0.06 : 1 - smooth((k - 0.3) / 0.7));
    this.el.style.transform = `translate(-50%,-50%) scale(${s.toFixed(3)}) rotate(${r.toFixed(1)}deg)`;
    this.el.style.opacity = o.toFixed(3);
  }
  get busy() { return this.t >= 0; }
}

/* ───────── буквы, прилетающие из глубины ───────── */
function letters(el, text) {
  el.textContent = '';
  return [...text].map(ch => {
    const s = document.createElement('span'); s.className = 'fl'; s.textContent = ch === ' ' ? ' ' : ch;
    s.dataset.x = ((rnd() - 0.5) * 2 * (140 + rnd() * 160)).toFixed(0); s.dataset.y = ((rnd() - 0.5) * 2 * (90 + rnd() * 120)).toFixed(0);
    s.dataset.z = (-520 + rnd() * 760).toFixed(0); s.dataset.rx = ((rnd() - 0.5) * 120).toFixed(0); s.dataset.ry = ((rnd() - 0.5) * 160).toFixed(0); s.dataset.rz = ((rnd() - 0.5) * 80).toFixed(0);
    el.appendChild(s); return s;
  });
}
function flyIn(spans, t, t0, stagger = 0.05, dur = 0.75) {
  spans.forEach((s, i) => {
    const k = easeOut((t - t0 - i * stagger) / dur), m = 1 - k, d = s.dataset;
    if (s._k === k) return; s._k = k;
    s.style.opacity = clamp(k * 2.2).toFixed(3);
    s.style.transform = k >= 1 ? 'none' : `translate3d(${(d.x * m).toFixed(1)}px,${(d.y * m).toFixed(1)}px,${(d.z * m).toFixed(1)}px) rotateX(${(d.rx * m).toFixed(1)}deg) rotateY(${(d.ry * m).toFixed(1)}deg) rotateZ(${(d.rz * m).toFixed(1)}deg)`;
    s.style.filter = k >= 1 ? 'none' : `blur(${(9 * m).toFixed(2)}px)`;
  });
}
// слово «проявляется»: из размытия и чуть снизу
function blurIn(el, k) {
  k = easeOut(k); if (el._k === k) return; el._k = k;
  el.style.opacity = k.toFixed(3);
  el.style.transform = k >= 1 ? 'none' : `translateY(${((1 - k) * 0.35).toFixed(3)}em)`;
  el.style.filter = k >= 1 ? 'none' : `blur(${((1 - k) * 8).toFixed(2)}px)`;
}

/* ───────── слоган: слова проявляются → «в деньгах.» собирается из букв → вспышка → блик по золоту ───────── */
export function makeSlogan(root, line1, line2, line3, onBurst) {
  const l1 = root.querySelector('.l1'), l2 = root.querySelector('.l2'), l3 = root.querySelector('.l3');
  l1.textContent = ''; l2.textContent = ''; l3.textContent = '';
  const mk = (p, t, cls) => { const s = document.createElement('span'); s.className = cls; s.textContent = t; p.appendChild(s); return s; };
  const words = (el, line) => line.split(' ').map((w, i) => { if (i) el.append(' '); return mk(el, w, 'w'); });
  const w1 = words(l1, line1), w2 = words(l2, line2);
  const fin = document.createElement('span'); fin.className = 'fin'; l3.appendChild(fin);
  const fl = letters(fin, line3);
  const burst = new Burst(root, 'b-slogan');
  const T_FIN = 1.75, T_BURST = T_FIN + 0.55, T_SHINE = T_FIN + 0.95, SHINE = 0.9, T_END = T_FIN + 2.05;
  let t = -1, fired = false, geo = null;
  // блик: косая светлая полоса проходит по всему слову (у каждой буквы свой фон — сдвигаем его на позицию буквы)
  function shine(u) {
    if (!geo) { const W = fin.offsetWidth || 1; geo = { W, off: fl.map(s => s.offsetLeft) }; }
    const W = geo.W, k = smooth(u), shift = -1.8 * W + 1.6 * W * k;
    fl.forEach((s, i) => {
      s.style.backgroundSize = u > 0 && u < 1 ? `${(W * 3).toFixed(0)}px 100%, 100% 100%` : '0 0, 100% 100%';
      s.style.backgroundPosition = `${(shift - geo.off[i]).toFixed(1)}px 0, 0 0`;
    });
  }
  function render() {
    w1.forEach((w, i) => blurIn(w, (t - i * 0.16) / 0.5));
    w2.forEach((w, i) => blurIn(w, (t - 1.0 - i * 0.12) / 0.45));
    fin.style.display = t >= T_FIN - 0.05 ? '' : 'none';
    flyIn(fl, t, T_FIN, 0.05, 0.7);
    if (t >= T_FIN) shine((t - T_SHINE) / SHINE);
    if (!fired && t >= T_BURST) { fired = true; burst.fire('gold', 1.4, 0.95); onBurst && onBurst(); }
  }
  return {
    get playing() { return t >= 0 && t < T_END; },
    get started() { return t >= 0; },
    get alpha() { return t < 0 ? 0 : clamp(t / 0.35); },
    update(dt, active) {
      if (t < 0 && active) t = 0;
      if (t >= 0 && t < T_END + 0.1) { t += dt; render(); }
      burst.update(dt);
    },
    finish() { t = T_END + 0.2; render(); },
  };
}

/* ───────── финал: имя собирается из букв, за ним вспышка, потом остальное ───────── */
export function makeFinal(root, nameEl, after, onBurst) {
  const fl = letters(nameEl, nameEl.dataset.text || nameEl.textContent);
  const burst = new Burst(root, 'b-final');
  let t = -1, fired = false, done = false;
  fl.forEach(s => { s.style.opacity = '0'; });
  after.forEach(el => { el.style.opacity = '0'; });
  return {
    start() { if (t < 0) t = 0; },
    update(dt) {
      if (t >= 0 && !done) {
        t += dt;
        flyIn(fl, t, 0, 0.08, 0.9);
        after.forEach((el, i) => blurIn(el, (t - 1.0 - i * 0.18) / 0.6));
        if (!fired && t >= 0.75) { fired = true; burst.fire('gold', 1.6, 0.9); onBurst && onBurst(); }
        if (t > 3) done = true;
      }
      burst.update(dt);
    },
    get t() { return t; },
  };
}

export { letters, flyIn, blurIn };
