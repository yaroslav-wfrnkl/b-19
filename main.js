import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { makeMascot } from './mascot.js';
import { drawEyes, eyesLook } from './eyes2d.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { createPost } from './scenes.js';
import { Burst, makeSlogan, makeFinal } from './fx.js';

// HDR-предохранитель. Зеркальный лак/стекло под точечным светом давали блик ярче предела 16-битного буфера (Inf),
// а блум растаскивал такой пиксель белыми квадратами — те самые «кубики». Ограничиваем яркость до записи в буфер.
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'gl_FragColor = vec4( min( outgoingLight, vec3( 300.0 ) ), diffuseColor.a );');
// лишний свет на кузове: точечные лампы давали в зеркальном лаке белые пятна и «квадраты» на плоской крыше.
// В лаке оставляем только отражения окружения (полосы, лампы тоннеля), прямые блики от ламп даёт лишь мягкий нижний слой краски
for (const k in THREE.ShaderChunk) if (typeof THREE.ShaderChunk[k] === 'string' && THREE.ShaderChunk[k].includes('clearcoatSpecularDirect += ccIrradiance'))
  THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace('clearcoatSpecularDirect += ccIrradiance', 'clearcoatSpecularDirect += 0.0 * ccIrradiance');

/* Сюжет: часы → блик на стекле → Порше на подставке, подсветка сзади → старт → тоннель →
   камера у фары сбоку → через лобовое к водителю → телефон, кошелёк, слоган → камера ныряет в экран →
   свечи графика (биржа) → монета из колокола → слот-машина → купюра → торт → поздравление.
   Звука нет совсем. */

/* ───────── утилиты ───────── */
function toStd(m) {
  if (!m || !m.isMeshPhysicalMaterial || m.clearcoat > 0) return m;
  const n = new THREE.MeshStandardMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(n, m); n.name = m.name; return n;
}
const CFG = window.CFG;
const $ = s => document.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const range = (p, a, b) => clamp((p - a) / (b - a));
const band = (p, a, b, f = 0.025) => Math.min(range(p, a, a + f), 1 - range(p, b - f, b));
const Q = (location.search + location.hash).toLowerCase();
const PREVIEW = Q.includes('preview'), DEBUG = Q.includes('debug');
const IS_MOBILE = matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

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
  if (RENDER) { (window.__hap = window.__hap || []).push(k || 'medium'); return; }
  try {
    if (TG && TG.HapticFeedback) { k === 'success' ? TG.HapticFeedback.notificationOccurred('success') : TG.HapticFeedback.impactOccurred(k || 'medium'); }
    else if (navigator.vibrate) navigator.vibrate(k === 'heavy' ? 50 : k === 'success' ? [30, 60, 30] : 15);
  } catch (e) {}
}

