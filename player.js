/* Плеер «запечённого» фильма. Тот же сюжет, что в 3D-версии (main.js), но каждый кадр заранее отрисован
   в максимальном качестве и собран в видео. Прокрутка двигает видео вперёд не быстрее, чем оно идёт само;
   анимации-«паузы» (колокол, барабаны, свечи, слоган) доигрываются сами. Слоган и финал — живой текст поверх. */
import { makeSlogan, makeFinal } from './fx.js';
import { initStart } from './start.js';

const CFG = window.CFG;
const $ = s => document.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const range = (p, a, b) => clamp((p - a) / (b - a));
const band = (p, a, b, f = 0.025) => Math.min(range(p, a, a + f), 1 - range(p, b - f, b));
const Q = (location.search + location.hash).toLowerCase();
const PREVIEW = Q.includes('preview'), DEBUG = Q.includes('debug');
const live = () => { const u = new URL(location.href); u.searchParams.set('live', '1'); location.replace(u.toString()); };

/* ───────── Telegram ───────── */
let TG = null;
(function () {
  const inTg = /tgwebapp/i.test(location.hash) || window.TelegramWebviewProxy || /Telegram/i.test(navigator.userAgent);
  if (!inTg) return;
  const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js';
  s.onload = () => {
    const tg = window.Telegram && window.Telegram.WebApp; if (!tg) return; TG = tg;
    try { tg.ready(); tg.expand(); tg.setHeaderColor('#000000'); tg.setBackgroundColor('#000000'); } catch (e) {}
    try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) {}
    try { if (tg.isVersionAtLeast && tg.isVersionAtLeast('8.0') && /android|iphone|ipad/i.test(navigator.userAgent)) tg.requestFullscreen(); } catch (e) {}
  };
  document.head.appendChild(s);
})();
function haptic(k) {
  try {
    if (TG && TG.HapticFeedback) { k === 'success' ? TG.HapticFeedback.notificationOccurred('success') : TG.HapticFeedback.impactOccurred(k || 'medium'); }
    else if (navigator.vibrate) navigator.vibrate(k === 'heavy' ? 50 : k === 'success' ? [30, 60, 30] : 15);
  } catch (e) {}
}

/* ───────── видео: два элемента, второй заранее стоит на кадре следующего куска — переключение без паузы ───────── */
document.body.classList.add('movie');
const box = document.createElement('div'); box.id = 'mv'; document.body.prepend(box);
const vids = [0, 1].map(i => {
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
  ['muted', 'playsinline', 'webkit-playsinline', 'disablepictureinpicture', 'disableremoteplayback'].forEach(a => v.setAttribute(a, ''));
  v.style.opacity = i ? '0' : '1'; box.appendChild(v); return v;
});
let act = vids[0], sby = vids[1], sbyAt = -1, sbyOk = false;
let M = null, FPS = 30, shown = 0, seeking = false;
const fileT = f => (f + 0.5) / FPS;
const F0 = 0;    // фильм начинается со своего затемнения: стартовый экран уходит в темноту
function prep(f) {
  if (sbyAt === f) return;
  sbyAt = f; sbyOk = false; const v = sby;
  if (!v.paused) v.pause();
  v.currentTime = fileT(f);
  v.addEventListener('seeked', () => { if (sby === v && sbyAt === f) sbyOk = true; }, { once: true });
}
function swap(f, rate = 1) {
  if (sbyAt !== f || !sbyOk) { jump(f, true); return; }        // запасной путь: прыгаем тем же элементом
  const a = act, b = sby;
  b.playbackRate = rate; b.play().catch(() => {});
  b.style.opacity = '1'; a.style.opacity = '0'; a.pause();
  act = b; sby = a; sbyAt = -1; sbyOk = false; shown = f; armFrames();
}
function jump(f, play) {
  seeking = true; shown = f;
  act.currentTime = fileT(f);
  act.addEventListener('seeked', () => { seeking = false; if (play) act.play().catch(() => {}); }, { once: true });
}
function setPlay(on, rate = 1) {
  if (on) {
    if (Math.abs(act.playbackRate - rate) > 0.04) act.playbackRate = rate;
    if (act.paused && !seeking) act.play().catch(() => {});
  } else if (!act.paused) act.pause();
}
// какой кадр на экране: по колбэку кадра (точно), иначе по currentTime
const RVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
function armFrames() {
  if (!RVFC) return;
  const v = act;
  v.requestVideoFrameCallback(function cb(now, md) {
    if (v !== act) return;
    if (!seeking) { shown = Math.floor(md.mediaTime * FPS + 0.01); onFrame(); }
    v.requestVideoFrameCallback(cb);
  });
}

