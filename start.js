/* Стартовый экран: кадр фильма (часы) + слои «боке» на разной глубине + имя из летящих букв.
   По ENGINE START — «пролёт» сквозь слои: надписи и огни уносятся мимо камеры, а часы остаются
   ровно там же, где их подхватывает первый кадр фильма. */
import { letters, flyIn, blurIn } from './fx.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const easeIn = x => Math.pow(clamp(x), 2.2);
const backOut = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const rnd = (() => { let s = 6122026; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const $ = s => document.querySelector(s);

export function initStart(name, age) {
  const root = $('#s-start'), watch = $('#stWatch'), near = $('#stNear'), far = $('#stFar'), shade = $('#stShade');
  const kicker = $('#stKicker'), nameEl = $('#stName'), ageEl = $('#stAge'), bottom = $('#stBottom'), top = $('#stTop'), load = $('#load'), btn = $('#engine');
  root.classList.add('anim');
  // огни: дальние — мелкие и чёткие, медленные; ближние — крупные, мягкие, быстрее (параллакс)
  const dots = (layer, n, rMin, rMax, soft, dMin, dMax) => {
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i'), r = rMin + rnd() * (rMax - rMin);
      d.className = 'bk' + (soft ? ' soft' : '');
      d.style.cssText = `width:${r}px;height:${r}px;left:${(rnd() * 110 - 5).toFixed(1)}%;top:${(rnd() * 105 - 2).toFixed(1)}%;` +
        `--dx:${((rnd() - .5) * 60).toFixed(0)}px;--dy:${(-20 - rnd() * 50).toFixed(0)}px;--o:${(0.35 + rnd() * 0.55).toFixed(2)};` +
        `animation-duration:${(dMin + rnd() * (dMax - dMin)).toFixed(1)}s,${(2.4 + rnd() * 3).toFixed(1)}s;animation-delay:${(-rnd() * 12).toFixed(1)}s,${(-rnd() * 4).toFixed(1)}s`;
      layer.appendChild(d);
    }
  };
  dots(far, 34, 4, 11, false, 9, 16);
  dots(near, 10, 54, 130, true, 6, 10);
  const spans = letters(nameEl, name);
  ageEl.textContent = `${age} лет`;

  // часы появляются, только когда картинка уже загружена (иначе анимация пройдёт по пустому экрану)
  let wT = -1; const wImg = new Image(); const loaded = new Promise(res => { wImg.onload = wImg.onerror = () => { wT = performance.now(); res(); }; });
  wImg.src = 'start/watch.jpg';
  let t0 = -1, launchT = -1, onLaunched = null, ready = false, px = 0, py = 0, tx = 0, ty = 0;
  const set = (el, o, tr, f) => { el.style.opacity = o.toFixed(3); el.style.transform = tr; if (f !== undefined) el.style.filter = f; };
  addEventListener('pointermove', e => { tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

  function frame(now) {
    if (!root.isConnected) return;
    requestAnimationFrame(frame);
    if (t0 < 0 || !root.classList.contains('on')) return;
    const t = (now - t0) / 1000;
    px += (tx - px) * 0.05; py += (ty - py) * 0.05;
    const bx = Math.sin(t * 0.35) * 0.6 + px, by = Math.cos(t * 0.28) * 0.5 + py;   // «дыхание» камеры + курсор
    // появление
    const tw = wT < 0 ? 0 : Math.min(t, (now - wT) / 1000), w = easeOut(tw / 1.7);
    let ws = 1.14 - 0.14 * w, wb = 7 * (1 - easeOut(tw / 1.25));
    let farS = 1.3 - 0.3 * easeOut((t - 0.2) / 1.6), nearS = 1.6 - 0.6 * easeOut((t - 0.35) / 1.5);
    let farO = clamp((t - 0.25) / 1.0), nearO = clamp((t - 0.45) / 1.1), uiK = 1, uiS = 1, uiB = 0, wO = 1;
    // пролёт по кнопке
    if (launchT >= 0) {
      const L = (now - launchT) / 1000, k = easeIn(L / 0.75);
      farS *= 1 + 0.9 * k; nearS *= 1 + 2.2 * k; farO *= 1 - k; nearO *= 1 - easeOut(L / 0.7);
      uiK = 1 - easeOut(L / 0.55); uiS = 1 + 0.9 * k; uiB = 9 * k;
      ws *= 1 + 0.35 * k; wb += 8 * k; wO = 1 - easeOut(L / 0.72);   // часы уходят вглубь, в темноту
      if (L >= 0.75 && onLaunched) { const cb = onLaunched; onLaunched = null; cb(); }
    }
    set(watch, Math.min(1, w * 1.6) * wO, `scale(${ws.toFixed(4)})`, wb > 0.05 ? `blur(${wb.toFixed(2)}px)` : 'none');
    set(far, farO, `translate3d(${(bx * 6).toFixed(1)}px,${(by * 5).toFixed(1)}px,0) scale(${farS.toFixed(4)})`);
    set(near, nearO, `translate3d(${(bx * 22).toFixed(1)}px,${(by * 18).toFixed(1)}px,0) scale(${nearS.toFixed(4)})`);
    shade.style.opacity = (clamp((t - 0.3) / 0.9) * uiK).toFixed(3);
    // надписи
    blurIn(kicker, (t - 0.7) / 0.5);
    flyIn(spans, t, 0.85, 0.07, 0.85);
    blurIn(ageEl, (t - 1.55) / 0.45);
    const b = backOut((t - 1.75) / 0.5);
    btn.style.transform = `scale(${(0.6 + 0.4 * b).toFixed(4)})`; btn.style.opacity = (clamp((t - 1.75) / 0.25) * (btn.disabled ? 0.45 : 1)).toFixed(3);
    load.style.opacity = clamp((t - 2.0) / 0.3).toFixed(3);
    set(top, uiK, `translate3d(${(bx * 10).toFixed(1)}px,${(by * 8 - 60 * (uiS - 1)).toFixed(1)}px,0) scale(${uiS.toFixed(4)})`, uiB > 0.05 ? `blur(${uiB.toFixed(2)}px)` : 'none');
    set(bottom, uiK, `translate3d(0,${(70 * (uiS - 1)).toFixed(1)}px,0) scale(${uiS.toFixed(4)})`, uiB > 0.05 ? `blur(${uiB.toFixed(2)}px)` : 'none');
  }
  requestAnimationFrame(frame);
  return {
    loaded,
    play() { if (t0 < 0) t0 = performance.now(); },
    restart() { t0 = performance.now(); if (wT >= 0) wT = t0; },
    ready() { ready = true; },
    launch(cb) { if (launchT < 0) { launchT = performance.now(); onLaunched = cb; } },
  };
}

