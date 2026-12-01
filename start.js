/* Стартовый экран: кадр фильма с маскотом JL (руки держат шар-кнопку, часы на запястье) + живые глаза поверх
   кадра (следят за пальцем, моргают) + огни «боке» + имя из летящих букв.
   По ENGINE START глаза переводят взгляд на часы — и фильм продолжается с этого же кадра (там глаза уже запечены). */
import { letters, flyIn, blurIn } from './fx.js';
import { drawEyes, EyesMotion } from './eyes2d.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const easeIn = x => Math.pow(clamp(x), 2.2);
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const backOut = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const rnd = (() => { let s = 6122026; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const $ = s => document.querySelector(s);

export function initStart(name, age) {
  const root = $('#s-start'), img = $('#stImg'), near = $('#stNear'), far = $('#stFar'), shade = $('#stShade'), eyesCv = $('#stEyes');
  const kicker = $('#stKicker'), nameEl = $('#stName'), ageEl = $('#stAge'), bottom = $('#stBottom'), top = $('#stTop'), load = $('#load'), btn = $('#engine'), prog = $('#engineProg');
  const eg = eyesCv.getContext('2d');
  const imgL = $('#stImgL'), countEl = $('#stCount'), countTxt = $('#count');
  let locked = false, unlockT = -1;
  root.classList.add('anim');
  // огни: дальние — мелкие и чёткие, медленные; ближние — крупные, мягкие, быстрее (параллакс)
  const dots = (layer, n, rMin, rMax, soft, dMin, dMax) => {
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i'), r = rMin + rnd() * (rMax - rMin);
      d.className = 'bk' + (soft ? ' soft' : '');
      d.style.cssText = `width:${r}px;height:${r}px;left:${(rnd() * 110 - 5).toFixed(1)}%;top:${(rnd() * 105 - 2).toFixed(1)}%;` +
        `--dx:${((rnd() - .5) * 60).toFixed(0)}px;--dy:${(-20 - rnd() * 50).toFixed(0)}px;--o:${(0.25 + rnd() * 0.45).toFixed(2)};` +
        `animation-duration:${(dMin + rnd() * (dMax - dMin)).toFixed(1)}s,${(2.4 + rnd() * 3).toFixed(1)}s;animation-delay:${(-rnd() * 12).toFixed(1)}s,${(-rnd() * 4).toFixed(1)}s`;
      layer.appendChild(d);
    }
  };
  dots(far, 26, 4, 10, false, 9, 16);
  dots(near, 7, 54, 120, true, 6, 10);
  const spans = letters(nameEl, name);
  ageEl.textContent = `${age} лет`;

  // кадр и разметка к нему (где глаза, шар, часы — в пикселях кадра 1080×2160)
  let meta = null, wT = -1;
  const wImg = new Image();
  const imgP = new Promise(res => { wImg.onload = wImg.onerror = res; });
  wImg.src = 'start/mascot.jpg';
  const metaP = fetch('start/start.json').then(r => r.json()).then(j => { meta = j; }).catch(() => {});
  const lImg = new Image(); const lImgP = new Promise(res => { lImg.onload = lImg.onerror = res; }); lImg.src = 'start/mascot_lock.jpg';
  const loaded = Promise.all([imgP, metaP, lImgP]).then(() => { wT = performance.now(); layout(); });

  // кадр вписан так же, как видео фильма: cover, а на широких экранах — contain
  let fit = { s: 1, x: 0, y: 0 };
  function layout() {
    const W = innerWidth, H = innerHeight, iw = meta ? meta.W : 1080, ih = meta ? meta.H : 2160;
    const s = W / H >= 0.6 ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
    fit = { s, x: (W - iw * s) / 2, y: (H - ih * s) / 2 };
    const dpr = Math.min(devicePixelRatio || 1, 2);
    eyesCv.width = Math.round(W * dpr); eyesCv.height = Math.round(H * dpr);
    if (meta) {
      const [bx, by, br] = meta.ball, r = br * s;
      const box = { left: `${(fit.x + bx * s - r).toFixed(1)}px`, top: `${(fit.y + by * s - r).toFixed(1)}px`, width: `${(2 * r).toFixed(1)}px`, height: `${(2 * r).toFixed(1)}px` };
      Object.assign(btn.style, box); Object.assign(countEl.style, box);
      countTxt.style.fontSize = `${(r * 0.19).toFixed(1)}px`; countEl.querySelector('.cd-lbl').style.fontSize = `${Math.max(7, r * 0.062).toFixed(1)}px`;
    }
  }
  addEventListener('resize', layout);

  // взгляд: за пальцем/курсором; без него — иногда поглядывает по сторонам
  const motion = new EyesMotion(rnd);
  let ptr = null, ptrT = -1e9, glance = null, untilGlance = 2.5;
  const setPtr = e => { ptr = [e.clientX, e.clientY]; ptrT = performance.now(); };
  addEventListener('pointermove', setPtr, { passive: true });
  addEventListener('pointerdown', setPtr, { passive: true });

  let t0 = -1, last = 0, launchT = -1, onLaunched = null, fromLook = null;
  let px = 0, py = 0;
  const set = (el, o, tr, f) => { el.style.opacity = o.toFixed(3); el.style.transform = tr; if (f !== undefined) el.style.filter = f; };

  function eyes(now, dt, t, show) {
    eg.setTransform(1, 0, 0, 1, 0, 0); eg.clearRect(0, 0, eyesCv.width, eyesCv.height);
    if (!meta || show <= 0) return;
    const k = eyesCv.width / innerWidth;
    const [ex, ey, eu] = meta.eyes, X = (fit.x + ex * fit.s) * k, Y = (fit.y + ey * fit.s) * k, U = eu * fit.s * k;
    // куда смотреть (в единицах глаз от их центра)
    let tx, ty;
    if (ptr && now - ptrT < 4000) { tx = (ptr[0] * k - X) / U; ty = (ptr[1] * k - Y) / U; }
    else {
      if ((untilGlance -= dt) <= 0) { untilGlance = 2 + rnd() * 4; glance = rnd() < 0.55 ? [rnd() * 3 - 1.5, rnd() * 2 - 0.5] : null; }
      [tx, ty] = glance || meta.home || [0, 1.6];
    }
    motion.step(dt, tx, ty);
    let lx = motion.lx, ly = motion.ly, open = 1 - motion.blink;
    // просыпается: глаза приоткрываются, моргают и открываются
    const wake = t - 1.0;
    if (wake < 0) open = 0; else if (wake < 0.5) open = smooth(wake / 0.5) * 0.55; else if (wake < 0.7) open = 0.55 * (1 - (wake - 0.5) / 0.2); else if (wake < 1.0) open = smooth((wake - 0.7) / 0.3);
    // по нажатию: взгляд на часы — ровно как в первом кадре фильма
    if (launchT >= 0) {
      const L = (now - launchT) / 1000, a = smooth(L / 0.32);
      if (!fromLook) fromLook = [lx, ly, open];
      lx = fromLook[0] + (meta.look[0] - fromLook[0]) * a; ly = fromLook[1] + (meta.look[1] - fromLook[1]) * a; open = fromLook[2] + (1 - fromLook[2]) * a;
    }
    const [bx, by, br] = meta.ball;
    eg.save();
    eg.beginPath(); eg.rect(0, 0, eyesCv.width, eyesCv.height); eg.arc((fit.x + bx * fit.s) * k, (fit.y + by * fit.s) * k, br * fit.s * k, 0, Math.PI * 2); eg.clip('evenodd');
    eg.globalAlpha = show;
    drawEyes(eg, { x: X, y: Y, u: U, open, show: 1, lx, ly, glow: 1 });
    eg.restore();
  }

  function frame(now) {
    if (!root.isConnected) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (t0 < 0 || !root.classList.contains('on')) return;
    const t = (now - t0) / 1000;
    px += ((ptr ? (ptr[0] / innerWidth - 0.5) * 2 : 0) - px) * 0.05; py += ((ptr ? (ptr[1] / innerHeight - 0.5) * 2 : 0) - py) * 0.05;
    const bx = Math.sin(t * 0.35) * 0.6 + px, by = Math.cos(t * 0.28) * 0.5 + py;   // «дыхание» огней + палец
    // появление кадра (только когда картинка уже загружена)
    const tw = wT < 0 ? 0 : Math.min(t, (now - wT) / 1000), w = easeOut(tw / 1.7);
    const ws = 1.1 - 0.1 * w, wb = 6 * (1 - easeOut(tw / 1.25));
    let farS = 1.3 - 0.3 * easeOut((t - 0.2) / 1.6), nearS = 1.6 - 0.6 * easeOut((t - 0.35) / 1.5);
    let farO = clamp((t - 0.25) / 1.0), nearO = clamp((t - 0.45) / 1.1), uiK = 1, uiS = 1, uiB = 0;
    // по кнопке: надписи и огни уносятся мимо камеры, кадр остаётся — его подхватывает фильм
    if (launchT >= 0) {
      const L = (now - launchT) / 1000, k = easeIn(L / 0.75);
      farS *= 1 + 0.9 * k; nearS *= 1 + 2.2 * k; farO *= 1 - k; nearO *= 1 - easeOut(L / 0.7);
      uiK = 1 - easeOut(L / 0.5); uiS = 1 + 0.9 * k; uiB = 9 * k;
      if (L >= 0.36 && onLaunched) { const cb = onLaunched; onLaunched = null; cb(); }
    }
    const imgTr = launchT >= 0 ? 'none' : `scale(${ws.toFixed(4)})`, imgO = Math.min(1, w * 1.6);
    set(img, imgO, imgTr, wb > 0.05 && launchT < 0 ? `blur(${wb.toFixed(2)}px)` : 'none');
    // блокировка: шар без надписи + отсчёт поверх; в 00:00 отсчёт гаснет, проступает ENGINE START
    const lk = locked ? 1 : unlockT < 0 ? 0 : 1 - smooth((now - unlockT) / 900);
    set(imgL, imgO * lk, imgTr, wb > 0.05 && launchT < 0 ? `blur(${wb.toFixed(2)}px)` : 'none');
    countEl.style.opacity = (clamp((t - 1.75) / 0.4) * lk).toFixed(3); countEl.style.transform = imgTr;
    eyesCv.style.transform = imgTr; eyesCv.style.opacity = '1'; eyes(now, dt, Math.max(0, tw), imgO);
    set(far, farO, `translate3d(${(bx * 6).toFixed(1)}px,${(by * 5).toFixed(1)}px,0) scale(${farS.toFixed(4)})`);
    set(near, nearO, `translate3d(${(bx * 22).toFixed(1)}px,${(by * 18).toFixed(1)}px,0) scale(${nearS.toFixed(4)})`);
    shade.style.opacity = (clamp((t - 0.3) / 0.9) * uiK).toFixed(3);
    // надписи
    blurIn(kicker, (t - 0.7) / 0.5);
    flyIn(spans, t, 0.85, 0.07, 0.85);
    blurIn(ageEl, (t - 1.55) / 0.45);
    // кнопка — сам шар в кадре; поверх — кольцо загрузки и пульс «готово»
    btn.style.opacity = (clamp((t - 1.75) / 0.4) * uiK * (1 - lk)).toFixed(3); btn.style.pointerEvents = lk > 0.5 ? 'none' : '';
    load.style.opacity = clamp((t - 2.0) / 0.3).toFixed(3);
    set(top, uiK, `translate3d(${(bx * 10).toFixed(1)}px,${(by * 8 - 60 * (uiS - 1)).toFixed(1)}px,0) scale(${uiS.toFixed(4)})`, uiB > 0.05 ? `blur(${uiB.toFixed(2)}px)` : 'none');
    set(bottom, uiK, `translate3d(0,${(70 * (uiS - 1)).toFixed(1)}px,0) scale(${uiS.toFixed(4)})`, uiB > 0.05 ? `blur(${uiB.toFixed(2)}px)` : 'none');
  }
  requestAnimationFrame(frame);
  return {
    loaded,
    play() { if (t0 < 0) t0 = performance.now(); },
    restart() { t0 = performance.now(); if (wT >= 0) wT = t0; },
    progress(k) { if (prog) prog.style.strokeDashoffset = (100 - 100 * clamp(k)).toFixed(2); },
    launch(cb) { if (launchT < 0) { launchT = performance.now(); onLaunched = cb; } },
    get locked() { return locked; },
    lock(on) { if (on === locked) return; locked = on; root.classList.toggle('locked', on); if (!on) unlockT = performance.now(); },
  };
}