/* ───────── сюжет ───────── */
let S = null, L = 0, NE = 0, SEG = null, ENT = null, CUTS = [], zoomNow = 1;
let mode = 'gate', k = 0, s = 0, tgt = 0, F = 0, inertia = 0, typed = false, entJ = -1, lastHap = -1, rush = -1, lastT = 0;
const inSeg = (f, n) => f >= SEG[n][0] && f < SEG[n][1];
const fileOf = i => i < NE ? SEG['e' + k][0] + i : SEG.main[0] + i - NE;
function storyOf(f) {
  if (inSeg(f, 'main')) return NE + f - SEG.main[0];
  for (let j = 0; j < ENT.length; j++) if (inSeg(f, 'e' + j)) return Math.min(NE - 1, f - SEG['e' + j][0]);
  return -1;
}
const lastLE = v => { let lo = -1, hi = L - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S.PP[m] <= v + 1e-7) lo = m; else hi = m - 1; } return lo; };

/* ───────── надписи ───────── */
const O = { scroll: $('#o-scroll'), slogan: $('#o-slogan') };
const Slogan = makeSlogan(O.slogan, CFG.SLOGAN_1, CFG.SLOGAN_2, CFG.SLOGAN_3, null);
$('#fName').dataset.text = CFG.NAME; $('#fAge').textContent = `${CFG.AGE} лет`;
const Final = makeFinal($('#final'), $('#fName'), [$('#final .k'), $('#fAge')], () => haptic('heavy'));
$('#fSign').textContent = CFG.SIGN; $('#credits').innerHTML = CFG.CREDITS;
$('#fCap').textContent = CFG.PHOTO_CAP || '';
if (!CFG.PHOTO) $('#fPhoto').remove();
// фото в конце: после поздравления содержимое финала плавно поднимается, фото «проявляется» в рамке
function showPhoto() {
  const fin = $('#final'), inner = $('#finIn');
  if (!CFG.PHOTO || fin.classList.contains('photo')) return;
  fin.classList.add('photo');
  requestAnimationFrame(() => {
    const sg = $('#fSign');   // поднимаем ровно настолько, чтобы фото, подпись под ним и «— JL studio» были видны целиком
    const over = sg.offsetTop + sg.offsetHeight - (fin.clientHeight - parseFloat(getComputedStyle(fin).paddingTop) - 28);
    inner.style.transform = `translate3d(0, ${(-Math.max(0, over)).toFixed(0)}px, 0)`;
  });
}
const vis = (el, kk, dy = 10) => { el.style.opacity = kk.toFixed(3); el.style.transform = `translateY(${((1 - kk) * dy).toFixed(1)}px)` + (el === O.slogan ? ' translateY(-50%)' : ''); };
const finEl = $('#final'), skipEl = $('#skip'), blowEl = $('#blow'), dbgEl = $('#fps');
if (DEBUG) dbgEl.style.display = 'block';