/* ───────── рендер ───────── */
const canvas = $('#gl');
// сглаживание — своё: MSAA в HDR-буфере постобработки (у холста оно при постобработке бесполезно)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const HQ = Q.includes('hq'), TIER_Q = Q.match(/tier=(\d)/);
// ?render — режим «запекания»: сцена считается по фиксированным шагам времени, кадры снимает скрипт и собирает в видео
const RENDER = Q.includes('render');
const SIM = { t: 0, dt: 1 / 30, freeze: false, spinRate: 0.32, flashT0: -1 };
const now = () => RENDER ? SIM.t : clock.elapsedTime;
// при запекании случайность повторяемая: куски, отрендеренные разными процессами, стыкуются кадр в кадр
const rand = RENDER ? (() => { let a = 1906; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })() : Math.random;
const LOWQ = IS_MOBILE && (navigator.hardwareConcurrency || 4) <= 4;
// сколько сэмплов MSAA видеокарта реально умеет для RGBA16F (бывает и ноль — тогда без MSAA, но не чёрный экран)
let MSAA_MAX = 0;
try { const gl = renderer.getContext(), s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES); if (s && s.length) MSAA_MAX = Math.min(4, Math.max(...s), renderer.capabilities.maxSamples); } catch (e) {}
// уровни качества от лучшего: плотность пикселей, MSAA, разрешение блума, разрешение отражения в полу.
// стартуем с лучшего, на заставке меряем реальный fps и спускаемся, пока не станет плавно
const TIERS = [
  // сначала жертвуем эффектами (отражение в полу — это вся сцена второй раз, потом MSAA), чёткость — в последнюю очередь
  { dpr: 2.0, aa: 4, bloom: 1.0, mir: 0.5, scr: 2 },
  { dpr: 1.75, aa: 4, bloom: 1.0, mir: 0.45, scr: 2 },
  { dpr: 1.5, aa: 4, bloom: 0.8, mir: 0.4, scr: 2 },
  { dpr: 1.5, aa: 0, bloom: 0.65, mir: 0, scr: 1.5 },
  { dpr: 1.25, aa: 0, bloom: 0.6, mir: 0, scr: 1.5 },
  { dpr: 1.1, aa: 0, bloom: 0.5, mir: 0, scr: 1 },
  { dpr: 1.0, aa: 0, bloom: 0, mir: 0, scr: 1 },
  { dpr: 0.85, aa: 0, bloom: 0, mir: 0, scr: 1 },
];
// флагманские видеокарты (Adreno 730+/Snapdragon 8 Gen 1+, Mali-G710+, Apple, дискретные) ниже уровня 1 не опускаем никогда
const GPU = (() => { try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { return ''; } })();
const STRONG = /Adreno[^0-9]*(7[3-9]\d|8\d\d)|Mali-G(7[7-9]|[7-9]\d\d)|Immortalis|Apple|Xclipse 9|NVIDIA|GeForce|Radeon/i.test(GPU);
const FLOOR = STRONG ? 1 : 7;   // ниже какого уровня автонастройка не опустит
let tier = RENDER ? 0 : TIER_Q ? Math.min(7, +TIER_Q[1]) : HQ ? 1 : LOWQ && !STRONG ? 4 : 0;
let DPR = Math.min(devicePixelRatio || 1, TIERS[tier].dpr);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.03);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 300);
camera.layers.enable(1);
scene.add(camera);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: Math.min(TIERS[tier].aa, MSAA_MAX) }));
composer.setPixelRatio(DPR); composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.45, 1.0);
bloom.highPassUniforms.smoothWidth.value = 0.2;   // мягкий порог: мелкие блики не «моргают» на границе свечения
// в блум идёт не больше 50: сверхъяркая точка иначе заливает весь квадрат ядра размытия
bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = min( texel.rgb, vec3( 50.0 ) );');
bloom.materialHighPassFilter.needsUpdate = true;
smoothBloom(bloom);
composer.addPass(bloom);
const outPass = new OutputPass(); ditherOut(outPass); composer.addPass(outPass);
// блум без «кубиков»: маленькие мипы растягиваем бикубически, а не билинейно (билинейно они и дают квадраты вокруг света)
function smoothBloom(b) {
  const m = b.compositeMaterial;
  m.fragmentShader = m.fragmentShader.replace('float lerpBloomFactor', `
    vec4 cubicW(float v) { vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v; vec4 s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) * (1.0 / 6.0); }
    vec4 bicubic(sampler2D t, vec2 uv) {
      vec2 ts = vec2(textureSize(t, 0)), inv = 1.0 / ts; uv = uv * ts - 0.5; vec2 f = fract(uv); uv -= f;
      vec4 xc = cubicW(f.x), yc = cubicW(f.y), c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
      vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), o = (c + vec4(xc.yw, yc.yw) / s) * inv.xxyy;
      vec4 s0 = texture2D(t, o.xz), s1 = texture2D(t, o.yz), s2 = texture2D(t, o.xw), s3 = texture2D(t, o.yw);
      float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
      return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
    }
    float lerpBloomFactor`);
  for (let i = 2; i <= 5; i++) m.fragmentShader = m.fragmentShader.replace(`texture2D(blurTexture${i}, vUv)`, `bicubic(blurTexture${i}, vUv)`);
  m.needsUpdate = true;
}
// дизеринг на выходе: убирает «ступеньки» на тёмных градиентах (свечение, тоннель) на 8-битном экране
function ditherOut(pass) {
  const m = pass.material;
  m.fragmentShader = m.fragmentShader.replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ); gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 300.0 ) );').replace(/}\s*$/, `
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }`);
  m.needsUpdate = true;
}
function fitBloom() { const k = TIERS[tier].bloom; if (k > 0) bloom.setSize(Math.round(innerWidth * DPR * k), Math.round(innerHeight * DPR * k)); }
fitBloom();

/* окружение для отражений: мягкие белые полосы */
function makeEnv() {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x030304);
  const strip = (w, h, d, x, y, z, k) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(k) }));
    m.position.set(x, y, z); env.add(m);
  };
  for (let i = -2; i <= 2; i++) strip(16, 0.12, 0.45, 0, 6, i * 1.7, 4.5);   // было 7: жёсткие яркие полосы в лаке рассыпались белыми квадратами
  strip(0.2, 2.6, 12, -9, 2.4, 0, 2.2); strip(0.2, 2.6, 12, 9, 2.4, 0, 2.2);
  strip(12, 2.2, 0.2, 0, 2.2, -9, 1.2); strip(12, 2.2, 0.2, 0, 2.2, 9, 1.2);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x080808 }));
  fl.rotation.x = -Math.PI / 2; env.add(fl);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(env, 0.035).texture; pm.dispose(); return t;   // чуть размытые края полос
}
const ENV = makeEnv(); scene.environment = ENV;
// окружение тоннеля: кольцо ламп вокруг поперечной оси; вращаем его — и блики бегут по кузову спереди назад
function makeTunnelEnv() {
  const env = new THREE.Scene(); env.background = new THREE.Color(0x020203);
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, up = Math.sin(a);
    const k = up > 0.35 ? 3.0 : up > -0.2 ? 0.5 : 0.1;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 7), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.94, 0.85).multiplyScalar(k) }));
    m.position.set(Math.cos(a) * 6, up * 6, 0); m.rotation.z = a; env.add(m);
  }
  for (const z of [-6, 6]) { const w = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.2).multiplyScalar(1.6) })); w.position.set(0, 0.4, z); env.add(w); }
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(env, 0.035).texture; pm.dispose(); return t;
}
const ENV_T = makeTunnelEnv();
let envT = false, envRot = 0;
const carMats = [];

/* свет: всего три источника на весь сайт (их переставляем по сценам) */
const hemi = new THREE.HemisphereLight(0x8090a0, 0x050505, 0.18); scene.add(hemi);
const key = new THREE.SpotLight(0xffffff, 0, 40, 0.55, 0.7, 1.6); key.position.set(4, 6, 4); key.target.position.set(0, 0.4, 0); scene.add(key, key.target);
const rimA = new THREE.PointLight(0xffffff, 0, 16, 2); rimA.position.set(-4.2, 1.7, -3.2); scene.add(rimA);
const rimB = new THREE.PointLight(0xffffff, 0, 12, 2); rimB.position.set(0, 4.5, 0); scene.add(rimB);

/* пол: тёмный глянец + зеркальное отражение */
function radialTex(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const id = g.getImageData(0, 0, size, size), d = id.data;   // шум ±1.5 уровня — свечение без колец-«ступенек»
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const n = (Math.random() + Math.random() - 1) * 1.5; d[i] += n; d[i + 1] += n; d[i + 2] += n; d[i + 3] += n; }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// пол матовый: никаких бликов от света за машиной (раньше под машиной горело светлое пятно)
const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 64), new THREE.MeshLambertMaterial({ color: 0x050506, transparent: true, opacity: 0.86 }));
floor.rotation.x = -Math.PI / 2; scene.add(floor); floor.layers.set(1);
let mirror = null, mirrorOK = !LOWQ && TIERS[tier].mir > 0;
// отражение в полу размываем парой выборок — иначе яркие лампы в нём рассыпаются на пиксели
const SoftMirrorShader = { ...Reflector.ReflectorShader, name: 'SoftMirror', fragmentShader: Reflector.ReflectorShader.fragmentShader.replace('vec4 base = texture2DProj( tDiffuse, vUv );', `
  vec2 ruv = vUv.xy / vUv.w, px = 1.3 / vec2(textureSize(tDiffuse, 0));
  vec4 base = texture2D(tDiffuse, ruv) * 0.36 + (texture2D(tDiffuse, ruv + px * vec2(1.0, 0.35)) + texture2D(tDiffuse, ruv - px * vec2(1.0, 0.35))
    + texture2D(tDiffuse, ruv + px * vec2(-0.35, 1.0)) + texture2D(tDiffuse, ruv - px * vec2(-0.35, 1.0))) * 0.16;`) };
if (mirrorOK) {
  const t = TIERS[tier];
  mirror = new Reflector(new THREE.CircleGeometry(60, 64), { textureWidth: Math.round(innerWidth * DPR * t.mir), textureHeight: Math.round(innerHeight * DPR * t.mir), color: 0x8c8c8c, clipBias: 0.003, multisample: Math.min(t.aa, MSAA_MAX), shader: SoftMirrorShader });
  mirror.camera.layers.set(0); mirror.camera.layers.enable(2);
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.003; scene.add(mirror);
} else { floor.material.transparent = false; floor.material.opacity = 1; }
let FONT = null;
new FontLoader().load('lib/fonts/helvetiker_19.json', font => { FONT = font; });

/* ───────── мир: подставка, свет сзади, тоннель ───────── */
const glowTex = radialTex([[0, 'rgba(255,255,255,1)'], [.18, 'rgba(255,250,240,.75)'], [.45, 'rgba(255,240,220,.18)'], [1, 'rgba(0,0,0,0)']]);
const stand = new THREE.Group(); scene.add(stand);          // подставка и подсветка остаются на месте, когда машина уезжает
const turn = new THREE.Group(); stand.add(turn);            // вращающийся диск
{
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  const gr = g.createRadialGradient(512, 512, 0, 512, 512, 512); gr.addColorStop(0, '#0d0d0f'); gr.addColorStop(.92, '#09090a'); gr.addColorStop(1, '#141416');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 2;
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.beginPath(); g.moveTo(512 + Math.cos(a) * 120, 512 + Math.sin(a) * 120); g.lineTo(512 + Math.cos(a) * 500, 512 + Math.sin(a) * 500); g.stroke(); }
  for (const r of [120, 330, 500]) { g.beginPath(); g.arc(512, 512, r, 0, 7); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.05, 96), new THREE.MeshLambertMaterial({ map: t, transparent: true, opacity: 0.9 }));   // матовый — без светлого пятна под машиной
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.004; turn.add(disc);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.05, 3.1, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.05, 1.0), transparent: true, opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.006; stand.add(ring);
}
const BACK = V(-7.6, 1.4, -5.3);                             // свет за машиной (видно с камеры героя ровно за ней)
const backGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1.0, 0.94, 0.86), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
backGlow.position.copy(BACK); backGlow.scale.setScalar(6.5); stand.add(backGlow); backGlow.layers.set(1);   // слой 1: в зеркале пола не отражается
const backCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1.6, 1.5, 1.35), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
backCore.position.set(BACK.x, 0.82, BACK.z); backCore.scale.setScalar(1.6); stand.add(backCore); backCore.layers.set(1);   // яркое ядро — за кузовом: сквозь стёкла оно светилось белыми «квадратами»

// тоннель: стены и потолок стоят, «едут» только лампы, разметка и рёбра
const TUN = { half: 7.4, h: 6.0, span: 128 };
const tunMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.92, metalness: 0, envMap: ENV, envMapIntensity: 0.04 });
const tunnel = new THREE.Group(); scene.add(tunnel);
for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(TUN.span * 2, TUN.h), tunMat); w.position.set(0, TUN.h / 2, s * TUN.half); w.rotation.y = s > 0 ? Math.PI : 0; tunnel.add(w); }
{ const c = new THREE.Mesh(new THREE.PlaneGeometry(TUN.span * 2, TUN.half * 2), tunMat); c.rotation.x = Math.PI / 2; c.position.y = TUN.h; tunnel.add(c); }
const LAMP_STEP = 8, NL = Math.round(TUN.span / LAMP_STEP);
const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.05, 0.16), new THREE.MeshBasicMaterial({ color: 0xffffff }), NL * 2);
const WL_STEP = 4, NW = Math.round(TUN.span / WL_STEP);
const wallLamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.07, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff }), NW * 2);
const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, TUN.h, 0.12), tunMat, NW * 2);
const DASH_STEP = 9, ND = Math.round(TUN.span / DASH_STEP);
const dashes = new THREE.InstancedMesh(new THREE.PlaneGeometry(3, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff }), ND * 2);
[lamps, wallLamps, ribs, dashes].forEach(m => { m.frustumCulled = false; tunnel.add(m); });
const _d = new THREE.Object3D(), _c = new THREE.Color();
const wrapX = (x, span) => ((x % span) + span * 1.5) % span - span / 2;
let lampsOn = 0;
function updateTunnel(travel, p) {
  const wave = (p - 0.104) * 1100;                     // волна включения ламп от машины в обе стороны
  let on = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < NL; i++) {
    const x = wrapX(i * LAMP_STEP - travel, TUN.span), k = clamp((wave - Math.abs(x)) / 6);
    _d.position.set(x, TUN.h - 0.04, r ? 2.9 : -2.9); _d.rotation.set(0, 0, 0); _d.scale.set(1, 1, 1); _d.updateMatrix(); lamps.setMatrixAt(r * NL + i, _d.matrix);
    lamps.setColorAt(r * NL + i, _c.setRGB(1.9 * k, 1.75 * k, 1.5 * k)); on = Math.max(on, k);
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < NW; i++) {
    const x = wrapX(i * WL_STEP + 2 - travel, TUN.span), k = clamp((wave - Math.abs(x)) / 6);
    const z = (r ? 1 : -1) * (TUN.half - 0.03);
    _d.position.set(x, 0.95, z); _d.updateMatrix(); wallLamps.setMatrixAt(r * NW + i, _d.matrix);
    wallLamps.setColorAt(r * NW + i, _c.setRGB(2.0 * k, 1.05 * k, 0.35 * k));
    _d.position.set(wrapX(i * WL_STEP - travel, TUN.span), TUN.h / 2, (r ? 1 : -1) * (TUN.half - 0.06)); _d.updateMatrix(); ribs.setMatrixAt(r * NW + i, _d.matrix);
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < ND; i++) {
    const x = wrapX(i * DASH_STEP - travel, TUN.span), k = clamp((wave - Math.abs(x)) / 6);
    _d.position.set(x, 0.008, r ? 2.0 : -2.0); _d.rotation.set(-Math.PI / 2, 0, 0); _d.updateMatrix(); dashes.setMatrixAt(r * ND + i, _d.matrix);
    dashes.setColorAt(r * ND + i, _c.setRGB(0.5 * k, 0.5 * k, 0.48 * k)); _d.rotation.set(0, 0, 0);
  }
  [lamps, wallLamps, ribs, dashes].forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  lampsOn = on;
  // ближайшие лампы над машиной — их свет бежит по кузову
  let best = 1e9, best2 = 1e9;
  for (let i = 0; i < NL; i++) { const x = wrapX(i * LAMP_STEP - travel, TUN.span); if (x > -1.5 && x < best) best = x; if (x <= -1.5 && x > -LAMP_STEP - 1.5 && (best2 > 1e8 || x > best2)) best2 = x; }
  return [best, best2 > 1e8 ? best - LAMP_STEP : best2];
}

/* ───────── машина ───────── */
const carRoot = new THREE.Group(); scene.add(carRoot);
const carSpin = new THREE.Group(); carRoot.add(carSpin);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(0,0,0,.92)'], [.55, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.008; shadow.scale.set(5.6, 2.9, 1); carSpin.add(shadow);
let carLoaded = false;
const wheels = [];                                          // оси колёс (крутим, пока едем)
const tailMats = [];

// задние фонари: свечения (свет передних фар убран)
const head = { glow: [], beams: [], tail: [], k: 0, flash: 0 };
(function addLights() {
  const tex = radialTex([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(220,235,255,.7)'], [1, 'rgba(0,0,0,0)']]);
  for (const z of [-1, 1]) {
    // свет фар убран (свечение и пятна на полу): без него машина загадочнее
    const t = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xff2030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    t.position.set(-2.16, 0.9, z * 0.62); t.scale.setScalar(0.22); carSpin.add(t); head.tail.push(t); t.layers.set(1);
  }
})();
const _hf = V(), _hc = V();
function setLights(k, tk) {
  head.k = k;
  _hf.set(1, 0, 0).transformDirection(carSpin.matrixWorld); _hc.copy(camera.position).sub(carRoot.position).normalize();
  const face = clamp(_hf.dot(_hc) * 2.2 + 0.35), back = clamp(-_hf.dot(_hc) * 2.2 + 0.35);
  // блик фары — только когда камера примерно на её высоте; световое пятно на полу — пока камера не над капотом
  const cy = camera.position.y - carRoot.position.y, elev = clamp(1 - (cy - 0.75) / 0.5), overHood = clamp(1 - (cy - 1.12) / 0.2);
  head.glow.forEach(s => s.material.opacity = k * face * elev); head.beams.forEach(s => s.material.opacity = 0.34 * k * overHood);
  head.tail.forEach(s => s.material.opacity = tk * back * 0.9);
  tailMats.forEach(m => m.emissiveIntensity = 2.4 * tk);
}

function placeholderCar() {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0c, metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(4.5, 0.7, 1.9, 4, 0.25), paint); body.position.y = 0.6; g.add(body);
  const cab = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.55, 1.6, 4, 0.25), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .05, opacity: .6, transparent: true })); cab.position.set(-0.3, 1.15, 0); g.add(cab);
  return g;
}
function normalize(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(V(0, 0, 0));
  if (size.z > size.x) obj.rotation.y = Math.PI / 2;
  obj.rotation.y += CFG.CAR.yaw || 0;
  obj.updateMatrixWorld(true); box.setFromObject(obj); box.getSize(size);
  obj.scale.multiplyScalar(4.53 / size.x);
  obj.updateMatrixWorld(true); box.setFromObject(obj);
  const c = box.getCenter(V(0, 0, 0));
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
  obj.updateMatrixWorld(true);
}
function prepMat(m) {
  if (!m) return m;
  m = toStd(m);
  if (m.isMeshStandardMaterial) { m.envMap = ENV; m.envMapIntensity = 1.0; carMats.push(m); }
  if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.28; m.roughness = 0.03; m.metalness = 0; m.depthWrite = false; }
  if (/RED_GLASS/i.test(m.name)) { m.emissive = new THREE.Color(0xff1020); m.emissiveIntensity = 0; tailMats.push(m); }
  // идеально зеркальные мелкие детали (хром в фарах, шильдик) на телефоне «искрят» пикселями — чуть смягчаем
  if (/LightA|BadgeA/i.test(m.name)) m.roughness = Math.max(m.roughness, 0.08);
  // лак с нулевой шероховатостью давал от точечного света сверхъяркое пятно: на плоских гранях крыши оно выглядело белым квадратом
  if (m.isMeshPhysicalMaterial && m.clearcoat > 0) m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.1);
  if (/Carbon/i.test(m.name) && m.normalScale) m.normalScale.setScalar(0.5);
  return m;
}
function setupCar(obj) {
  normalize(obj);
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = true; o.userData.car = true;
    o.material = Array.isArray(o.material) ? o.material.map(prepMat) : prepMat(o.material);
  });
  carSpin.add(obj); carSpin.updateMatrixWorld(true);
  // колёса: отдельные узлы wheel_* — сажаем каждое на свою ось
  const ws = []; obj.traverse(o => { if (/^wheel_/i.test(o.name)) ws.push(o); });
  ws.forEach(w => {
    const b = new THREE.Box3().setFromObject(w), c = b.getCenter(V(0, 0, 0));
    const pivot = new THREE.Group(); pivot.position.copy(carSpin.worldToLocal(c)); carSpin.add(pivot); pivot.updateMatrixWorld(true);
    pivot.attach(w); wheels.push(pivot);
  });
}
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const LAYER_CAR = 1, LAYER_REFL = 2;
function loadReflCar() {
  return new Promise(res => {
    loader.load(CFG.CAR.lo, g => {
      const obj = g.scene; normalize(obj);
      obj.traverse(o => { if (!o.isMesh) return; o.layers.set(LAYER_REFL); o.material = Array.isArray(o.material) ? o.material.map(prepMat) : prepMat(o.material); });
      carSpin.add(obj);
      carSpin.traverse(o => { if (o.isMesh && o.layers.mask === 1 && o.userData.car) o.layers.set(LAYER_CAR); });
      res(true);
    }, undefined, () => res(false));
  });
}
function loadCar(onProgress) {
  return new Promise(res => {
    loader.load(CFG.CAR.url, g => { setupCar(g.scene); carLoaded = true; res(true); },
      e => { if (e.total) onProgress(e.loaded / e.total); },
      err => { console.warn('машина не загрузилась, ставлю заглушку', err); setupCar(placeholderCar()); res(false); });
  });
}

/* ───────── материалы для рук и телефона ───────── */
const M = {
  chrome: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.24, envMap: ENV, envMapIntensity: 0.42 }),
  joint: new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 1, roughness: 0.45, envMap: ENV, envMapIntensity: 0.3 }),
  led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2030).multiplyScalar(4) }),
};

/* механическая хромированная рука: пальцы вдоль +Y, тыльная сторона +Z, ладонь −Z */
function robotHand(right) {
  const s = right ? 1 : -1;
  const root = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.037, 0.32, 24), M.chrome); arm.position.y = -0.18; root.add(arm);
  for (const k of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.25, 8), M.joint); p.position.set(0.028 * k, -0.17, 0.024); root.add(p); }
  for (const y of [-0.05, -0.30]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.0055, 8, 28), M.joint); r.rotation.x = Math.PI / 2; r.position.y = y; root.add(r); }
  root.add(new THREE.Mesh(new THREE.SphereGeometry(0.029, 24, 16), M.joint));
  const wrist = new THREE.Group(); root.add(wrist);
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.084, 0.092, 0.027, 3, 0.009), M.chrome); palm.position.y = 0.056; wrist.add(palm);
  const plate = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.05, 0.006, 2, 0.002), M.joint); plate.position.set(0, 0.06, 0.0155); wrist.add(plate);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 10, 8), M.led); led.position.set(0.022 * s, 0.03, 0.0175); wrist.add(led);
  const jointGeo = new THREE.SphereGeometry(0.0098, 16, 12);
  const fingers = [];
  const spec = [[-0.0305, 0.93], [-0.0102, 1.0], [0.0102, 0.95], [0.0305, 0.78]];
  for (const [x, k] of spec) {
    const base = new THREE.Group(); base.position.set(x * s, 0.103, 0); wrist.add(base);
    const lens = [0.045, 0.029, 0.022].map(l => l * k); const segs = []; let parent = base;
    for (let i = 0; i < 3; i++) {
      const j = new THREE.Group(); if (i) j.position.y = lens[i - 1]; parent.add(j);
      const jm = new THREE.Mesh(jointGeo, M.joint); jm.scale.setScalar(i ? 0.92 : 1.08); j.add(jm);
      const r = 0.0083 - i * 0.0006;
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, lens[i] - r * 2), 6, 14), M.chrome); b.position.y = lens[i] / 2; j.add(b);
      segs.push(j); parent = j;
    }
    fingers.push(segs);
  }
  const tBase = new THREE.Group(); tBase.position.set(-0.04 * s, 0.03, -0.006); wrist.add(tBase);
  const tRoot = new THREE.Group(); tBase.add(tRoot);
  const tl = [0.035, 0.028, 0.022]; const thumb = []; let tp = tRoot;
  for (let i = 0; i < 3; i++) {
    const j = new THREE.Group(); if (i) j.position.y = tl[i - 1]; tp.add(j);
    j.add(new THREE.Mesh(jointGeo, M.joint));
    const r = 0.0092 - i * 0.0006;
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, tl[i] - r * 2), 6, 14), M.chrome); b.position.y = tl[i] / 2; j.add(b);
    thumb.push(j); tp = j;
  }
  function pose(o) {
    fingers.forEach((segs, fi) => { const c = (o.f && o.f[fi]) || o.c || [0, 0, 0]; segs.forEach((j, i) => j.rotation.x = -c[i]); });
    tRoot.rotation.set(o.tx || 0, (o.ty || 0) * s, (o.tz != null ? o.tz : 0.75) * s);
    thumb.forEach((j, i) => j.rotation.x = -((o.t && o.t[i]) || 0));
    wrist.rotation.set(o.wx || 0, (o.wy || 0) * s, (o.wz || 0) * s);
  }
  pose({});
  return { root, wrist, pose, fingers };
}

/* ───────── телефон: кошелёк → график ───────── */
function roundedPlane(w, h, r) {
  const sh = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r);
  sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h); sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(sh, 8); const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x) / w, (p.getY(i) - y) / h);
  return g;
}
const CHART_BG = '#020805';
// свечи графика — те же, что потом вырастут на бирже
const CANDLES = (() => { let s = 1906; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const out = []; let prev = 1; for (let i = 0; i < 16; i++) { const base = 1 + i * 0.05 + Math.sin(i * 1.7) * 0.05; const cl = base * (1 + (rnd() - 0.5) * 0.08); out.push({ o: prev, c: cl, h: Math.max(prev, cl) * (1 + rnd() * 0.03), l: Math.min(prev, cl) * (1 - rnd() * 0.03) }); prev = cl; } return out; })();
const Wallet = (() => {
  const W = 540, H = 1170; let K = 1; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  // экран рисуем в K раз плотнее (рисование — в тех же координатах 540×1170): на сильных телефонах K = 2, иначе он мылится при подлёте
  function setScale(k) { if (k === K) return; K = k; c.width = Math.round(W * K); c.height = Math.round(H * K); g.setTransform(K, 0, 0, K, 0, 0); tex.dispose(); last = ''; }
  const F = '"Helvetica Neue",Helvetica,Arial,sans-serif';
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const money = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const TOK = [
    { s: 'BTC', n: 'Bitcoin', a: '1.19 BTC', v: 119000, c: '#f7931a', i: '₿' },
    { s: 'ETH', n: 'Ethereum', a: '19.00 ETH', v: 61006.12, c: '#7b8cff', i: 'Ξ' },
    { s: 'USDT', n: 'Tether', a: '39 000 USDT', v: 39000, c: '#26a17b', i: '₮' },
  ];
  let last = '', lastDraw = 0;
  function status() {
    g.fillStyle = '#fff'; g.font = `600 26px ${F}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('00:00', 44, 42);
    rr(W - 92, 30, 44, 22, 6); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.stroke(); rr(W - 89, 33, 34, 16, 4); g.fillStyle = '#fff'; g.fill(); g.fillRect(W - 46, 37, 3, 8);
    for (let i = 0; i < 4; i++) g.fillRect(W - 150 + i * 9, 50 - (i + 1) * 5, 6, (i + 1) * 5);
    rr(W / 2 - 62, 18, 124, 36, 18); g.fillStyle = '#000'; g.fill();
  }
  function lock() {
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#2a0008'); gr.addColorStop(.5, '#0a0a12'); gr.addColorStop(1, '#001a22');
    g.fillStyle = gr; g.fillRect(0, 0, W, H); status();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.textAlign = 'center';
    g.font = `500 30px ${F}`; g.fillText('воскресенье, 6 декабря', W / 2, 190);
    g.font = `200 190px ${F}`; g.fillText('00:00', W / 2, 330);
    g.font = `400 26px ${F}`; g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText('Смахните вверх, чтобы открыть', W / 2, H - 90);
    rr(W / 2 - 70, H - 40, 140, 8, 4); g.fillStyle = '#fff'; g.fill(); g.textAlign = 'left';
  }
  function wallet(cnt, notif) {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0b0e16'); gr.addColorStop(1, '#05060a');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * .8, 160, 0, W * .8, 160, 420); glow.addColorStop(0, 'rgba(46,229,157,.16)'); glow.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    status();
    g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `800 30px ${F}`; g.fillText(CFG.WALLET, 44, 118);
    g.beginPath(); g.arc(W - 70, 118, 26, 0, 7); g.fillStyle = '#1c2233'; g.fill(); g.fillStyle = '#e9c46a'; g.font = `800 22px ${F}`; g.textAlign = 'center'; g.fillText(String(CFG.AGE), W - 70, 119); g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `500 26px ${F}`; g.fillText('Общий баланс', 44, 210);
    const val = CFG.BALANCE * easeOut(cnt);
    let txt = money(val);
    if (cnt > 0 && cnt < 1) { const d = [...txt]; for (let i = d.length - 1, n = 0; i >= 0 && n < 3; i--) if (/\d/.test(d[i])) { d[i] = String((rand() * 10) | 0); n++; } txt = d.join(''); }
    g.fillStyle = '#fff'; g.font = `800 ${txt.length > 11 ? 66 : 74}px ${F}`; g.fillText(txt, 40, 285);
    g.fillStyle = '#2ee59d'; g.font = `600 26px ${F}`; g.fillText(cnt > 0 ? `▲ ${money(val)} · +∞% за 24 ч` : '—', 44, 352);
    const btn = ['Отправить', 'Получить', 'Купить', 'Обмен'], ic = ['↑', '↓', '+', '⇄'];
    btn.forEach((b, i) => {
      const x = 44 + i * 120 + 34;
      g.beginPath(); g.arc(x, 450, 40, 0, 7); g.fillStyle = i === 2 ? '#2ee59d' : '#1a2030'; g.fill();
      g.fillStyle = i === 2 ? '#04110b' : '#fff'; g.font = `700 34px ${F}`; g.textAlign = 'center'; g.fillText(ic[i], x, 451);
      g.fillStyle = 'rgba(255,255,255,.65)'; g.font = `500 20px ${F}`; g.fillText(b, x, 516); g.textAlign = 'left';
    });
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = `700 28px ${F}`; g.fillText('Активы', 44, 600);
    TOK.forEach((k, i) => {
      const y = 640 + i * 132;
      rr(30, y, W - 60, 116, 24); g.fillStyle = '#121826'; g.fill();
      g.beginPath(); g.arc(92, y + 58, 32, 0, 7); g.fillStyle = k.c; g.fill();
      g.fillStyle = '#fff'; g.font = `800 32px ${F}`; g.textAlign = 'center'; g.fillText(k.i, 92, y + 60); g.textAlign = 'left';
      g.font = `700 27px ${F}`; g.fillText(k.n, 144, y + 42); g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `500 22px ${F}`; g.fillText(k.a, 144, y + 78);
      g.strokeStyle = '#2ee59d'; g.lineWidth = 3; g.beginPath();
      for (let j = 0; j <= 20; j++) { const xx = 300 + j * 4.2, yy = y + 75 - j * 1.6 - Math.sin(j * 1.3 + i) * 7; j ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke();
      g.fillStyle = '#fff'; g.font = `700 25px ${F}`; g.textAlign = 'right'; g.fillText(money(k.v * easeOut(cnt)), W - 52, y + 46);
      g.fillStyle = '#2ee59d'; g.font = `600 21px ${F}`; g.fillText(cnt > 0 ? '+∞%' : '0%', W - 52, y + 80); g.textAlign = 'left';
    });
    rr(30, H - 120, W - 60, 92, 30); g.fillStyle = '#121826'; g.fill();
    ['⌂', '◷', '⇄', '⚙'].forEach((s, i) => { g.fillStyle = i ? 'rgba(255,255,255,.45)' : '#fff'; g.font = `500 34px ${F}`; g.textAlign = 'center'; g.fillText(s, 100 + i * 113, H - 73); }); g.textAlign = 'left';
    if (notif > 0) {
      const y = lerp(-170, 70, easeOut(notif));
      g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 30;
      rr(20, y, W - 40, 150, 34); g.fillStyle = 'rgba(38,42,54,.97)'; g.fill(); g.restore();
      rr(42, y + 26, 60, 60, 14); g.fillStyle = '#0b0e16'; g.fill(); g.fillStyle = '#e9c46a'; g.font = `800 24px ${F}`; g.textAlign = 'center'; g.fillText(String(CFG.AGE), 72, y + 57); g.textAlign = 'left';
      g.fillStyle = 'rgba(255,255,255,.6)'; g.font = `600 20px ${F}`; g.fillText(CFG.WALLET + ' · сейчас', 120, y + 40);
      g.fillStyle = '#fff'; g.font = `700 25px ${F}`; g.fillText(CFG.NOTIFY_TITLE, 120, y + 76);
      g.fillStyle = 'rgba(255,255,255,.8)'; g.font = `500 23px ${F}`; g.fillText(`С днём рождения, ${CFG.NAME}! 🎂`, 120, y + 112);
    }
  }
  // экран графика $ANDR: тот же тёмно-зелёный фон, что и у биржи, свечи растут
  function chart(k) {
    g.fillStyle = CHART_BG; g.fillRect(0, 0, W, H); status();
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#9fb3a6'; g.font = `700 28px "SF Mono",Menlo,monospace`; g.fillText('$ANDR / USDT', 40, 120);
    g.fillStyle = '#5dff9a'; g.font = `800 60px ${F}`; g.fillText('▲ +' + Math.round(k * 46) + '%', 36, 190);
    g.strokeStyle = 'rgba(40,140,80,.25)'; g.lineWidth = 1;
    for (let y = 300; y < H - 120; y += 90) { g.beginPath(); g.moveTo(30, y); g.lineTo(W - 30, y); g.stroke(); }
    for (let x = 60; x < W; x += 90) { g.beginPath(); g.moveTo(x, 280); g.lineTo(x, H - 140); g.stroke(); }
    const n = CANDLES.length, x0 = 50, dx = (W - 100) / n, yv = v => H - 200 - (v - 0.9) * 900;
    const shown = k * n;
    CANDLES.forEach((cd, i) => {
      const a = clamp(shown - i); if (a <= 0) return;
      const up = cd.c >= cd.o, col = up ? '#22e07a' : '#ff3b52'; const top = lerp(cd.o, cd.c, a);
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + i * dx + dx / 2, yv(cd.l)); g.lineTo(x0 + i * dx + dx / 2, yv(lerp(cd.o, cd.h, a))); g.stroke();
      g.fillStyle = col; const y1 = yv(Math.max(cd.o, top)), y2 = yv(Math.min(cd.o, top)); g.fillRect(x0 + i * dx + dx * 0.18, y1, dx * 0.64, Math.max(4, y2 - y1));
    });
  }
  function draw(st) {
    const key = [st.mode, st.cnt.toFixed(3), st.notif.toFixed(3), st.unlock.toFixed(3), st.chart.toFixed(3), st.chart > 0 ? st.grow.toFixed(3) : 0].join('|');
    const counting = !RENDER && ((st.cnt > 0 && st.cnt < 1) || (st.chart > 0 && st.grow > 0 && st.grow < 1)), tNow = performance.now();
    if (key === last && !counting) return;
    if (counting && key.split('|')[0] === last.split('|')[0] && tNow - lastDraw < 50) return;   // перерисовка не чаще 20 раз в секунду
    last = key; lastDraw = tNow;
    g.clearRect(0, 0, W, H);
    if (st.chart >= 1) { chart(st.grow); tex.needsUpdate = true; return; }
    if (st.unlock < 1) lock();
    if (st.unlock > 0) { g.save(); g.globalAlpha = st.unlock; g.translate(0, (1 - easeOut(st.unlock)) * 120); wallet(st.cnt, st.notif); g.restore(); }
    if (st.chart > 0) { g.save(); g.globalAlpha = st.chart; chart(st.grow); g.restore(); }
    tex.needsUpdate = true;
  }
  // снимок полного экрана кошелька (для панелей, которые из него выплывают)
  function snap() { g.clearRect(0, 0, W, H); wallet(1, 0); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); last = ''; return { canvas: o, K }; }
  return { tex, draw, setScale, snap, W, H };
})();
Wallet.setScale(TIERS[tier].scr);
// где на экране телефона последняя свеча графика (мировые координаты и размер тела свечи, м)
function candleOnScreen() {
  const W = Wallet.W, H = Wallet.H, n = CANDLES.length, i = n - 1, cd = CANDLES[i];
  const dx = (W - 100) / n, yv = v => H - 200 - (v - 0.9) * 900;
  const cx = 50 + i * dx + dx / 2, y1 = yv(Math.max(cd.o, cd.c)), y2 = yv(Math.min(cd.o, cd.c));
  const SW = 0.0678, SH = 0.1468;
  const loc = V((cx / W - 0.5) * SW, (0.5 - (y1 + y2) / 2 / H) * SH, 0);
  phone.scr.updateMatrixWorld(true);
  return { pos: phone.scr.localToWorld(loc), w: dx * 0.64 / W * SW, h: Math.max(4, y2 - y1) / H * SH };
}
function makePhone() {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.0745, 0.1585, 0.0083, 4, 0.0098), new THREE.MeshStandardMaterial({ color: 0x46464a, metalness: 0.95, roughness: 0.3, envMap: ENV, envMapIntensity: 0.6 }));
  grp.add(body);
  const front = new THREE.Mesh(roundedPlane(0.0722, 0.156, 0.0092), new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 0.06, metalness: 0.2, envMap: ENV, envMapIntensity: 0.5 }));
  front.position.z = 0.00418; grp.add(front);
  const scrMat = new THREE.MeshBasicMaterial({ map: Wallet.tex, color: 0x000000 });
  const scr = new THREE.Mesh(roundedPlane(0.0678, 0.1468, 0.0078), scrMat); scr.position.z = 0.00425; grp.add(scr);
  const bump = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.03, 0.002, 2, 0.006), body.material); bump.position.set(-0.0185, 0.056, -0.0048); grp.add(bump);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x050505, metalness: 0.5, roughness: 0.05 });
  for (const [x, y] of [[-0.0255, 0.0635], [-0.0255, 0.0485], [-0.0115, 0.056]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.003, 20), lensMat); l.rotation.x = Math.PI / 2; l.position.set(x, y, -0.0062); grp.add(l); }
  return { grp, scrMat, scr };
}

