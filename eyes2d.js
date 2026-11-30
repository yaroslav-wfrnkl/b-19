/* Глаза маскота JL — перенос EyesPainter из приложения JL VPN (lib/map/eyes.dart) на canvas 2D.
   Всё в единицах u (в приложении — радиус глобуса): центр между глазами — (0, 0), +y вниз.
   Один и тот же код рисует глаза поверх стартового кадра (следят за пальцем) и в запекании фильма. */
const BRAND_END = [154, 92, 255], BRAND_START = [58, 176, 255];
const TOP = [38, 21, 83], BOTTOM = [18, 10, 44], PUPIL = [7, 4, 20];
const PLACE = { x: 0.62, y: 0 };            // центры глаз: (±0.62, 0)
const HW = 0.28, HH = 0.135, TILT = 0.20, IRIS = 0.098, REACH = { x: 0.105, y: 0.040 };
const APP_R = 260;                          // радиус глобуса в приложении, px — для толщины линий
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(4)})`;

function almond(g, open) {
  const b = HH * open, a = HW;
  g.moveTo(-a, b * 0.22);
  g.bezierCurveTo(-a * 0.52, -b * 0.92, a * 0.42, -b * 1.42, a * 1.14, -b * 0.30);
  g.bezierCurveTo(a * 0.52, b * 0.72, -a * 0.30, b * 1.30, -a, b * 0.22);
  g.closePath();
}
function lidEdge(g, open) {
  const b = HH * open, a = HW;
  g.moveTo(-a, b * 0.22);
  g.bezierCurveTo(-a * 0.52, -b * 0.92, a * 0.42, -b * 1.42, a * 1.14, -b * 0.30);
}
function lids(g, open) {
  const b = HH * open, a = HW, gg = 0.030;
  g.moveTo(-a * 0.78, -b * 0.55 - gg * 0.4);
  g.bezierCurveTo(-a * 0.35, -b * 1.25 - gg, a * 0.45, -b * 1.55 - gg, a * 1.32, -b * 0.62 - gg * 0.3);
  g.moveTo(-a * 0.72, b * 0.62 + gg * 0.3);
  g.bezierCurveTo(-a * 0.20, b * 1.32 + gg * 0.7, a * 0.40, b * 0.98 + gg * 0.7, a * 0.92, b * 0.18 + gg * 0.2);
}
function slit(g) {
  g.moveTo(0, -0.74); g.quadraticCurveTo(0.42, 0, 0, 0.74); g.quadraticCurveTo(-0.42, 0, 0, -0.74); g.closePath();
}

/** Насколько открыты глаза и видны ли они, по тому, держат ли руки (1 — держат, 0 — отпустили):
    моргнули → прищур → закрылись → погасли. Как в приложении (eyesLook). */
export function eyesLook(holding) {
  const t = Math.max(0, Math.min(1, 1 - holding));
  let open;
  if (t < 0.15) open = 1 - t / 0.15 * 0.92;
  else if (t < 0.32) open = 0.08 + (t - 0.15) / 0.17 * 0.44;
  else if (t < 0.5) open = 0.52;
  else open = 0.52 * (1 - (t - 0.5) / 0.5);
  return { open, show: t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4 };
}

/** Рисует оба глаза. o = { x, y — центр между глазами, px; u — px на единицу; open 0..1; show 0..1;
    lx, ly — точка, на которую смотрят, в единицах от центра; glow 0..1 } */
export function drawEyes(g, o) {
  const { x, y, u, open = 1, show = 1, lx = 0, ly = 0.4, glow = 1 } = o;
  if (show <= 0.002 || u <= 0) return;
  g.save();
  g.translate(x, y); g.scale(u, u);
  // толщина линий — как в приложении при радиусе глобуса APP_R px, то есть пропорционально размеру глаз
  for (const side of [1, -1]) eye(g, side, Math.max(0, open), show, lx, ly, glow, w => w / APP_R);
  g.restore();
}

function eye(g, side, open, show, lx, ly, glow, W) {
  const cx = side * PLACE.x, cy = PLACE.y;
  // куда смотрит — от этого глаза к точке: оба сходятся на ней
  const tx = lx - cx, ty = ly - cy, d = Math.max(Math.hypot(tx, ty), 0.001), st = Math.min(d / 1.5, 1);
  const lkx = tx / d * st, lky = ty / d * st;
  g.save();
  g.translate(cx, cy); g.scale(side, 1); g.rotate(-TILT);
  const mx = lkx * side, my = lky, c = Math.cos(TILT), s = Math.sin(TILT);
  const ix = (mx * c - my * s) * REACH.x, iy = (mx * s + my * c) * REACH.y;
  const op = Math.max(open, 0.015);
  const path = () => { g.beginPath(); almond(g, op); };

  // свечение — только снаружи контура, без размытия: широкие бледные линии
  g.save();
  g.beginPath(); g.rect(-1.5, -1.5, 3, 3); almond(g, op); g.clip('evenodd');
  for (const [w, a] of [[14, 0.05 * glow], [6, 0.11 * glow]]) { path(); g.lineWidth = W(w); g.strokeStyle = rgba(BRAND_END, a * show); g.stroke(); }
  g.restore();

  path();
  const lg = g.createLinearGradient(0, -HH, 0, HH);
  lg.addColorStop(0, rgba(TOP, 0.82 * show)); lg.addColorStop(1, rgba(BOTTOM, 0.82 * show));
  g.fillStyle = lg; g.fill();

  if (open > 0.03) {
    g.save();
    path(); g.clip();
    const rg = g.createRadialGradient(ix, iy, 0, ix, iy, IRIS);
    rg.addColorStop(0.25, rgba(BRAND_END, 0.20 * show)); rg.addColorStop(0.72, rgba(BRAND_END, 0.55 * show)); rg.addColorStop(1, rgba(BRAND_START, 0.62 * show));
    g.beginPath(); g.arc(ix, iy, IRIS, 0, Math.PI * 2); g.fillStyle = rg; g.fill();
    // радужка в своих единицах
    g.save();
    g.translate(ix, iy); g.scale(IRIS, IRIS);
    const unit = IRIS;                       // 1 единица радужки = IRIS единиц глаза
    g.beginPath();
    for (let i = 0; i < 42; i++) {
      const a = i / 42 * Math.PI * 2, o = [0.97, 0.72, 0.85][i % 3];
      g.moveTo(Math.cos(a) * 0.34, Math.sin(a) * 0.34); g.lineTo(Math.cos(a) * o, Math.sin(a) * o);
    }
    g.lineWidth = W(0.7) / unit; g.strokeStyle = rgba(BRAND_START, 0.42 * show); g.stroke();
    g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.lineWidth = W(1.6) / unit; g.strokeStyle = rgba(PUPIL, 0.75 * show); g.stroke();
    g.beginPath(); slit(g); g.fillStyle = rgba(PUPIL, 0.97 * show); g.fill();
    g.lineWidth = W(0.7) / unit; g.strokeStyle = rgba(BRAND_END, 0.40 * show); g.stroke();
    g.restore();
    // тень верхнего века
    g.beginPath(); lidEdge(g, open); g.lineWidth = 0.055; g.strokeStyle = rgba(PUPIL, 0.55 * show); g.stroke();
    // два блика: свет с одной стороны у обоих глаз
    g.beginPath(); g.arc(ix - 0.030 * side, iy - 0.032, 0.0105, 0, Math.PI * 2); g.fillStyle = `rgba(255,255,255,${((0.55 + 0.25 * glow) * show).toFixed(3)})`; g.fill();
    g.beginPath(); g.arc(ix + 0.026 * side, iy + 0.028, 0.005, 0, Math.PI * 2); g.fillStyle = `rgba(255,255,255,${((0.30 + 0.15 * glow) * show).toFixed(3)})`; g.fill();
    g.restore();
  }
  path(); g.lineWidth = W(0.9); g.strokeStyle = rgba(BRAND_END, (0.32 + 0.18 * glow) * show); g.stroke();
  if (open > 0.1) {
    g.beginPath(); lids(g, open); g.lineWidth = W(0.8);
    g.strokeStyle = rgba(BRAND_END, (0.22 + 0.12 * glow) * Math.max(0, Math.min(1, (open - 0.1) / 0.4)) * show); g.stroke();
  }
  g.restore();
}

/** Моргание раз в 4–8 с и плавное слежение за точкой — как EyesMotion в приложении. */
export class EyesMotion {
  constructor(rand = Math.random) { this.r = rand; this.lx = 0; this.ly = 0.4; this.until = this.next(); this.left = 0; }
  next() { return 4 + this.r() * 4; }
  get blink() { return this.left <= 0 ? 0 : 1 - Math.abs(this.left / 0.20 * 2 - 1); }
  step(dt, tx, ty, follow = 4) {
    if (this.left > 0) this.left = Math.max(0, this.left - dt);
    else if ((this.until -= dt) <= 0) { this.until = this.next(); this.left = 0.20; }
    const k = 1 - Math.exp(-dt * follow); this.lx += (tx - this.lx) * k; this.ly += (ty - this.ly) * k;
  }
}