/* ───────── управление (как в 3D-версии) ───────── */
const SCREENS = 40, LEAD = 0.02, FIN_LEN = 0.02;
const curPP = () => mode === 'story' || mode === 'final' ? S.PP[Math.max(0, s)] : 0;
const atEnd = () => mode === 'final' || (mode === 'story' && s >= L - 1);
function push(dy) {
  if (!(mode === 'loop' || mode === 'enter' || mode === 'story' || mode === 'final') || !dy) return;
  if (F > 0.995) {
    const before = finEl.scrollTop;
    if (dy > 0 || before > 0) { finEl.scrollTop = before + dy; if (finEl.scrollTop !== before || dy > 0) return; }
  }
  const d = dy / (innerHeight * SCREENS);
  if (d > 0) {
    const top = atEnd() ? 1 + FIN_LEN : Math.min(1, curPP() + LEAD);
    if (tgt < top) tgt = Math.min(top, tgt + d);
  } else tgt = Math.max(0, tgt + d);
}
addEventListener('wheel', e => { e.preventDefault(); push(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1)); }, { passive: false });
let tY = null, tT = 0, tV = 0;
addEventListener('touchstart', e => { tY = e.touches[0].clientY; tT = performance.now(); tV = 0; inertia = 0; }, { passive: true });
addEventListener('touchmove', e => {
  if (tY === null) return; if (e.cancelable) e.preventDefault();
  const y = e.touches[0].clientY, now = performance.now(), dy = tY - y; tY = y;
  tV = lerp(tV, dy / Math.max(1, now - tT), 0.4); tT = now; push(dy * 1.2);
}, { passive: false });
addEventListener('touchend', () => { if (tY !== null && performance.now() - tT < 90) inertia = tV * 16.7 * 1.2; tY = null; }, { passive: true });
addEventListener('keydown', e => {
  const kk = { ArrowDown: 1, PageDown: 3, ' ': 3, ArrowUp: -1, PageUp: -3 }[e.key]; if (!kk) return;
  e.preventDefault(); inertia = kk * innerHeight * 0.03;
});
document.addEventListener('visibilitychange', () => { if (document.hidden) vids.forEach(v => v.pause()); });

/* ───────── задуть свечи: кнопка с микрофоном (как раньше) — видео доматывает до задувания ───────── */
let mic = null;
function blowNow() {
  if (rush >= 0 || !S) return;
  for (let i = Math.max(0, s); i < L; i++) if (!S.blow[i] && i > s) { rush = i + 1; break; }
  if (mic) { try { mic.stream.getTracks().forEach(t => t.stop()); } catch (e) {} mic = null; }
  blowEl.classList.remove('listen');
}
async function listen() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw 0;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
    mic = { stream, an, buf: new Float32Array(an.fftSize), hot: 0 };
    blowEl.classList.add('listen');
  } catch (e) { blowNow(); }
}
blowEl.onclick = () => { haptic('light'); if (mic) blowNow(); else listen(); };

/* ───────── кадр видео показан ───────── */
function onFrame() {
  if (!M) return;
  const f = shown;
  if (mode === 'intro') {
    for (const [hf, kind] of M.introHap) if (hf > lastHap && hf <= f) haptic(kind);
    lastHap = Math.max(lastHap, f);
    if (f >= SEG.loop[0]) { mode = 'loop'; prep(SEG.loop[0]); }
  } else if (mode === 'loop') {
    if (f >= SEG.loop[1] - 2) swap(SEG.loop[0]);
  } else if (mode === 'enter') {
    const lf = f - SEG.loop[0];
    if (entJ === ENT.length) {                                       // вход из конца круга: дальше в файле сразу въезд 0
      if (f >= SEG.e0[0]) { mode = 'story'; k = 0; s = 0; lastHap = 0; act.playbackRate = 1; }
    } else if (lf >= ENT[entJ]) { k = entJ; mode = 'story'; s = 0; lastHap = 0; swap(SEG['e' + k][0]); }
  } else if (mode === 'story') {
    const i = storyOf(f);
    if (i >= 0) s = i;
    if (k > 0 && i === NE - 1 && !act.paused && act.playbackRate > 0) swap(SEG.main[0], act.playbackRate);
  } else if (mode === 'final') {
    if (f >= SEG.tail[1] - 2) swap(SEG.tail[0]);
  }
}