/* ───────── часы: модель Day-Date, перекрашенная в золото ───────── */
const W0 = V(0, 30, 0);
const CUT_T = 7.5;                                     // ныряем в чёрный циферблат — склейка в темноте, дальше Порше выезжает из часов
const Watch = (() => {
  const grp = new THREE.Group(); grp.position.copy(W0); grp.rotation.set(0.12, -0.32, 0); scene.add(grp);
  const wm = [];
  let M = null;
  // блик на стекле: в него ныряет камера, и он превращается в свет за машиной
  const glint = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.12, 'rgba(255,250,235,.9)'); r.addColorStop(.4, 'rgba(255,235,200,.22)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = 'lighter'; for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { g.save(); g.translate(128, 128); g.rotate(a); const w = a % (Math.PI / 2) ? 1.2 : 2.2; const l = g.createLinearGradient(-128, 0, 128, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(.5, 'rgba(255,255,255,.85)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(-128, -w, 256, w * 2); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const GL = V(-0.0072, 0.0082, 0.0062);
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint, color: new THREE.Color(1.6, 1.5, 1.35), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  glare.position.copy(GL); glare.scale.setScalar(0.004); glare.renderOrder = 10;   // блик с лучами убран
  // циферблат темнеет — в него ныряет камера, и из этой темноты потом выезжает Порше
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0166, 96), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
  hole.position.z = 0.0012; hole.renderOrder = 5; grp.add(hole);
  function set(t) {                                   // t — секунды интро
    const s = t < 6 ? 54 + Math.floor(t) + clamp((t - Math.floor(t)) * 9) : 60;
    const sec = s / 60, min = (59 + s / 60) / 60, hr = (11 + 59 / 60 + s / 3600) / 12;
    const vis = 1;                                    // часы видны с первого кадра: они на руке маскота
    wm.forEach(([m, k]) => m.envMapIntensity = k * vis);
    hole.material.opacity = ease(range(t, 6.55, 7.15));
    grp.visible = t < CUT_T;
    if (M) {
      const cw = (ax, deg) => { ax.rotation.y = -THREE.MathUtils.degToRad(deg - ax.userData.a0); };
      cw(M.hS, sec * 360); cw(M.hM, min * 360); cw(M.hH, hr * 360);
      M.dateTex.offset.y = M.dateH * (1 - easeOut(range(t, 6.0, 6.45))); M.dayTex.offset.y = M.dayH * (1 - easeOut(range(t, 6.08, 6.55)));
    }
  }
  const glarePos = () => glare.getWorldPosition(V(0, 0, 0));
  function wheelTex(cx0, cx1, cy0, cy1, now, prev, font) {   // окошко даты/дня: две надписи друг под другом, крутим offset.y
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    g.fillStyle = '#f6f4ee'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#0d0d0d'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = (cx1 - cx0) * S, h = (cy1 - cy0) * S, cx = (cx0 + cx1) / 2 * S, cy = (cy0 + cy1) / 2 * S;
    g.font = font(h); const fit = (txt) => { const m = g.measureText(txt).width; return Math.min(1, w * 0.86 / m); };
    for (const [txt, y] of [[now, cy], [prev, cy + h]]) { g.save(); g.translate(cx, y); const k = fit(txt); g.scale(k, 1); g.fillText(txt, 0, h * 0.04); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    return { t, h: cy1 - cy0 };
  }
  function load(url) {
    return new Promise(res => {
      loader.load(url, gl => {
        try {
          const model = gl.scene; model.updateMatrixWorld(true);
          const node = (...ns) => { for (const n of ns) { const o = model.getObjectByName(n); if (o) return o.isMesh ? o : o.getObjectByProperty('isMesh', true); } return null; };
          const hands = { hH: node('arrow_small', 'arrow_small_3'), hM: node('arrow_medium', 'arrow_medium_4'), hS: node('arrow_big', 'arrow_big_5') };
          const pin = node('arrow_cylinder', 'arrow_cylinder_6'), dialN = node('tablo', 'tablo_2');
          if (!hands.hH || !hands.hM || !hands.hS || !pin || !dialN) throw new Error('watch: nodes not found');
          const wCenter = m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.getCenter(V(0, 0, 0)).applyMatrix4(m.matrixWorld); };
          const mw = dialN.matrixWorld, nrm = V(0, 1, 0).transformDirection(mw), up0 = V(0, 0, -1).transformDirection(mw), right = V(0, 0, 0).crossVectors(up0, nrm).normalize();
          const up = V(0, 0, 0).crossVectors(nrm, right);
          const B = new THREE.Matrix4().makeBasis(right, up, nrm);
          const c = wCenter(pin);
          const bb = dialN.geometry.boundingBox || (dialN.geometry.computeBoundingBox(), dialN.geometry.boundingBox);
          const sz = bb.getSize(V(0, 0, 0)).multiplyScalar(dialN.matrixWorld.getMaxScaleOnAxis());
          const rDial = Math.max(sz.x, sz.y, sz.z) / 2;
          const qDial = new THREE.Quaternion().setFromRotationMatrix(B);
          const qAxis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, nrm, up.clone().negate()));
          const pa = new THREE.Vector3();
          for (const k in hands) {
            const mesh = hands[k], P = mesh.geometry.attributes.position; let bd = 0, ang = 0;
            for (let i = 0; i < P.count; i++) { pa.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).sub(c); const x = pa.dot(right), y = pa.dot(up), d = x * x + y * y; if (d > bd) { bd = d; ang = Math.atan2(x, y); } }
            const axis = new THREE.Group(); axis.position.copy(c); axis.quaternion.copy(qAxis); model.add(axis); axis.updateMatrixWorld(true);
            axis.attach(mesh); axis.userData.a0 = THREE.MathUtils.radToDeg(ang); hands[k] = axis;
          }
          const holder = new THREE.Group(); model.position.copy(c).negate(); holder.add(model);
          holder.quaternion.copy(qDial).invert(); holder.scale.setScalar(0.0165 / rDial);
          const goldC = new THREE.Color(0xffcf73);
          model.traverse(o => {
            if (!o.isMesh) return; o.frustumCulled = false;
            o.material = toStd(o.material); const m = o.material; m.envMap = ENV; m.envMapIntensity = 0.62;
            if (/silver|metal|logo_2$/.test(m.name)) { m.color.copy(goldC); m.metalness = 1; m.roughness = Math.max(m.roughness, 0.2); }
            if (/glass/.test(m.name)) { m.envMapIntensity = 0.5; m.depthWrite = false; }
            wm.push([m, m.envMapIntensity]);
          });
          const serif = h => `700 ${Math.round(h * 0.82)}px "Times New Roman",Georgia,serif`;
          const dm = node('tablo_28', 'tablo_28_14'), wd = node('tablo_monday', 'tablo_monday_13');
          const D = wheelTex(0.182, 0.802, 0.301, 0.699, '06', '05', serif);
          const Y = wheelTex(0.197, 0.817, 0.414, 0.579, 'SUNDAY', 'SATURDAY', h => `700 ${Math.round(h * 0.7)}px "Times New Roman",Georgia,serif`);
          if (dm) { dm.material.map = D.t; dm.material.needsUpdate = true; }
          if (wd) { wd.material.map = Y.t; wd.material.needsUpdate = true; }
          grp.add(holder);
          M = { ...hands, dateTex: D.t, dateH: D.h, dayTex: Y.t, dayH: Y.h };
        } catch (e) { console.warn(e); }
        res();
      }, undefined, () => res());
    });
  }
  return { set, grp, load, glarePos, M: () => M };
})();