/* ───────── главный цикл ───────── */
let backT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0); lastT = now;
  if (!M || mode === 'gate' || mode === 'launch') return;
  if (!RVFC && !seeking) { const f = Math.floor(act.currentTime * FPS + 0.01); if (f !== shown) { shown = f; onFrame(); } }
  if (Math.abs(inertia) > 0.2) { push(inertia * dt * 60); inertia *= Math.exp(-dt * 3.2); } else inertia = 0;

  // финал выезжает только в самом конце
  const ft = clamp((tgt - 1) / FIN_LEN);
  F += (ft - F) * (1 - Math.exp(-dt * 5)); if (Math.abs(ft - F) < 0.0005) F = ft;
  finEl.style.transform = `translate3d(0, ${((1 - ease(F)) * 100).toFixed(2)}%, 0)`;
  finEl.style.visibility = F > 0.001 ? 'visible' : 'hidden';
  if (F > 0.3) {
    Final.start();
    if (mode === 'story') { mode = 'final'; if (shown >= SEG.main[1] - 2 && shown < SEG.tail[1]) setPlay(true); else jump(SEG.tin[0], true); }
  } else if (mode === 'final') { mode = 'story'; jump(SEG.main[1] - 1, false); s = L - 1; }
  Final.update(dt);
  if (Final.t >= 1.5 && !typed) {
    typed = true; haptic('success');
    const el = $('#fTxt'), txt = CFG.GREETING; let i = 0;
    (function step() { el.textContent = txt.slice(0, ++i); if (i < txt.length) setTimeout(step, txt[i - 1] === '\n' ? 260 : 26); else setTimeout(showPhoto, 900); })();
  }

  if (mode === 'loop' && tgt > 0) {
    // зритель тронул ленту: подставка докручивается до ближайшей точки въезда
    const lf = shown - SEG.loop[0];
    entJ = ENT.findIndex(j => j >= lf + 8); if (entJ < 0) entJ = ENT.length;
    if (entJ < ENT.length) prep(SEG['e' + entJ][0]);
    mode = 'enter';
  }
  if (mode === 'enter') {
    const goal = entJ === ENT.length ? SEG.loop[1] : SEG.loop[0] + ENT[entJ];
    if (tgt <= 0 && goal - shown > 20) { mode = 'loop'; prep(SEG.loop[0]); setPlay(true, 1); }
    else setPlay(true, lerp(1, 2.4, clamp((goal - shown) / 30)));
  } else if (mode === 'loop' || mode === 'intro') { setPlay(true, 1); if (mode === 'loop') prep(SEG.loop[0]); }
  else if (mode === 'story') {
    const want = lastLE(tgt);
    let allow = Math.min(L - 1, Math.max(want, S.autoEnd[Math.max(0, s)]));
    if (rush >= 0) { if (s >= rush) rush = -1; else allow = Math.max(allow, rush); }
    const toLoop = () => { mode = 'loop'; s = 0; tgt = 0; jump(SEG.loop[0] + (ENT[k] + 1) % (SEG.loop[1] - SEG.loop[0]), true); };
    if (s <= 0 && want < 0 && tgt <= 0 && !seeking && rush < 0) { setPlay(false); toLoop(); }
    else if (want < s - (S.auto[s] ? 4 : 1) && rush < 0) {
      // назад: шагаем перемоткой (видео назад не играет), примерно с той же скоростью, с какой сюжет шёл вперёд
      setPlay(false);
      if (!seeking) {
        backT += dt * FPS * 1.6;
        const step = Math.min(s - Math.max(0, want), Math.max(1, Math.floor(backT))); backT = Math.max(0, backT - step);
        const ni = Math.max(0, s - step);
        if (ni === 0 && want < 0 && tgt <= 0) toLoop();
        else { s = ni; jump(fileOf(s), false); }
        lastHap = s;
      }
    } else {
      backT = 0;
      const ahead = allow - s;
      if (ahead >= 1) setPlay(true, rush >= 0 ? 2.5 : ahead >= 6 ? 1 : Math.max(0.35, ahead / 6));
      else setPlay(false);
      if (k > 0 && s < NE - 1 && ahead > 0) prep(SEG.main[0]);
    }
    // тактильные отклики из сюжета
    if (s > lastHap) { for (let i = lastHap + 1; i <= s; i++) for (const kind of S.hap[i] || []) haptic(kind); lastHap = s; }
    else if (s < lastHap) lastHap = s;
  } else if (mode === 'final') { setPlay(true, 1); prep(SEG.tail[0]); }

  // «пролёт» на склейках сцен
  let z = 1;
  if (mode === 'story') for (const c of CUTS) {
    if (s >= c.fo && s < c.cut) { const u = (s - c.fo) / Math.max(1, c.cut - c.fo); z = 1 + 0.22 * Math.pow(u, 2.2); }
    else if (s >= c.cut && s < c.fe) { const u = (s - c.cut) / Math.max(1, c.fe - c.cut); z = 0.93 + 0.07 * (1 - Math.pow(1 - u, 3)); }
  }
  if (Math.abs(z - zoomNow) > 0.0005) { zoomNow = z; box.style.transform = z === 1 ? '' : `scale(${z.toFixed(4)})`; }
  // надписи
  const p = mode === 'story' || mode === 'final' ? S.p[s] : 0, post = (mode === 'story' || mode === 'final') && S.q[s] > 0;
  const sp = Math.max(0, s - (tick.sPrev ?? s)); tick.sPrev = s;
  Slogan.update(mode === 'story' ? sp / FPS : 0, mode === 'story' && !post && p >= 0.70 && p < 0.81);
  vis(O.slogan, post ? 0 : Math.max(band(p, 0.70, 0.81), Slogan.playing ? Slogan.alpha : 0));
  const hintOn = mode === 'loop' || mode === 'enter' || (mode === 'story' && p < 0.03);
  vis(O.scroll, hintOn ? (1 - range(p, 0.005, 0.03)) * (0.6 + 0.4 * Math.sin(now / 1000 * 3)) : 0, 0);
  skipEl.style.opacity = mode === 'intro' && shown < 210 ? '0.6' : '0';
  skipEl.style.pointerEvents = mode === 'intro' ? 'auto' : 'none';
  blowEl.classList.toggle('on', mode === 'story' && rush < 0 && !!S.blow[s]);
  if (mic && mode === 'story') { mic.an.getFloatTimeDomainData(mic.buf); let e = 0; for (const v of mic.buf) e += v * v; e = Math.sqrt(e / mic.buf.length); mic.hot = e > 0.09 ? mic.hot + 1 : Math.max(0, mic.hot - 1); if (mic.hot > 5) blowNow(); }
  if (DEBUG) dbgEl.textContent = `${mode} f${shown} s${s}/${L} k${k} tgt${tgt.toFixed(4)} pp${curPP().toFixed(4)} r${act.playbackRate.toFixed(2)} ${act.paused ? 'II' : '>'} ${M.src}`;
}
requestAnimationFrame(tick);
skipEl.onclick = () => { const to = M.skipTo || 228; if (mode === 'intro' && shown < to) jump(to, true); };