/* ───────── водительское место GT3: руки, руль, телефон ───────── */
const EYE = V(-0.36, 1.06, -0.34);                         // глаза водителя (по салону GT3)
const FWD = V(1, -0.17, 0).normalize();                    // куда смотрит водитель
const WHEEL_W = V(0.225, 0.766, -0.34);                    // центр руля (найден лучом по эмблеме)
const WHEEL_N = V(-0.963, 0.271, 0).normalize();           // нормаль руля к водителю
const rig = new THREE.Group(); scene.add(rig);
const WHEEL = { c: V(0, 0, 0), r: 0.153 };
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
function aimArm(hand, wristPos, handQ, elbow, outward) {
  const d = elbow.clone().sub(wristPos).normalize();
  const yl = d.clone().negate();
  let zl = outward.clone().sub(yl.clone().multiplyScalar(outward.dot(yl))).normalize();
  const xl = new THREE.Vector3().crossVectors(yl, zl).normalize(); zl = new THREE.Vector3().crossVectors(xl, yl).normalize();
  _m.makeBasis(xl, yl, zl); hand.root.quaternion.setFromRotationMatrix(_m); hand.root.position.copy(wristPos);
  hand.wrist.quaternion.copy(_q.copy(hand.root.quaternion).invert().multiply(handQ));
}
const HP = {
  gAng: 152, gOff: 0.104, gx: 0.0, gy: 0.0, gz: 0.0,
  lpose: { c: [1.45, 1.35, 1.0], f: [[1.4, 1.3, 1.0], [1.45, 1.35, 1.0], [1.5, 1.35, 1.0], [1.55, 1.4, 1.0]], tz: 0.35, tx: -0.9, t: [0.15, 0.3, 0.25], wx: 0 },
  rx: 0.07, rxP: 0.035, ry: -0.2, rz: -0.34, rrx: 0.18, rry: 0.12, rrz: -0.06,
  rpose: { c: [0.06, 0.04, 0.02], f: [[0.08, 0.05, 0.02], [0.06, 0.04, 0.02], [0.08, 0.05, 0.02], [0.12, 0.08, 0.05]], tz: 0.18, tx: -1.05, ty: 0.3, t: [0.35, 0.55, 0.4], wx: 0.02 },
};
function gripTransform(angDeg) {
  const a = THREE.MathUtils.degToRad(angDeg);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0)));
  const qq = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), a - Math.PI).multiply(q)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(HP.gx, HP.gy, HP.gz)));
  const rim = V(WHEEL.c.x + WHEEL.r * Math.cos(a), WHEEL.c.y + WHEEL.r * Math.sin(a), WHEEL.c.z);
  return { pos: rim.sub(V(0, HP.gOff, -0.024).applyQuaternion(qq)), q: qq };
}
function placeRig() {
  rig.position.copy(EYE); rig.lookAt(EYE.clone().add(WHEEL_N)); rig.updateMatrixWorld(true);
  WHEEL.c.copy(rig.worldToLocal(WHEEL_W.clone()));
}
placeRig();
const handL = robotHand(false), handR = robotHand(true);
rig.add(handL.root, handR.root);
const phone = makePhone();
handR.wrist.add(phone.grp);
// телефон ниже по ладони, а кисть — на столько же выше: ладонь целиком за телефоном, под экраном не торчит «подставка»
const PH_DROP = +(new URLSearchParams(location.search).get('phdrop') ?? 0.05);
phone.grp.position.set(0.004, 0.132 - PH_DROP, -0.022);
handR.fingers.forEach(segs => segs[0].parent.scale.setScalar(0.6));   // пальцы за телефоном не торчат над его верхом
phone.grp.rotation.set(0, Math.PI, 0);
rig.visible = false;

/* ───────── панели, выплывающие из телефона (баланс, кнопки, монеты) ───────── */
const Panels = (() => {
  const SW = 0.0678, SH = 0.1468;                                        // экран в метрах
  const R = [[24, 168, 492, 214, 28], [24, 400, 492, 140, 28], [30, 640, 480, 116, 24], [30, 772, 480, 116, 24], [30, 904, 480, 116, 24]];   // x, y, w, h, радиус — в координатах экрана 540×1170
  const SIDE = [-1, 1, -1, 1, -1];
  const geo = new THREE.PlaneGeometry(1, 1);
  const ph = document.createElement('canvas'); ph.width = ph.height = 4;
  const list = R.map(([x, y, w, h]) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(ph), transparent: true, depthWrite: false, opacity: 0, color: 0xeeeeee }));
    m.scale.set(w / 540 * SW, h / 1170 * SH, 1); m.renderOrder = 3; m.visible = false; phone.scr.add(m);
    m.userData.base = V(((x + w / 2) / 540 - 0.5) * SW, (0.5 - (y + h / 2) / 1170) * SH, 0.0004);
    return m;
  });
  const rrp = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  let made = false;
  function make() {
    const sn = Wallet.snap(), k = sn.K;
    list.forEach((m, i) => {
      const [x, y, w, h, r] = R[i], cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      const g = cv.getContext('2d'); g.scale(k, k);
      rrp(g, 1, 1, w - 2, h - 2, r); g.save(); g.clip(); g.fillStyle = 'rgba(14,19,30,.96)'; g.fillRect(0, 0, w, h);
      g.drawImage(sn.canvas, x * k, y * k, w * k, h * k, 0, 0, w, h);
      const sh = g.createLinearGradient(0, 0, w * 0.6, h); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(0, 0, w, h); g.restore();
      const lg = g.createLinearGradient(0, 0, w, h); lg.addColorStop(0, 'rgba(255,255,255,.42)'); lg.addColorStop(0.5, 'rgba(120,255,190,.18)'); lg.addColorStop(1, 'rgba(255,255,255,.06)');
      g.lineWidth = 2; g.strokeStyle = lg; rrp(g, 1, 1, w - 2, h - 2, r); g.stroke();
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      m.material.map.dispose(); m.material.map = t; m.material.needsUpdate = true;
    });
    made = true;
  }
  return {
    list,
    // p 0.79→0.87: карточки отрываются от экрана и уплывают вперёд и в стороны, мимо камеры, которая ныряет в экран
    update(p) {
      const on = p > 0.788 && p < 0.955;
      if (on && !made) make();
      list.forEach((m, i) => {
        m.visible = on; if (!on) return;
        const e = easeOut(range(p, 0.79 + i * 0.005, 0.875 + i * 0.006)), b = m.userData.base, sd = SIDE[i];
        m.position.set(b.x + sd * (0.006 + 0.05 * e), b.y * (1 + 1.3 * e) + 0.004 * e, b.z + (0.012 + i * 0.004) * e);
        m.rotation.set((b.y > 0 ? -0.35 : 0.35) * e, -sd * 0.55 * e, sd * 0.07 * e);
        m.material.opacity = range(p, 0.788, 0.795) * (1 - range(p, 0.9, 0.95));
      });
    },
    show(v) { list.forEach(m => { m.visible = v; }); },
  };
})();

/* ───────── денежный дождь (над финалом и в сценах) ───────── */
const BILLS = 64;
function billTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 224; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 512, 224); gr.addColorStop(0, '#1d4f34'); gr.addColorStop(.5, '#3c8a5c'); gr.addColorStop(1, '#1d4f34');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 224);
  g.strokeStyle = 'rgba(233,196,106,.75)'; g.lineWidth = 6; g.strokeRect(10, 10, 492, 204); g.lineWidth = 2; g.strokeRect(22, 22, 468, 180);
  g.fillStyle = 'rgba(233,196,106,.9)'; g.font = '900 64px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [x, y] of [[62, 66], [450, 158]]) { g.beginPath(); g.arc(x, y, 38, 0, 7); g.strokeStyle = 'rgba(233,196,106,.8)'; g.lineWidth = 3; g.stroke(); g.font = '900 40px Arial'; g.fillText('19', x, y + 2); }
  g.beginPath(); g.ellipse(256, 112, 62, 74, 0, 0, 7); g.fillStyle = 'rgba(10,40,24,.55)'; g.fill(); g.strokeStyle = 'rgba(233,196,106,.6)'; g.stroke();
  g.fillStyle = '#f3d27a'; g.font = '900 70px Arial'; g.fillText('$', 256, 116);
  g.font = '700 22px Arial'; g.fillStyle = 'rgba(255,240,200,.85)'; g.fillText('БАНК ДРУЖБЫ', 256, 30 + 6);
  g.font = '800 26px Arial'; g.fillText(CFG.NAME.toUpperCase(), 256, 200);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const billMap = billTex();
const billMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.175, 6, 1), new THREE.MeshStandardMaterial({ map: billMap, side: THREE.DoubleSide, roughness: 0.75, metalness: 0, envMap: ENV, envMapIntensity: 0.5, emissive: 0x0b2a18, emissiveIntensity: 0.4 }), BILLS);
billMesh.frustumCulled = false; camera.add(billMesh); billMesh.visible = false; billMesh.layers.set(1);
billMesh.renderOrder = 100; billMesh.material.transparent = true; billMesh.material.forceSinglePass = true; // поверх затемнения сцен
const RAINP = (() => { let a = 77; const r = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  return Array.from({ length: BILLS }, () => ({ u: r(), x: (r() - .5) * 3.4, z: -2.8 - r() * 2.6, top: 3.5 + r() * 0.5, H: 6.3 + r() * 0.8, m1: 1 + (r() * 3 | 0), m2: 1 + (r() * 2 | 0), o1: r() * 6.28, o2: r() * 6.28, o3: r() * 6.28, rz: r() * 6 })); })();
const billData = Array.from({ length: BILLS }, () => ({ x: (rand() - .5) * 3.4, y: 2.4 + rand() * 7, z: -2.8 - rand() * 2.6, vy: .35 + rand() * .45, ph: rand() * 6.28, sp: 1 + rand() * 2, rz: rand() * 6 }));
let burst = 0;
const dummy = new THREE.Object3D();
let coinsOn = false;

/* ───────── камера: подставка → фара → через лобовое → водитель → телефон ───────── */
const K = [
  { p: 0.00, pos: [5.0, 0.95, 3.6], tgt: [0, 0.55, 0], fov: 38, ext: 1 },
  { p: 0.10, pos: [4.75, 0.92, 3.4], tgt: [0, 0.55, 0], fov: 38, ext: 1 },
  { p: 0.16, pos: [3.85, 0.8, 2.55], tgt: [1.0, 0.6, 0.35], fov: 39, ext: 0.8 },
  { p: 0.22, pos: [2.95, 0.71, 1.5], tgt: [1.78, 0.66, 0.62], fov: 40, ext: 0.35 },
  { p: 0.285, pos: [2.8, 0.73, 1.38], tgt: [1.76, 0.66, 0.6], fov: 40, ext: 0.35 },
  { p: 0.33, pos: [2.75, 1.38, 0.05], tgt: [-0.3, 0.98, -0.34], fov: 48, ext: 0.15 },
];
const P2 = [V(0.95, 1.12, -0.3), EYE];                       // сквозь стекло к водителю
function resolveKey(k, portrait) {
  const pos = V(...k.pos), tgt = V(...k.tgt); let fov = k.fov;
  const e = k.ext || 0;
  if (e) { const d = pos.clone().sub(tgt).multiplyScalar(lerp(1, 1 + 0.75 * e, portrait)); pos.copy(tgt).add(d); fov = lerp(fov, fov + 10 * e, portrait); }
  return { pos, tgt, fov };
}
const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
const crV = (a, b, c, d, t) => V(cr(a.x, b.x, c.x, d.x, t), cr(a.y, b.y, c.y, d.y, t), cr(a.z, b.z, c.z, d.z, t));
const eyeFov = portrait => lerp(62, 74, portrait);
function camCar(p, portrait) {
  const R = K.map(k => resolveKey(k, portrait));
  if (p <= K[K.length - 1].p) {
    let i = 0; while (i < K.length - 2 && p > K[i + 1].p) i++;
    const t = smooth(clamp((p - K[i].p) / (K[i + 1].p - K[i].p)));
    const a = R[Math.max(0, i - 1)], b = R[i], c = R[i + 1], d = R[Math.min(R.length - 1, i + 2)];
    const pos = crV(a.pos, b.pos, c.pos, d.pos, t), tgt = crV(a.tgt, b.tgt, c.tgt, d.tgt, t);
    return { pos, dir: tgt.sub(pos).normalize(), fov: lerp(b.fov, c.fov, t) };
  }
  // сквозь лобовое: позиция по сплайну, взгляд поворачивается через левое окно вперёд
  const L = R[R.length - 1], Lp = R[R.length - 2];
  const u = smooth(range(p, 0.33, 0.40));
  const pts = [Lp.pos, L.pos, P2[0], P2[1], P2[1]];
  const seg = u < 0.5 ? 0 : 1, tt = u < 0.5 ? u * 2 : (u - 0.5) * 2;
  const pos = crV(pts[seg], pts[seg + 1], pts[seg + 2], pts[seg + 3], tt);
  const d0 = L.tgt.clone().sub(L.pos).normalize();
  const yaw0 = Math.atan2(d0.z, d0.x), pitch0 = Math.asin(d0.y);
  const yaw1 = Math.atan2(FWD.z, FWD.x), pitch1 = Math.asin(FWD.y);
  let y0 = yaw0; while (y0 > yaw1) y0 -= Math.PI * 2;        // поворот через левую сторону (yaw растёт к нулю)
  const w = smooth(range(u, 0.35, 1));
  const yaw = lerp(y0, yaw1, w), pitch = lerp(pitch0, pitch1, w);
  return { pos, dir: V(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)), fov: lerp(L.fov, eyeFov(portrait), u) };
}

/* ───────── надписи ───────── */
const O = { scroll: $('#o-scroll'), slogan: $('#o-slogan') };
// слоган: слова проявляются, «в деньгах.» собирается из букв крупным золотом, вспышка, блик
const Slogan = makeSlogan(O.slogan, CFG.SLOGAN_1, CFG.SLOGAN_2, CFG.SLOGAN_3, () => haptic('heavy'));
$('#fName').dataset.text = CFG.NAME; $('#fAge').textContent = `${CFG.AGE} лет`;
const Final = makeFinal($('#final'), $('#fName'), [$('#final .k'), $('#fAge')], () => haptic('heavy'));
// вспышка с лучами на стыках сцен
const fxLayer = document.createElement('div'); fxLayer.id = 'fx'; document.body.appendChild(fxLayer);
const TB = new Burst(fxLayer, 'b-fixed');
const fxSeen = {};
$('#fSign').textContent = CFG.SIGN; $('#credits').innerHTML = CFG.CREDITS;
const vis = (el, k, dy = 10) => { el.style.opacity = k.toFixed(3); el.style.transform = `translateY(${((1 - k) * dy).toFixed(1)}px)` + (el === O.slogan ? ' translateY(-50%)' : ''); };

/* ───────── сцены после Порше ───────── */
let rainUntil = -1;
const Post = createPost({ THREE, scene, ENV, RoundedBoxGeometry, TextGeometry, haptic, billCanvas: billMap.image, lights: { key, a: rimA, b: rimB }, getFont: () => FONT, NAME: CFG.NAME, CANDLES, CHART_BG,
  rain: () => { burst = 1; rainUntil = now() + 7; } });
const CAR_END = 0.67;   // доля ленты под историю с Порше, остальное — три сцены
const veilEl = $('#veil');

/* ───────── управление ───────── */
let pT = 0, PP = 0, p = 0, q = 0, post = false;
/* Прокрутка своя: страница не скроллится, жесты двигают «желаемый» прогресс tgt.
   tgt не может убежать дальше того, что уже показано (PP + LEAD), и не проходит сквозь незавершённые анимации
   (колокол, барабаны автомата, задувание свечей). Финальный экран выезжает только после торта. */
const SCREENS = 40;            // весь сюжет ≈ 40 экранов прокрутки, как раньше
const LEAD = 0.02;             // насколько жест может опережать картинку (≈ секунда анимации)
const FIN_LEN = 0.02;          // «длина» выезда финального экрана
const finEl = $('#final');
let tgt = 0, F = 0, inertia = 0, typed = false, renderRain = false;
function holdPP() { const h = Post.holdPP(now(), CAR_END); return Slogan.playing ? Math.min(h, 0.745 * CAR_END) : h; }
function push(dy) {
  if (!started || !introDone || !dy) return;
  if (F > 0.995) {                                         // финал на экране: сначала листаем его самого
    const before = finEl.scrollTop;
    if (dy > 0 || before > 0) { finEl.scrollTop = before + dy; if (finEl.scrollTop !== before || dy > 0) return; }
  }
  const d = dy / (innerHeight * SCREENS);
  if (d > 0) {
    const hold = holdPP(), finOK = PP >= 0.999 && hold >= 1;
    const top = finOK ? 1 + FIN_LEN : Math.min(1, PP + LEAD, hold);
    if (tgt < top) tgt = Math.min(top, tgt + d);
  } else tgt = Math.max(0, tgt + d);
}
addEventListener('wheel', e => { e.preventDefault(); push(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1)); }, { passive: false });
let tY = null, tT = 0, tV = 0;
addEventListener('touchstart', e => { tY = e.touches[0].clientY; tT = performance.now(); tV = 0; inertia = 0; }, { passive: true });
addEventListener('touchmove', e => {
  if (tY === null) return; e.preventDefault();
  const y = e.touches[0].clientY, now = performance.now(), dy = tY - y; tY = y;
  tV = lerp(tV, dy / Math.max(1, now - tT), 0.4); tT = now; push(dy * 1.2);
}, { passive: false });
addEventListener('touchend', () => { if (tY !== null && performance.now() - tT < 90) inertia = tV * 16.7 * 1.2; tY = null; }, { passive: true });
addEventListener('keydown', e => {
  const k = { ArrowDown: 1, PageDown: 3, ' ': 3, ArrowUp: -1, PageUp: -3 }[e.key]; if (!k) return;
  e.preventDefault(); inertia = k * innerHeight * 0.03;
});
let spin = -0.6, spinTarget = Math.PI * 2, tapStart = null;
canvas.addEventListener('pointerdown', e => { tapStart = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', e => {
  const isTap = tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 8; tapStart = null;
  if (!isTap) return;
  if (post) { Post.tap(); return; }
  if (introDone && p < 0.1) {
    const r = canvas.getBoundingClientRect(); tapRay.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)), camera);
    if (tapRay.intersectObject(carSpin, true).length) { head.flash = 1; haptic('heavy'); }
  }
});
const tapRay = new THREE.Raycaster(); tapRay.layers.enableAll();

/* ───────── финал ───────── */
function finalFrame(dt) {
  const ft = clamp((tgt - 1) / FIN_LEN);
  F += (ft - F) * (1 - Math.exp(-dt * 5)); if (Math.abs(ft - F) < 0.0005) F = ft;
  finEl.style.transform = `translate3d(0, ${((1 - ease(F)) * 100).toFixed(2)}%, 0)`;
  finEl.style.visibility = F > 0.001 ? 'visible' : 'hidden';
  coinsOn = F > 0.3 || renderRain;
  if (F > 0.3) Final.start();
  if (Final.t >= 1.5 && !typed) {
    typed = true; haptic('success');
    const el = $('#fTxt'), txt = CFG.GREETING; let i = 0;
    (function step() { el.textContent = txt.slice(0, ++i); if (i < txt.length) setTimeout(step, txt[i - 1] === '\n' ? 260 : 26); })();
  }
}

/* ───────── главный цикл ───────── */
let started = false, clock = new THREE.Clock(), fpsT = 0, fpsN = 0, slowStreak = 0, flags = {};
let introStart = 0, introT = -1, introDone = false, lastFrameT = 0, frameBudget = 0, travel = 0, wheelAng = 0, startFx = 0, probe = null;
const rt = { fps: 0, tier: 0, check: 0, off: false };
const st = { mode: 'lock', cnt: 0, notif: 0, unlock: 0, chart: 0, grow: 0 };
const glareEl = $('#glare');