/* ───────── вход: блокировка → загрузка фильма → ENGINE START ───────── */
const Start = initStart(CFG.NAME, CFG.AGE);
const show = id => document.querySelectorAll('.g-screen').forEach(el => el.classList.toggle('on', el.id === id));
const TARGET = Q.includes('lockdemo') ? Date.now() + 10000 : new Date(CFG.BIRTHDAY).getTime();
const pad = n => String(n).padStart(2, '0');
(function gate() {
  $('#stKicker').textContent = '06.12.2026 · 00:00';
  if (CFG.LOCK && !PREVIEW && Date.now() < TARGET) {
    // закрыто: маскот держит шар с обратным отсчётом; в 00:00 на шаре появляется ENGINE START
    Start.lock(true); show('s-start'); Start.play();
    const tickL = () => {
      const d = TARGET - Date.now();
      if (d <= 0) { clearInterval(iv); haptic('heavy'); Start.lock(false); return; }
      const sec = Math.floor(d / 1000); $('#count').textContent = `${pad(Math.floor(sec / 86400))}:${pad(Math.floor(sec / 3600) % 24)}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`;
    };
    const iv = setInterval(tickL, 250); tickL();
  } else { show('s-start'); Start.play(); }
})();

async function pickSrc() {
  const hi = M.files.hi, lo = M.files.lo;
  if (Q.includes('q=lo')) return lo; if (Q.includes('q=hi')) return hi;
  try { if (navigator.connection && navigator.connection.saveData) return lo; } catch (e) {}
  try {
    if (navigator.mediaCapabilities && navigator.mediaCapabilities.decodingInfo) {
      const r = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: `video/mp4; codecs="${M.files.hiCodec}"`, width: M.w, height: M.h, bitrate: M.files.hiRate, framerate: FPS } });
      return r.supported && r.smooth ? hi : lo;
    }
  } catch (e) {}
  return hi;
}
async function fetchBlob(url, onp) {
  const res = await fetch(url); if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !res.body.getReader) { const b = await res.blob(); onp(1); return b; }
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) onp(Math.min(1, got / total)); }
  return new Blob(parts, { type: 'video/mp4' });
}
const loadEl = $('#load');
(async () => {
  try {
    M = await (await fetch('movie/movie.json', { cache: 'no-cache' })).json();
    FPS = M.fps; S = M.story; L = S.PP.length; NE = M.nE; SEG = M.seg; ENT = M.entries;
    S.auto = Uint8Array.from(S.auto, c => c === '1');
    S.blow = Uint8Array.from(S.blow, c => c === '1');
    // переходы между сценами: перед склейкой камера «влетает» в темноту, новая сцена выплывает навстречу
    const firstAt = (arr, v) => { for (let i = 0; i < L; i++) if (arr[i] >= v - 1e-6) return i; return L - 1; };
    CUTS = [];   // зум на стыках сцен убран вместе со вспышками: переходы теперь сами по себе
    S.autoEnd = new Int32Array(L); for (let i = L - 1; i >= 0; i--) S.autoEnd[i] = S.auto[i] ? (i + 1 < L && S.auto[i + 1] ? S.autoEnd[i + 1] : i + 1) : i;
    const src = await pickSrc(); M.src = src.split('/').pop();
    await Promise.race([Start.loaded, new Promise(r => setTimeout(r, 2500))]);   // сначала картинка стартового экрана, потом фильм
    const blob = await fetchBlob(src, k => { loadEl.textContent = `ЗАГРУЗКА ${Math.round(k * 100)}%`; Start.progress(k); });
    const url = URL.createObjectURL(blob);
    await Promise.all(vids.map(v => new Promise((res, rej) => {
      v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', () => rej(v.error), { once: true }); v.src = url; v.load();
    })));
    act.currentTime = fileT(F0);
    loadEl.textContent = 'ГОТОВО';
    if (CFG.PHOTO) setTimeout(() => { $('#fImg').src = CFG.PHOTO; }, 1500);
    const b = $('#engine'); b.disabled = false; b.classList.add('ready');
  } catch (e) {
    console.error(e); loadEl.textContent = 'ОТКРЫВАЮ 3D-ВЕРСИЮ…'; setTimeout(live, 900);
  }
})();
$('#engine').onclick = () => {
  if (mode !== 'gate' || !M || Start.locked) return;
  haptic('heavy');
  // iOS разрешает запуск видео только из нажатия — «будим» оба элемента
  vids.forEach(v => { const pr = v.play(); if (pr) pr.then(() => v.pause()).catch(() => {}); });
  mode = 'launch';
  // глаза переводят взгляд на часы, надписи улетают — и фильм идёт с того же кадра (стартовый кадр = кадр 0)
  Start.launch(() => {
    if (Math.abs(act.currentTime - fileT(F0)) > 0.02) act.currentTime = fileT(F0);
    act.play().catch(() => {});
    mode = 'intro'; lastHap = F0; shown = F0; armFrames();
    const g = $('#gate'); g.style.transition = 'opacity .45s ease'; g.classList.add('gone'); document.body.classList.remove('locked');
    setTimeout(() => g.remove(), 700);
  });
};
if (DEBUG) window.__start = Start;
if (DEBUG) window.__pl = { goto(i) { mode = 'story'; k = 0; s = i; lastHap = i; tgt = S.PP[i]; jump(fileOf(i), false); }, get mode() { return mode; }, get s() { return s; }, get shown() { return shown; }, get tgt() { return tgt; }, set tgt(v) { tgt = v; }, push, vids, get act() { return act; } };