/* ───────── Порше выезжает из часов ─────────
   Камера ныряет в почерневший циферблат (склейка в полной темноте), а здесь те же часы — огромные (корпус без браслета),
   стоят за подставкой; из чёрного циферблата выкатывается Порше прямо на камеру и встаёт на подставку,
   часы уходят в пол, камера приходит в обычный ракурс K[0] — дальше вращение на подставке как раньше. */
const OUT = { yaw: -0.83, t0: CUT_T - 0.05, t1: 9.8, end: 11.1, s0: -5.85, back: 3.45, h: 0.95, S: 110 };
const Portal = (() => {
  const st = { on: false, s: 0, t: 99, g: null };
  const HEAD = V(Math.cos(OUT.yaw), 0, -Math.sin(OUT.yaw));          // куда смотрит нос машины при выезде
  const GC = HEAD.clone().multiplyScalar(-OUT.back).add(V(0, OUT.h, 0));  // центр циферблата огромных часов
  const KEEP = /^(case_signature|case_logo_rolex|case_rolex|logo_case_rolex|logo_case_rolex001|case_logo_rolex002|case_logo_rolex003)$/;
  function build() {
    const holder = Watch.grp.children.find(o => !o.isSprite && !(o.isMesh && o.geometry.type === 'CircleGeometry'));
    if (!holder) return;
    const g = new THREE.Group(); const inner = holder.clone(true);
    inner.traverse(o => { if (o.isMesh) o.visible = KEEP.test(o.name); });
    g.add(inner);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.0168, 96), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    disc.position.z = 0.0012; g.add(disc);                          // чёрный циферблат: за ним ничего не видно — машина «выходит из темноты»
    g.scale.setScalar(OUT.S);
    g.position.copy(GC); g.lookAt(GC.clone().add(HEAD)); g.visible = false;
    scene.add(g); st.g = g; st.y0 = g.position.y;
  }
  const smooth3 = x => x * x * (3 - 2 * x);
  st.build = build;
  st.update = function (inCar) {
    const tR = RENDER ? (window.__revT ?? 99) : (introDone ? 99 : introT);
    st.t = tR;
    st.on = inCar && tR >= CUT_T && tR < OUT.end;
    const u = clamp((tR - OUT.t0) / (OUT.t1 - OUT.t0));
    st.s = st.on ? OUT.s0 * (1 - smooth3(u)) : 0;
    carSpin.position.copy(HEAD).multiplyScalar(st.s);
    if (st.g) {
      st.g.visible = st.on;
      const sink = Math.pow(clamp((tR - 9.75) / (OUT.end - 9.75 - 0.05)), 2.2);
      st.g.position.y = st.y0 - 5.2 * sink;                        // часы уходят в пол
    }
  };
  // камера: от чёрного циферблата отъезжает назад, машина выезжает следом, в конце — ракурс K[0]
  st.cam = function (tR, portrait) {
    const k0 = resolveKey(K[0], portrait);
    const u = clamp((tR - CUT_T) / (OUT.end - CUT_T)), e = smooth3(u);
    const P0 = GC.clone().addScaledVector(HEAD, 0.018 * OUT.S);
    const P1 = GC.clone().addScaledVector(HEAD, 7.0).add(V(0, 0.25, 0));
    const P2 = k0.pos.clone().addScaledVector(k0.pos.clone().sub(k0.tgt).normalize(), -1.2);
    const pos = P0.clone().multiplyScalar((1 - e) ** 3).addScaledVector(P1, 3 * (1 - e) ** 2 * e).addScaledVector(P2, 3 * (1 - e) * e * e).addScaledVector(k0.pos, e ** 3);
    const carC = HEAD.clone().multiplyScalar(st.s).add(V(0, 0.55, 0));
    const tgt = GC.clone().lerp(carC, smooth3(clamp((u - 0.04) / 0.3))).lerp(k0.tgt, smooth3(clamp((u - 0.55) / 0.45)));
    return { pos, dir: tgt.sub(pos).normalize(), fov: lerp(lerp(30, 40, portrait), k0.fov, smooth3(clamp(u / 0.6))) };
  };
  return st;
})();

/* ───────── маскот JL перед часами: держит шар-кнопку, часы на левом запястье ─────────
   Таймлайн интро: introT от 1 − PRE до 1 — «пролог» (стартовый кадр → маскот смотрит на часы, поднимает их,
   камера подлетает), с introT = 1 — прежнее интро: часы показывают :55, пять тиков до полуночи и дальше как было. */
const PRE = 2.4;
const A_M = -0.85;                                      // с какой стороны камера смотрит на маскота (угол облёта часов)
function orbitAt(t, portrait) {
  // облёт часов: от стороны маскота к фронту часов (к блику), плавно с места
  const R = lerp(0.125, 0.155, portrait) - 0.012 * clamp(t / 6);
  const u = clamp((t - 0.1) / 6.9), a = lerp(A_M, 0.1, u * u * (3 - 2 * u) * 0.7 + u * 0.3);
  return V(Math.sin(a) * R, 0.012 + R * 0.08, Math.cos(a) * R).add(W0);
}
const smoothstep = x => x * x * (3 - 2 * x);
const EYE_K = 1.7;                                      // глаза крупнее, чем в приложении (там глобус на всё окно)
const Masc = (() => {
  const st = { m: null };
  const eyesCv = document.createElement('canvas'); eyesCv.id = 'eyesCv';
  eyesCv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';
  document.body.appendChild(eyesCv);
  const eg = eyesCv.getContext('2d');
  const _a = V(), _b = V(), _c = V(), _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion();
  let P1 = null, watchLocal = null, C0 = null, L0 = null, info = null;
  function build() {
    const m = makeMascot({ R: 0.14, env: ENV, noText: /[?&]notext/.test(location.search) });
    st.m = m; scene.add(m.root);
    const R = m.R, yaw = A_M;
    // где часы в итоге (W0) относительно шара: перед шаром, слева от центра, ниже глаз
    const p1u = V(-0.30, 0.22, 1.40);
    m.root.rotation.y = yaw;
    m.root.position.copy(W0).sub(p1u.clone().multiplyScalar(R).applyAxisAngle(V(0, 1, 0), yaw));
    m.root.updateMatrixWorld(true);
    // часы на левом запястье в позе «держит шар»: циферблат наружу (к зрителю), 3 часа — к пальцам
    const armA = V(-0.85, -1.30, -0.05), armB = V(-0.95, -3.6, -0.20);
    const X = armA.clone().sub(armB).normalize();                 // к пальцам
    let Z = V(0, -0.25, 1).normalize(); Z.sub(X.clone().multiplyScalar(Z.dot(X))).normalize();   // тыльная сторона запястья
    const Y = new THREE.Vector3().crossVectors(Z, X);
    const c = armA.clone().add(X.clone().multiplyScalar(-0.10));   // чуть ниже кисти
    const wristHalf = 0.23 * 0.72;                                // полутолщина запястья, ед. шара
    const dial = c.clone().add(Z.clone().multiplyScalar(wristHalf + 0.0335 / R - 0.023 / R + 0.004 / R));
    // поза часов в системе unit (ед. шара): поворот (X,Y,Z), масштаб 1/R
    watchLocal = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(dial);
    watchLocal.multiply(new THREE.Matrix4().makeScale(1 / R, 1 / R, 1 / R));
    // поза шарнира P1: часы ровно в W0 с исходным поворотом
    const W = new THREE.Matrix4().compose(W0, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, -0.32, 0)), V(1, 1, 1));
    const U = m.unit.matrixWorld.clone();
    P1 = U.clone().invert().multiply(W).multiply(watchLocal.clone().invert());
    // стартовая камера: перед маскотом
    const fr = (x, y, z) => V(x, y, z).applyMatrix4(m.root.matrixWorld);
    C0 = fr(0, 0.07, 1.30); L0 = fr(0, 0.07, 0);
    info = { R };
    window.__mascotBuildMs = m.buildMs; window.__mascotVerts = m.verts;
  }
  // пролог: T — секунды от стартового кадра (0 … PRE)
  const Tof = t => t - (1 - PRE);
  function pose(t) {
    const m = st.m; if (!m) return;
    const T = Tof(t), on = t < 1.0;
    m.root.visible = on;
    eg.clearRect(0, 0, eyesCv.width, eyesCv.height);
    if (!on) { Watch.grp.position.copy(W0); Watch.grp.rotation.set(0.12, -0.32, 0); return; }
    // левая рука поднимает часы к глазам
    const k = smoothstep(clamp((T - 0.12) / 1.25));
    const p0 = V(), s0 = V(), p1 = V(), s1 = V();
    new THREE.Matrix4().decompose(p0, _q0, s0); P1.decompose(p1, _q1, s1);
    // дуга: сначала вперёд, из-за шара к зрителю, потом к глазам — рука не проходит сквозь шар
    const ctrl = V(p0.x - 0.15, p0.y + 0.55, p1.z + 1.6), u1 = 1 - k;
    m.pivot.position.set(0, 0, 0).addScaledVector(p0, u1 * u1).addScaledVector(ctrl, 2 * u1 * k).addScaledVector(p1, k * k);
    m.pivot.quaternion.copy(_q0.slerp(_q1, k));
    m.pivot.updateMatrixWorld(true);
    // часы — на шарнире
    const Wm = m.pivot.matrixWorld.clone().multiply(watchLocal);
    Wm.decompose(Watch.grp.position, Watch.grp.quaternion, _c);
    Watch.grp.scale.setScalar(1);
    // растворяются: шар и правая рука, потом левая рука
    // растворяются в темноту: правая рука и шар, следом — левая (темнота ползёт от локтя к пальцам)
    const kR = smoothstep(clamp((T - 0.55) / 0.9)), kL = smoothstep(clamp((T - 0.9) / 1.1)), fR = 1 - smoothstep(clamp((T - 0.45) / 0.6));
    m.mats[1].set(kR); m.mats[0].set(kL); st.fadeR = fR;
    for (const mm of [m.ball.material, m.ring.material]) { mm.transparent = fR < 1; mm.opacity = fR; mm.depthWrite = fR > 0.5; }
    m.ball.visible = fR > 0.002; m.ring.visible = fR > 0.6; m.handR.visible = kR < 0.999; m.handL.visible = kL < 0.999;
  }
  function project(v) { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * eyesCv.width, (0.5 - p.y * 0.5) * eyesCv.height, p.z]; }
  // камера пролога: от стартового кадра к часам (дальше — облёт orbitAt)
  function cam(t, portrait) {
    const m = st.m; if (!m) return;
    const T = Tof(t);
    const e = smoothstep(clamp((T - 0.25) / (PRE - 0.25)));
    const ed = 1 - Math.pow(1 - e, 1.6);
    const C1 = orbitAt(t, portrait);                        // подлетаем прямо на облёт — без остановки
    camera.position.copy(C0).lerp(C1, ed);
    camera.up.set(0, 1, 0);
    camera.lookAt(_a.copy(L0).lerp(Watch.grp.position, smoothstep(clamp((T - 0.1) / 1.6))));
    camera.updateMatrixWorld(true);
  }
  // глаза — поверх кадра, как в приложении (2D); прячутся за шар
  function eyes(t) {
    const m = st.m; if (!m || t >= 1 || window.__noEyes) return null;
    const T = Tof(t);
    const dpr = renderer.getPixelRatio();
    const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    if (eyesCv.width !== W || eyesCv.height !== H) { eyesCv.width = W; eyesCv.height = H; }
    camera.updateMatrixWorld(true); camera.updateProjectionMatrix();
    const R = info.R, U = m.unit.matrixWorld;
    const ec = V(0, 1.02, -0.30).applyMatrix4(U);
    const [ex, ey] = project(ec);
    // единица глаз = радиус шара на глубине глаз
    const right = V(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(R);
    const [ux] = project(ec.clone().add(right)); const u = Math.abs(ux - ex) * EYE_K;
    const [bx, by] = project(V(0, 0, 0).applyMatrix4(U));
    const [rx] = project(V(0, 0, 0).applyMatrix4(U).add(right)); const br = Math.abs(rx - bx) / Math.cos(Math.asin(Math.min(0.99, R / camera.position.distanceTo(V(0, 0, 0).applyMatrix4(U)))));
    const [wx, wy] = project(Watch.grp.position);
    const look = eyesLook(1 - clamp((T - 1.0) / 1.0));
    const fade = st.fadeR ?? 1;
    const lx = (wx - ex) / u, ly = (wy - ey) / u;
    eg.save();
    eg.beginPath(); eg.rect(0, 0, W, H); eg.arc(bx, by, br * fade + 0.001, 0, Math.PI * 2); eg.clip('evenodd');
    drawEyes(eg, { x: ex, y: ey, u, open: look.open, show: look.show, lx, ly, glow: 1 });
    eg.restore();
    return { W, H, eyes: [ex, ey, u], ball: [bx, by, br], watch: [wx, wy], look: [lx, ly] };
  }
  st.build = build; st.pose = pose; st.camera = cam; st.eyes = eyes;
  return st;
})();
const _p = V(0, 0, 0), _n = V(0, 0, 0), _u = V(0, 0, 0), _t = V(0, 0, 0);
if (DEBUG) renderer.info.autoReset = false;
function frame(nowMs) {
  if (!RENDER) {
    requestAnimationFrame(frame);
    frameBudget += Math.min(100, nowMs - lastFrameT); lastFrameT = nowMs;
    if (frameBudget < 1000 / 60 - 1.5) return;                       // не чаще 60 кадров/с, остаток переносим —
    frameBudget = Math.min(Math.max(0, frameBudget - 1000 / 60), 1000 / 60);   // на 90 Гц выходит ровно 60, а не 45
  }
  if (DEBUG) { window.__info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, progs: renderer.info.programs.length, tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries }; renderer.info.reset(); }
  const dt = RENDER ? (SIM.freeze ? 0 : SIM.dt) : Math.min(clock.getDelta(), 0.05), time = RENDER ? SIM.t : clock.elapsedTime;
  // сюжет не обгоняет зрителя: даже при резком свайпе идёт со своей скоростью
  if (!RENDER) {
    if (Math.abs(inertia) > 0.2) { push(inertia * dt * 60); inertia *= Math.exp(-dt * 3.2); } else inertia = 0;
    pT = Math.min(tgt, 1);
    const vmax = PP < CAR_END ? ((p > 0.38 && p < 0.84) ? 0.034 : 0.05) * CAR_END : 0.021;
    PP += clamp((pT - PP) * (1 - Math.exp(-dt * 2.4)), -vmax * dt * 1.6, vmax * dt);
    PP = Math.min(PP, holdPP());                                   // анимация не закончилась — дальше не едем
  }
  finalFrame(dt);
  p = clamp(PP / CAR_END); q = clamp((PP - CAR_END) / (1 - CAR_END));
  const wasPost = post; post = PP > CAR_END;
  if (wasPost && !post) Post.leave();
  // нырок в экран телефона: экран заливает всё его цветом, дальше — биржа
  veilEl.style.opacity = 0;   // затемнение на стыке убрано: камера ныряет в свечу и выходит из свечи
  const portrait = clamp((1 - camera.aspect) / 0.55);

  // подставка крутится, к старту машина встаёт ровно
  const settle = smooth(range(p, 0.085, 0.12));
  if (introDone) spin += (RENDER ? SIM.spinRate : 0.32) * dt * (1 - settle);
  if (window.__spin !== undefined) spin = window.__spin;
  if (settle <= 0) spinTarget = Math.ceil((spin + 0.9) / (Math.PI * 2)) * Math.PI * 2;   // цель фиксируем до начала остановки
  const yaw = lerp(spin, spinTarget, settle);
  carSpin.rotation.y = yaw; turn.rotation.y = yaw;
  Portal.update(started && p < 0.02);
  { const ey = yaw - Math.PI * 2 * Math.round(yaw / (Math.PI * 2)); carMats.forEach(m => { m.envMapRotation.y = ey; }); }

  // старт и движение по тоннелю
  const v = 16 * ease(range(p, 0.115, 0.22));
  travel += v * dt; if (p < 0.112) travel *= Math.exp(-dt * 3);
  if (Portal.on) wheelAng = -Portal.s / 0.345;                 // колёса катятся, пока Порше выезжает из часов (к концу — ровно 0)
  wheelAng -= v * dt / 0.345; wheels.forEach(w => w.rotation.z = wheelAng);
  stand.position.x = -travel; stand.visible = travel < 90;
  const [la, lb] = updateTunnel(travel, p);
  if (!flags.start && p > 0.104 && introDone) { flags.start = 1; head.flash = 1; startFx = 1; haptic('heavy'); }
  if (p < 0.09) flags.start = 0;
  startFx = Math.max(0, startFx - dt * 0.8);
  const shake = v / 16 * 0.006 + startFx * 0.01;

  // интро: часы → полночь → блик → свет за машиной
  if (started && !introDone) {
    introT = window.__introFreeze ?? (performance.now() - introStart) / 1000;
    Watch.set(introT);
    if (Masc.m) Masc.pose(introT);
    if (!flags.mid && introT >= 6) { flags.mid = 1; haptic('heavy'); }
    glareEl.style.opacity = 0;
    if ($('#skip')) $('#skip').style.opacity = introT < 7 ? '0.6' : '0';
    if (introT >= 8.9) { introDone = true; document.body.classList.remove('locked'); $('#skip') && $('#skip').remove(); glareEl.style.opacity = 0; }
  }
  const onWatch = started && !introDone && introT < CUT_T;

  // камера
  let fov;
  if (onWatch) {
    const orbit = orbitAt(introT, portrait);
    // после 00:00 — ныряем прямо в почерневший циферблат
    const push = ease(range(introT, 6.6, 7.45));
    const nrm = V(0, 0, 1).applyQuaternion(Watch.grp.quaternion);
    camera.up.set(0, 1, 0);
    camera.position.copy(orbit.lerp(W0.clone().addScaledVector(nrm, 0.018), push));
    camera.lookAt(W0);
    fov = lerp(30, 40, portrait);
    if (introT < 1 && Masc.m) Masc.camera(introT, portrait);
  } else if (post) {
    camera.up.set(0, 1, 0);
    Post.update(q, dt, time, portrait, camera);
  } else {
    const c = camCar(Math.min(p, 0.40), portrait);
    if (Portal.on) { const pc = Portal.cam(Portal.t, portrait); c.pos.copy(pc.pos); c.dir.copy(pc.dir); c.fov = pc.fov; }
    if (p > 0.40) { c.pos.copy(EYE); c.dir.copy(FWD); c.fov = eyeFov(portrait); }
    const bob = range(p, 0.42, 0.46) * (1 - range(p, 0.80, 0.84));
    c.pos.y += Math.sin(time * 1.7) * 0.002 * bob + Math.sin(time * 31) * shake * (p < 0.36 ? 1 : 0.15);
    c.pos.z += Math.sin(time * 1.1) * 0.0015 * bob + Math.cos(time * 27) * shake * (p < 0.36 ? 1 : 0.15);
    camera.up.set(0, 1, 0);
    if (p > 0.82) {
      // камера подлетает к экрану телефона
      phone.scr.updateMatrixWorld(true);
      phone.scr.getWorldPosition(_p); _n.set(0, 0, 1).transformDirection(phone.scr.matrixWorld); _u.set(0, 1, 0).transformDirection(phone.scr.matrixWorld);
      const e = ease(range(p, 0.82, 0.985)), dist = lerp(0.32, portrait > 0.5 ? 0.1 : 0.062, e);
      // в конце ныряем в последнюю зелёную свечу графика: она заполняет кадр, а на бирже камера выходит из такой же свечи
      const dv = ease(range(p, 0.93, 1.0));
      const cs = candleOnScreen();
      const aim = _p.clone().lerp(cs.pos, smooth(range(p, 0.9, 0.975)));
      const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
      const dFill = Math.min(cs.w / 2 / Math.tan(hf), cs.h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 0.8;
      const d2 = Math.exp(lerp(Math.log(dist), Math.log(dFill), dv));
      const pos = c.pos.clone().lerp(aim.clone().add(_n.clone().multiplyScalar(d2)), e);
      const tgt = c.pos.clone().add(c.dir).lerp(aim, e);
      camera.position.copy(pos); camera.up.copy(V(0, 1, 0).lerp(_u, e).normalize()); camera.lookAt(tgt);
    } else { camera.position.copy(c.pos); camera.lookAt(_t.copy(c.pos).add(c.dir)); }
    fov = c.fov;
  }
  if (!post && Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // ближняя плоскость: вплотную к свече на экране телефона и к свече биржи — меньше, в остальное время как обычно
  { const nearW = !post && p > 0.9 ? 0.0006 : post && q < 0.04 ? 0.004 : 0.01; if (camera.near !== nearW) { camera.near = nearW; camera.updateProjectionMatrix(); } }

  // свет
  const inside = p > 0.30, cab = range(p, 0.335, 0.39);
  const drive = range(p, 0.105, 0.16);
  if (onWatch) {
    key.position.copy(W0).add(V(0.12, 0.2, 0.25)); key.target.position.copy(W0); key.distance = 2; key.angle = 0.5; key.penumbra = 0.6; key.decay = 1.5;
    key.intensity = 0.35; rimA.intensity = rimB.intensity = 0; hemi.intensity = 0.18;
    if (introT < 1) { key.position.copy(Watch.grp.position).add(V(0.12, 0.2, 0.25)); key.target.position.copy(Watch.grp.position); key.distance = 2.6; }
  } else if (!post) {
    const hero = introDone ? 1 : range(introT, 7.7, 8.6);
    // герой: почти только контровой свет сзади; в тоннеле — лампы над машиной
    const hood = range(p, 0.28, 0.33) * (1 - range(p, 0.345, 0.4));   // камера над капотом: верхний свет уводим вперёд и гасим, чтобы его зеркальный блик в лаке не бил в камеру
    key.position.set(lerp(lerp(4, 0.3, drive), 4.5, hood), lerp(6, 5.6, drive), lerp(4, 0.4, drive)); key.target.position.set(0.4, 0.3, 0); key.distance = 40; key.angle = 0.6; key.penumbra = 0.7; key.decay = 1.6;
    key.intensity = lerp(9, 26 * lampsOn, drive) * hero * (1 - 0.95 * hood) * (1 - cab * 0.8);
    const sweep = x => Math.exp(-(x * x) / 10);
    // контровой свет — на высоте кузова: сверху он отражался в плоской панели крыши ярким белым квадратом
    rimA.position.set(lerp(-4.2, la, drive), lerp(0.95, TUN.h - 0.6, drive), lerp(-3.2, 0, drive)); rimA.distance = lerp(16, 9, drive);
    rimA.intensity = lerp(24, 16 * sweep(la) * lampsOn, drive) * hero;
    rimB.position.set(lb, TUN.h - 0.6, 0); rimB.distance = 9; rimB.intensity = 16 * sweep(lb) * lampsOn * drive;
    hemi.intensity = lerp(0.12, 0.22, drive);
    backGlow.material.opacity = (0.55 - drive * 0.3) * hero; backCore.material.opacity = (0.85 - drive * 0.4) * hero;
    carMats.forEach(m => m.envMapIntensity = lerp(lerp(0.35, 0.75, drive), 0.28, cab));
    // в тоннеле — бегущие отражения ламп на кузове и хроме рук
    const useT = drive > 0.5;
    if (useT !== envT) { envT = useT; [...carMats, M.chrome, M.joint].forEach(m => { m.envMap = useT ? ENV_T : ENV; }); }
    envRot += v * dt * 0.045;
    if (envT) [...carMats, M.chrome, M.joint].forEach(m => { m.envMapRotation.z = envRot; });
    const lm = window.__lm; if (lm) { key.intensity *= lm.k ?? 1; rimA.intensity *= lm.a ?? 1; rimB.intensity *= lm.b ?? 1; hemi.intensity *= lm.h ?? 1; carMats.forEach(m => m.envMapIntensity *= lm.e ?? 1); }
  }

  // фары: зажигаются на старте
  const lk = started && introDone ? clamp(drive * 3) : 0;
  if (!post) setLights(Math.max(head.flash, lk * (0.85 + Math.sin(time * 60) * 0.02 * head.flash)), lk);
  head.flash = Math.max(0, head.flash - dt * 1.2);

  // отражение в полу гасим, пока камера взлетает над капотом (иначе пол перед бампером «светится» снизу кадра)
  const mfade = range(p, 0.285, 0.325);
  if (mirror) mirror.visible = mirrorOK && (introDone || !!probe) && mfade < 1 && !post;
  if (mirrorOK) floor.material.opacity = lerp(0.86, 1, mfade);
  rig.visible = inside && !post;
  if (rig.visible) {
    const gt = gripTransform(HP.gAng);
    handL.pose(HP.lpose);
    aimArm(handL, gt.pos, gt.q, V(-0.24, -0.5, -0.12), V(-0.6, 0.6, 0.4));
    const up = ease(range(p, 0.43, 0.5));
    const tilt = ease(range(p, 0.5, 0.53));
    const wp = V(lerp(0.26, lerp(HP.rx, HP.rxP, portrait), up), lerp(-0.62, HP.ry, up), lerp(-0.28, HP.rz, up));
    const hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(lerp(-0.2, HP.rrx, up) + lerp(0.3, 0, tilt), Math.PI + lerp(0.6, HP.rry, up), lerp(0.5, HP.rrz, up)));
    handR.pose(HP.rpose);
    wp.add(V(0, PH_DROP, 0).applyQuaternion(hq));
    aimArm(handR, wp, hq, V(0.26, -0.62, -0.05), V(0.5, 0.2, -0.5));
    const on = range(p, 0.505, 0.525);
    st.unlock = ease(range(p, 0.545, 0.575));
    st.cnt = range(p, 0.58, 0.66);
    st.notif = range(p, 0.67, 0.69) * (1 - range(p, 0.79, 0.81));
    st.chart = range(p, 0.792, 0.82); st.grow = range(p, 0.81, 0.93);   // график дорастает до нырка в последнюю свечу
    phone.scrMat.color.setScalar(lerp(0, 0.92, on));
    Wallet.draw(st);
    Panels.update(p);
    if (!flags.notif && st.notif > 0.5) { flags.notif = 1; haptic('success'); }
    if (!flags.count && st.cnt > 0.02) { flags.count = 1; haptic('light'); }
    if (!flags.kaching && st.cnt >= 0.999) { flags.kaching = 1; haptic('success'); if (RENDER) SIM.flashT0 = time; else { const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); } }
  }

  // надписи: только слоган и стрелка «листай»
  vis(O.scroll, introDone ? (1 - range(p, 0.005, 0.03)) * (0.6 + 0.4 * Math.sin(time * 3)) : 0, 0);
  const sk = post ? 0 : Math.max(band(p, 0.70, 0.81), Slogan.playing ? Slogan.alpha : 0);   // пока слоган играет — он на экране целиком
  O.slogan.style.opacity = sk.toFixed(3);
  Slogan.update(dt, !post && p >= 0.70 && p < 0.81);
  // вспышки на стыках: часы → машина, телефон → биржа, монета → автомат, купюра → торт
  const fxAt = (id, cond, color, dur) => { if (cond && !fxSeen[id]) { fxSeen[id] = 1; TB.fire(color, dur, 0.85); } };
  // вспышки с лучами на стыках сцен убраны: переходы — сами по себе (часы → Порше, свеча, монета, купюра)
  if (PP < CAR_END * 0.9) { fxSeen.phone = 0; } if (q < 0.3) fxSeen.slot = 0; if (q < 0.63) fxSeen.cake = 0;
  TB.update(dt); Final.update(dt);

  // денежный дождь
  billMesh.visible = coinsOn || time < rainUntil;
  if (billMesh.visible) {
    const sp2 = 1 + burst * 2.2; burst = Math.max(0, burst - dt * 0.35);
    const RL = RENDER && window.__rainLoop;
    if (RL) RAINP.forEach((r, i) => {
      const u = r.u + RL.tau / RL.T, fr = u - Math.floor(u), on = !RL.intro || u >= 1, w = (k, o) => o + Math.PI * 2 * k * RL.tau / RL.T;
      const ph = w(r.m1, r.o1);
      dummy.position.set(r.x * (camera.aspect < 1 ? 0.55 : 1) + Math.sin(ph) * 0.25, r.top - fr * r.H, r.z);
      dummy.rotation.set(Math.sin(w(r.m2, r.o2)) * 1.1, w(1, r.o3), r.rz + Math.sin(ph) * 0.6);
      dummy.scale.setScalar(on ? 1 : 0); dummy.updateMatrix(); dummy.scale.setScalar(1); billMesh.setMatrixAt(i, dummy.matrix);
    });
    else billData.forEach((d, i) => {
      d.y -= d.vy * dt * sp2; d.ph += d.sp * dt;
      if (d.y < -2.6) { d.y = 2.6 + rand() * 1.2; d.x = (rand() - .5) * 3.4; }
      dummy.position.set(d.x * (camera.aspect < 1 ? 0.55 : 1) + Math.sin(d.ph) * 0.25, d.y, d.z);
      dummy.rotation.set(Math.sin(d.ph * 1.3) * 1.1, d.ph * 0.6, d.rz + Math.sin(d.ph) * 0.6); dummy.updateMatrix(); billMesh.setMatrixAt(i, dummy.matrix);
    });
    billMesh.instanceMatrix.needsUpdate = true;
  }

  window.__mascInfo = Masc.m && started && !introDone && !window.__skipDraw ? Masc.eyes(introT) : null;
  if (!(probe && probe.phase === 'base') && !window.__skipDraw) composer.render(dt);
  probeTick(nowMs);

  // адаптивное качество
  fpsT += dt; fpsN++;
  if (fpsT > 1.5) {
    const fps = fpsN / fpsT; fpsT = 0; fpsN = 0;
    if (DEBUG) { const f = $('#fps'); f.style.display = 'block'; f.textContent = `${fps.toFixed(0)}/${BASE.toFixed(0)} fps · tier ${tier} · dpr ${DPR}/${devicePixelRatio.toFixed(2)} · aa ${composer.renderTarget1.samples} · ${PROBE_LOG} · ${GPU.slice(0, 40)}`; }
    // во время показа: стабильно тормозит — на ступень ниже. Если ступень не помогла (браузер сам режет частоту
    // или упираемся не в видеокарту) — возвращаем качество и больше не трогаем
    if (introDone && !probe && !HQ && !TIER_Q && !rt.off) {
      if (rt.check) { if (--rt.check === 0 && fps < rt.fps * 1.15) { applyTier(rt.tier); rt.off = true; } }
      else if (fps < BASE * 0.68) { if (++slowStreak >= 2 && tier < Math.min(FLOOR, fps < BASE * 0.4 ? TIERS.length - 1 : 4)) { slowStreak = 0; rt.fps = fps; rt.tier = tier; applyTier(tier + 1); rt.check = 2; } }
      else slowStreak = 0;
    }
  }
}

// замер на заставке. Сначала — с какой частотой браузер вообще крутит кадры, ничего не рисуя (60, а в Telegram или
// энергосбережении бывает 30) — это потолок. Потом рисуем настоящую сцену (машина + отражение + блум) и опускаем качество,
// только если видеокарта не дотягивает до этого потолка. Если понижение не помогло — возвращаем: дело не в ней.
let BASE = 60, PROBE_LOG = '';
function startProbe() {
  if (HQ || TIER_Q || RENDER) return probeDone();
  probe = { phase: 'warm', t: performance.now() + 300, n: 0, t0: 0, last: 0, prevFps: 0, prevTier: -1 };
  $('#load').textContent = 'НАСТРОЙКА ГРАФИКИ…';
}
function probeTick(now) {
  if (!probe || now < probe.t) return;
  if (document.hidden || (probe.n && now - probe.last > 300)) probe.n = 0;   // свернули / подвисло — окно заново
  probe.last = now;
  if (probe.n++ === 0) { probe.t0 = now; return; }
  const span = now - probe.t0; if (span < (probe.phase === 'base' ? 500 : 800)) return;
  const fps = (probe.n - 1) / (span / 1000); probe.n = 0;
  if (probe.phase === 'warm') { probe.phase = 'base'; return; }                 // прогрев: текстуры уехали в видеокарту
  if (probe.phase === 'base') { BASE = Math.max(24, Math.min(60, fps)); probe.phase = 'measure'; PROBE_LOG = 'b' + BASE.toFixed(0); probe.t = now + 120; return; }
  PROBE_LOG += ` ${tier}:${fps.toFixed(0)}`;
  if (fps >= BASE * 0.9 || tier >= FLOOR) return probeDone();
  if (probe.prevFps && fps < probe.prevFps * 1.1) { applyTier(probe.prevTier); return probeDone(); }
  probe.prevFps = fps; probe.prevTier = tier;
  applyTier(Math.min(FLOOR, tier + (fps < BASE * 0.5 ? 2 : 1))); probe.t = now + 250;
}
function probeDone() { probe = null; if (RENDER) { window.__render.ready = true; return; } $('#load').textContent = 'ГОТОВО'; const b = $('#engine'); b.disabled = false; b.classList.add('ready'); }
function applyTier(i) {
  tier = Math.max(0, Math.min(TIERS.length - 1, i)); const t = TIERS[tier], aa = Math.min(t.aa, MSAA_MAX);
  DPR = Math.min(devicePixelRatio || 1, t.dpr);
  renderer.setPixelRatio(DPR); renderer.setSize(innerWidth, innerHeight, false);
  [composer.renderTarget1, composer.renderTarget2].forEach(r => { if (r.samples !== aa) { r.samples = aa; r.dispose(); } });
  composer.setPixelRatio(DPR); composer.setSize(innerWidth, innerHeight);
  bloom.enabled = t.bloom > 0; fitBloom(); Wallet.setScale(t.scr);
  if (mirror && mirrorOK) {
    if (t.mir > 0) { const r = mirror.getRenderTarget(); if (r.samples !== aa) { r.samples = aa; r.dispose(); } r.setSize(Math.round(innerWidth * DPR * t.mir), Math.round(innerHeight * DPR * t.mir)); }
    else { mirrorOK = false; mirror.visible = false; floor.material.opacity = 1; floor.material.transparent = false; }
  }
}

function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  const mk = TIERS[tier].mir; if (mirror && mirrorOK && mk > 0) mirror.getRenderTarget().setSize(Math.round(innerWidth * DPR * mk), Math.round(innerHeight * DPR * mk));
  fitBloom();
}
addEventListener('resize', resize);

/* ───────── вход: блокировка → кнопка ENGINE START ───────── */
const show = id => document.querySelectorAll('.g-screen').forEach(s => s.classList.toggle('on', s.id === id));
const TARGET = Q.includes('lockdemo') ? Date.now() + 10000 : new Date(CFG.BIRTHDAY).getTime();
const pad = n => String(n).padStart(2, '0');
function gate() {
  $('#lockTerm').textContent = `> пользователь: ${CFG.NAME.toUpperCase()}\n> статус: ещё ${CFG.AGE - 1}\n> до ${CFG.AGE} осталось:`;
  $('#stKicker').textContent = `${CFG.NAME.toUpperCase()} · ${CFG.AGE}`;
  if (CFG.LOCK && !PREVIEW && Date.now() < TARGET) {
    show('s-lock');
    const tick = () => {
      const d = TARGET - Date.now();
      if (d <= 0) { clearInterval(iv); haptic('heavy'); show('s-start'); return; }
      const s = Math.floor(d / 1000); $('#count').textContent = `${pad(Math.floor(s / 86400))}:${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
    };
    const iv = setInterval(tick, 250); tick();
  } else show('s-start');
}
gate();
Promise.all([loadCar(k => { $('#load').textContent = `ЗАГРУЗКА ${Math.round(k * 100)}%`; }).then(ok => ok && mirror ? loadReflCar() : false), Watch.load(CFG.WATCH || 'models/watch.glb')]).then(() => {
  if (RENDER) Masc.build();                  // маскот нужен только для запекания пролога
  Portal.build();                            // огромные часы, из которых выезжает Порше
  // прогрев шейдеров: всё, что когда-нибудь появится, компилируем заранее (для экрана, буфера блума и отражения)
  const wv = Watch.grp.visible, rv = rig.visible, mv = mirror && mirror.visible;
  const bv = billMesh.visible; billMesh.visible = true;
  Watch.grp.visible = true; rig.visible = true; if (mirror) mirror.visible = true; Post.showAll(true); Panels.show(true);
  renderer.setRenderTarget(composer.readBuffer); renderer.compile(scene, camera);
  if (mirror) { renderer.setRenderTarget(mirror.getRenderTarget()); renderer.compile(scene, mirror.camera); }
  renderer.setRenderTarget(null);
  Post.showAll(false); Panels.show(false); billMesh.visible = bv; Watch.grp.visible = wv; rig.visible = rv; if (mirror) mirror.visible = mv;
  startProbe();
});
$('#engine').onclick = () => {
  if (started) return;
  started = true; haptic('heavy');
  introStart = performance.now(); introT = 0;
  $('#gate').classList.add('gone');
  tgt = pT = PP = 0;
  setTimeout(() => $('#gate').remove(), 1400);
};
$('#skip').onclick = () => { if (!introDone) introStart = performance.now() - 7600; };
if (!RENDER) requestAnimationFrame(frame);
else {
  // запекание: без заставки и надписей; скрипт двигает время и сюжет, рисует кадр и снимает его
  document.body.classList.add('render');
  started = true; introT = 0; window.__introFreeze = 0;
  const SIMQ = [];
  window.__render = {
    ready: false,
    // таймеры страницы идут по времени симуляции (кадр снимается раз в ~2 с, а не 33 мс)
    simTimers() { window.setTimeout = (fn, ms = 0) => { SIMQ.push({ t: SIM.t + ms / 1000, fn }); return SIMQ.length; }; },
    setSpin(v) { spin = v; delete window.__spin; },
    // mode: 'hold' (сюжет стоит), 'drive' (зритель листает без остановки); freeze — время сцен стоит (петли)
    setTime(t) { SIM.t = t; },
    step({ intro = null, spin: spinSet = null, mode = 'drive', rain = false, freeze = false, spinRate = null, rainLoop = null, reveal = 1, revT = null } = {}) {
      window.__reveal = reveal; window.__revT = revT;
      if (intro !== null) window.__introFreeze = intro;
      if (spinSet !== null) window.__spin = spinSet; else delete window.__spin;
      if (spinRate !== null) SIM.spinRate = spinRate;
      SIM.freeze = freeze; window.__rainLoop = rainLoop;
      window.__hap = [];
      for (let i = SIMQ.length - 1; i >= 0; i--) if (SIMQ[i].t <= SIM.t + 1e-6) { const it = SIMQ.splice(i, 1)[0]; it.fn(); }
      tgt = mode === 'drive' ? Math.min(1, PP + LEAD) : PP;
      if (mode === 'drive') {
        const vmax = PP < CAR_END ? ((p > 0.38 && p < 0.84) ? 0.034 : 0.05) * CAR_END : 0.021;
        PP += clamp((tgt - PP) * (1 - Math.exp(-SIM.dt * 2.4)), -vmax * SIM.dt * 1.6, vmax * SIM.dt);
        PP = Math.min(PP, holdPP());
      }
      renderRain = rain;
      frame(0);
      const fu = SIM.flashT0 < 0 ? 1 : (SIM.t - SIM.flashT0);
      $('#flash').style.opacity = (fu < 0.12 ? fu / 0.12 : fu < 1 ? Math.pow(1 - (fu - 0.12) / 0.88, 2) : 0).toFixed(3);
      if (!freeze) SIM.t += SIM.dt;
      const bl = $('#blow');
      return { t: +SIM.t.toFixed(4), intro: introDone ? -1 : +introT.toFixed(3), PP: +PP.toFixed(6), p: +p.toFixed(5), q: +q.toFixed(5),
        hold: holdPP() < 1 - 1e-9, slogan: Slogan.playing, hap: window.__hap, blow: !!(bl && bl.classList.contains('on')), spin: +spin.toFixed(4), rainOn: billMesh.visible, masc: window.__mascInfo || null };
    },
    state: () => ({ PP, p, q, introDone, spin }),
  };
}
const ray = new THREE.Raycaster(); ray.layers.enableAll();
function pick(x, y) { ray.setFromCamera(new THREE.Vector2(x, y), camera); const h = ray.intersectObject(carSpin, true)[0]; if (!h) return null; const l = rig.worldToLocal(h.point.clone()); return [+l.x.toFixed(3), +l.y.toFixed(3), +l.z.toFixed(3), h.object.name.slice(0, 40)]; }
window.__THREE = THREE;
window.__dbg = { candleOnScreen, renderer, pick, HP, WHEEL, skipIntro: () => { introStart = performance.now() - 20000; }, setP: v => { pT = PP = p = v * CAR_END; }, go: v => { tgt = v; pT = PP = Math.min(v, 1); F = clamp((v - 1) / FIN_LEN); }, push, state: () => ({ PP, pT, p, q, tgt, F, hold: holdPP(), tier, DPR, aa: composer.renderTarget1.samples, mirror: mirrorOK }), applyTier: i => applyTier(i), Post, CAR_END, camera, scene, carSpin, rig, handL, handR, EYE, FWD, placeRig, phone, Watch, THREE };
