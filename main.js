import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ───────── утилиты ───────── */
const CFG = window.CFG;
const $ = s => document.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const range = (p, a, b) => clamp((p - a) / (b - a));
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
  try {
    if (TG && TG.HapticFeedback) { k === 'success' ? TG.HapticFeedback.notificationOccurred('success') : TG.HapticFeedback.impactOccurred(k || 'medium'); }
    else if (navigator.vibrate) navigator.vibrate(k === 'heavy' ? 50 : k === 'success' ? [30, 60, 30] : 15);
  } catch (e) {}
}

/* ───────── рендер ───────── */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let DPR = Math.min(devicePixelRatio || 1, IS_MOBILE ? 1.5 : 1.75);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.032);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 300);
scene.add(camera);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.4, 1.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());
let useBloom = true;

/* студийное окружение: полосы света → отражения на кузове и хроме */
function makeEnv() {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x030304);
  const strip = (w, h, d, x, y, z, k, col = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) }));
    m.position.set(x, y, z); env.add(m);
  };
  for (let i = -2; i <= 2; i++) strip(16, 0.12, 0.45, 0, 6, i * 1.7, 7);
  strip(0.2, 2.6, 12, -9, 2.4, 0, 2.2); strip(0.2, 2.6, 12, 9, 2.4, 0, 2.2);
  strip(12, 2.2, 0.2, 0, 2.2, -9, 1.2); strip(12, 2.2, 0.2, 0, 2.2, 9, 1.2);
  strip(14, 0.08, 0.08, 0, 0.7, -7, 5, 0xff2d55); strip(14, 0.08, 0.08, 0, 0.7, 7, 5, 0x3de1ff);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x080808 }));
  fl.rotation.x = -Math.PI / 2; env.add(fl);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(env, 0.015).texture; pm.dispose(); return t;
}
const ENV = makeEnv(); scene.environment = ENV;
const carMats = [];

/* свет */
scene.add(new THREE.HemisphereLight(0x8090a0, 0x050505, 0.35));
const key = new THREE.SpotLight(0xffffff, 90, 40, 0.55, 0.7, 1.6); key.position.set(2.5, 8, 3.5); key.target.position.set(0, 0.4, 0); scene.add(key, key.target);
const rimA = new THREE.PointLight(0xff2d55, 5, 12, 2); rimA.position.set(-4.5, 1.3, -4.5); scene.add(rimA);
const rimB = new THREE.PointLight(0x3de1ff, 5, 12, 2); rimB.position.set(4.5, 1.3, 4.5); scene.add(rimB);

/* пол: тёмный глянец + свечение под машиной */
const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.62, metalness: 0.0, envMap: ENV, envMapIntensity: 0.07 }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
function radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const pool = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,255,255,.10)'], [.5, 'rgba(255,255,255,.03)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
pool.rotation.x = -Math.PI / 2; pool.position.y = 0.002; scene.add(pool);

/* ночной город: небоскрёбы (Нью-Йорк + Дубай) + дымка огней на горизонте */
import('three/addons/utils/BufferGeometryUtils.js').then(({ mergeGeometries }) => {
  // фасад с окнами
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#04060a'; g.fillRect(0, 0, 256, 512);
  const warm = ['#ffd9a0', '#ffc27a', '#fff1d6'], cool = ['#bfe3ff', '#9fd0ff', '#e8f4ff'];
  for (let y = 8; y < 504; y += 16) for (let x = 6; x < 250; x += 12) {
    if (Math.random() < (y % 96 < 16 ? 0.05 : 0.27)) { g.fillStyle = (Math.random() < .7 ? warm : cool)[(Math.random() * 3) | 0]; g.globalAlpha = .35 + Math.random() * .65; g.fillRect(x, y, 7, 9); }
  }
  g.globalAlpha = 1; g.fillStyle = '#04060a'; g.fillRect(0, 0, 4, 4);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, fog: false, color: 0xd8d8d8 });
  const geos = [], tops = [];
  const R = (a, b) => a + Math.random() * (b - a);
  const box = (w, h, d, x, y0, z, ry) => {
    const b = new THREE.BoxGeometry(w, h, d); const uv = b.attributes.uv, n = b.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const top = Math.abs(n.getY(i)) > 0.5;
      if (top) uv.setXY(i, 0.005, 0.995);
      else { const side = Math.abs(n.getX(i)) > 0.5 ? d : w; uv.setXY(i, uv.getX(i) * side / 21, uv.getY(i) * h / 42); }
    }
    b.rotateY(ry); b.translate(x, y0 + h / 2, z); geos.push(b);
  };
  const tower = (x, z, h, w, steps) => {            // «Нью-Йорк»: ступенчатые уступы
    let y = -2, ww = w, ry = Math.random() * 3;
    for (let i = 0; i < steps; i++) { const hh = h / steps * (i ? 0.8 : 1.4); box(ww, hh, ww * R(.8, 1.1), x, y, z, ry); y += hh; ww *= R(.62, .8); }
    tops.push(V(x, y + 1, z));
  };
  const spire = (x, z, h) => {                       // «Дубай»: сверхвысокая игла
    let y = -2, r = 7, ry = Math.random() * 3;
    for (let i = 0; i < 9; i++) { const hh = h / 10; box(r * 2, hh, r * 1.4, x, y, z, ry + i * 0.35); y += hh; r *= 0.8; }
    const n = new THREE.CylinderGeometry(0.15, 0.9, h * 0.22, 8); n.translate(x, y + h * 0.11, z); geos.push(n);
    tops.push(V(x, y + h * 0.22, z));
  };
  for (let i = 0; i < 120; i++) {
    const a = Math.random() * Math.PI * 2, r = R(62, 150), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.random() < 0.6) tower(x, z, R(18, 70), R(7, 15), (Math.random() * 3 | 0) + 1);
    else box(R(8, 18), R(12, 38), R(8, 18), x, -2, z, Math.random() * 3);
  }
  spire(120, -26, 165); spire(104, 40, 118); spire(-80, 115, 110); tower(96, -2, 90, 16, 4); tower(-110, -55, 84, 15, 4); tower(30, -120, 95, 15, 4);
  const city = new THREE.Mesh(mergeGeometries(geos), mat); city.frustumCulled = false; scene.add(city);
  // красные огни на крышах
  const blink = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2030).multiplyScalar(3), fog: false }), tops.length);
  tops.forEach((t, i) => { dummy0.position.copy(t); dummy0.updateMatrix(); blink.setMatrixAt(i, dummy0.matrix); });
  scene.add(blink); window.__blink = blink;
});
const dummy0 = new THREE.Object3D();
(function haze() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256; const g = c.getContext('2d');
  const cols = ['#ff2d55', '#3de1ff', '#ffb347', '#ffffff', '#b26bff', '#ffd27a'];
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 2048, y = 150 + Math.random() * 90, r = 2 + Math.random() * 7;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, cols[(Math.random() * cols.length) | 0]); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = .2 + Math.random() * .5; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 2;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 30, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, transparent: true, fog: false, depthWrite: false, opacity: .8 }));
  m.position.y = 8; scene.add(m);
})();

/* ───────── машина ───────── */
const carRoot = new THREE.Group(); scene.add(carRoot);
const carSpin = new THREE.Group(); carRoot.add(carSpin);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(0,0,0,.92)'], [.55, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.006; shadow.scale.set(5.6, 2.9, 1); carSpin.add(shadow);
let carLoaded = false;

// фары: свечения + прожекторы
const head = { glow: [], spots: [], k: 0 };
function addHeadlights() {
  const tex = radialTex([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(220,235,255,.7)'], [1, 'rgba(0,0,0,0)']]);
  for (const z of [-0.62, 0.62]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xdde8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.position.set(1.98, 0.69, z * 1.06); s.scale.setScalar(0.34); carSpin.add(s); head.glow.push(s);
    const sp = new THREE.SpotLight(0xdde8ff, 0, 22, 0.32, 0.6, 1.2); sp.position.set(2.0, 0.7, z); sp.target.position.set(14, 0, z * 2.2);
    carSpin.add(sp, sp.target); head.spots.push(sp);
  }
}
addHeadlights();
function setHead(k) { head.k = k; head.glow.forEach(s => s.material.opacity = k); head.spots.forEach(s => s.intensity = 5 * k); }

function placeholderCar() {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x8a9096, metalness: 0.6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(4.5, 0.7, 1.9, 4, 0.25), paint); body.position.y = 0.6; g.add(body);
  const cab = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.55, 1.6, 4, 0.25), new THREE.MeshPhysicalMaterial({ color: 0x111111, metalness: .2, roughness: .05, transmission: 0, opacity: .6, transparent: true })); cab.position.set(-0.3, 1.15, 0); g.add(cab);
  const wm = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .6 });
  for (const [x, z] of [[1.4, .85], [1.4, -.85], [-1.4, .85], [-1.4, -.85]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .26, 28), wm); w.rotation.x = Math.PI / 2; w.position.set(x, .34, z); g.add(w); }
  return g;
}
function setupCar(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(V(0, 0, 0));
  if (size.z > size.x) obj.rotation.y = Math.PI / 2;
  obj.rotation.y += CFG.CAR.yaw || 0;
  obj.updateMatrixWorld(true); box.setFromObject(obj); box.getSize(size);
  obj.scale.multiplyScalar(4.53 / size.x);
  obj.updateMatrixWorld(true); box.setFromObject(obj);
  const c = box.getCenter(V(0, 0, 0));
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = true;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (!m) return;
      if (m.isMeshStandardMaterial) { m.envMap = ENV; m.envMapIntensity = 1.2; carMats.push(m); }
      if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.28; m.roughness = 0.03; m.metalness = 0; m.depthWrite = false; }
    });
  });
  carSpin.add(obj);
}
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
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
  return { root, wrist, pose };
}

/* ───────── телефон и кошелёк ───────── */
function roundedPlane(w, h, r) {
  const sh = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r);
  sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h); sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(sh, 8); const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x) / w, (p.getY(i) - y) / h);
  return g;
}

const Wallet = (() => {
  const W = 540, H = 1170; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const F = '"Helvetica Neue",Helvetica,Arial,sans-serif';
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const money = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const TOK = [
    { s: 'BTC', n: 'Bitcoin', a: '1.19 BTC', v: 119000, c: '#f7931a', i: '₿' },
    { s: 'ETH', n: 'Ethereum', a: '19.00 ETH', v: 61006.12, c: '#7b8cff', i: 'Ξ' },
    { s: 'USDT', n: 'Tether', a: '39 000 USDT', v: 39000, c: '#26a17b', i: '₮' },
  ];
  let last = '';
  function status(dark) {
    g.fillStyle = '#fff'; g.font = `600 26px ${F}`; g.textBaseline = 'middle'; g.fillText('00:00', 44, 42);
    rr(W - 92, 30, 44, 22, 6); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.stroke(); rr(W - 89, 33, 34, 16, 4); g.fillStyle = '#fff'; g.fill(); g.fillRect(W - 46, 37, 3, 8);
    for (let i = 0; i < 4; i++) g.fillRect(W - 150 + i * 9, 50 - (i + 1) * 5, 6, (i + 1) * 5);
    rr(W / 2 - 62, 18, 124, 36, 18); g.fillStyle = '#000'; g.fill();
  }
  function lock(k) {
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#2a0008'); gr.addColorStop(.5, '#0a0a12'); gr.addColorStop(1, '#001a22');
    g.fillStyle = gr; g.fillRect(0, 0, W, H); status();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.textAlign = 'center';
    g.font = `500 30px ${F}`; g.fillText('воскресенье, 6 декабря', W / 2, 190);
    g.font = `200 190px ${F}`; g.fillText('00:00', W / 2, 330);
    g.font = `400 26px ${F}`; g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText('Смахните вверх, чтобы открыть', W / 2, H - 90);
    rr(W / 2 - 70, H - 40, 140, 8, 4); g.fillStyle = '#fff'; g.fill(); g.textAlign = 'left';
  }
  function wallet(cnt, notif, t) {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0b0e16'); gr.addColorStop(1, '#05060a');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * .8, 160, 0, W * .8, 160, 420); glow.addColorStop(0, 'rgba(46,229,157,.16)'); glow.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    status();
    g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `800 30px ${F}`; g.fillText(CFG.WALLET, 44, 118);
    g.beginPath(); g.arc(W - 70, 118, 26, 0, 7); g.fillStyle = '#1c2233'; g.fill(); g.fillStyle = '#e9c46a'; g.font = `800 22px ${F}`; g.textAlign = 'center'; g.fillText(String(CFG.AGE), W - 70, 119); g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `500 26px ${F}`; g.fillText('Общий баланс', 44, 210);
    const val = CFG.BALANCE * easeOut(cnt);
    let txt = money(val);
    if (cnt > 0 && cnt < 1) { const d = [...txt]; for (let i = d.length - 1, n = 0; i >= 0 && n < 3; i--) if (/\d/.test(d[i])) { d[i] = String((Math.random() * 10) | 0); n++; } txt = d.join(''); }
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
  function draw(st) {
    const key = [st.mode, st.cnt.toFixed(3), st.notif.toFixed(3), st.unlock.toFixed(3)].join('|');
    if (key === last && !(st.cnt > 0 && st.cnt < 1)) return;
    last = key;
    g.clearRect(0, 0, W, H);
    if (st.unlock < 1) { lock(); }
    if (st.unlock > 0) { g.save(); g.globalAlpha = st.unlock; g.translate(0, (1 - easeOut(st.unlock)) * 120); wallet(st.cnt, st.notif); g.restore(); }
    tex.needsUpdate = true;
  }
  return { tex, draw };
})();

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
  const light = new THREE.PointLight(0xa8c8ff, 0, 0.9, 2); light.position.set(0, 0, 0.05); grp.add(light);
  return { grp, scrMat, light };
}

/* ───────── водительское место: руки, руль, телефон ───────── */
const EYE = V(-0.36, 1.08, -0.38);          // глаза водителя (уточняется под модель)
const FWD = V(1, -0.17, 0).normalize();
const rig = new THREE.Group(); scene.add(rig);
const WHEEL = { c: V(0.041, -0.196, -0.633), r: 0.172 };   // руль в координатах водителя (найден лучом)
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
function aimArm(hand, wristPos, handQ, elbow, outward) {
  const d = elbow.clone().sub(wristPos).normalize();           // запястье → локоть
  const yl = d.clone().negate();
  let zl = outward.clone().sub(yl.clone().multiplyScalar(outward.dot(yl))).normalize();
  const xl = new THREE.Vector3().crossVectors(yl, zl).normalize(); zl = new THREE.Vector3().crossVectors(xl, yl).normalize();
  _m.makeBasis(xl, yl, zl); hand.root.quaternion.setFromRotationMatrix(_m); hand.root.position.copy(wristPos);
  hand.wrist.quaternion.copy(_q.copy(hand.root.quaternion).invert().multiply(handQ));
}
function gripTransform(angDeg) {
  const a = THREE.MathUtils.degToRad(angDeg);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0)));
  const qq = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), a - Math.PI).multiply(q)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(HP.gx, HP.gy, HP.gz)));
  const rim = V(WHEEL.c.x + WHEEL.r * Math.cos(a), WHEEL.c.y + WHEEL.r * Math.sin(a), WHEEL.c.z);
  return { pos: rim.sub(V(0, HP.gOff, -0.024).applyQuaternion(qq)), q: qq };
}
const HP = {
  gAng: 152, gOff: 0.104, gx: 0.0, gy: 0.0, gz: 0.0,
  lpose: { c: [1.45, 1.35, 1.0], f: [[1.4, 1.3, 1.0], [1.45, 1.35, 1.0], [1.5, 1.35, 1.0], [1.55, 1.4, 1.0]], tz: 0.35, tx: -0.9, t: [0.15, 0.3, 0.25], wx: 0 },
  rx: 0.07, rxP: 0.035, ry: -0.2, rz: -0.34, rrx: 0.18, rry: 0.12, rrz: -0.06,
  rpose: { c: [0.06, 0.04, 0.02], f: [[0.08, 0.05, 0.02], [0.06, 0.04, 0.02], [0.08, 0.05, 0.02], [0.12, 0.08, 0.05]], tz: 0.18, tx: -1.05, ty: 0.3, t: [0.35, 0.55, 0.4], wx: 0.02 },
};
function placeRig() { rig.position.copy(EYE); rig.lookAt(EYE.clone().sub(FWD)); }
placeRig();
const handL = robotHand(false), handR = robotHand(true);
rig.add(handL.root, handR.root);
const phone = makePhone();
handR.wrist.add(phone.grp);
phone.grp.position.set(0.004, 0.132, -0.022);
phone.grp.rotation.set(0, Math.PI, 0);
const dash = new THREE.PointLight(0xffb070, 0, 1.2, 2); dash.position.set(0.25, 0.05, -0.2);
rig.visible = false;

/* ───────── монеты для финала ───────── */
const COINS = 36, BILLS = 64;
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
const billMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.175, 6, 1), new THREE.MeshStandardMaterial({ map: billTex(), side: THREE.DoubleSide, roughness: 0.75, metalness: 0, envMap: ENV, envMapIntensity: 0.5, emissive: 0x0b2a18, emissiveIntensity: 0.4 }), BILLS);
billMesh.frustumCulled = false; camera.add(billMesh); billMesh.visible = false;
const billData = Array.from({ length: BILLS }, () => ({ x: (Math.random() - .5) * 3.4, y: 2.4 + Math.random() * 7, z: -2.8 - Math.random() * 2.6, vy: .35 + Math.random() * .45, ph: Math.random() * 6.28, sp: 1 + Math.random() * 2, rz: Math.random() * 6 }));
let burst = 0;
const coinMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.016, 32), new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.22, envMapIntensity: 1.8 }), COINS);
coinMesh.frustumCulled = false; camera.add(coinMesh); coinMesh.visible = false;
const coinData = Array.from({ length: COINS }, () => ({ x: (Math.random() - .5) * 3.2, y: 2.4 + Math.random() * 6, z: -3.2 - Math.random() * 2.5, vy: .6 + Math.random() * .9, rx: Math.random() * 6, ry: Math.random() * 6, vr: 1 + Math.random() * 3 }));
const dummy = new THREE.Object3D();
let coinsOn = false;

/* ───────── камера по сюжету ───────── */
const K = [
  { p: 0.00, pos: [6.4, 2.0, 6.2], tgt: [0, 0.55, 0], fov: 38, ext: 1 },
  { p: 0.09, pos: [6.0, 1.6, 5.2], tgt: [0, 0.55, 0], fov: 38, ext: 1 },
  { p: 0.18, pos: [5.6, 1.15, -3.4], tgt: [0.3, 0.55, 0], fov: 38, ext: 1 },
  { p: 0.27, pos: [0.6, 1.35, -3.9], tgt: [-0.2, 0.95, -0.4], fov: 40, ext: 1 },
  { p: 0.34, pos: [-0.25, 1.14, -1.2], tgt: [-0.25, 1.06, -0.2], fov: 48 },
  { p: 0.40, pos: 'eye', tgt: 'fwd', fov: 62 },
  { p: 0.80, pos: 'eye', tgt: 'fwd', fov: 62 },
  { p: 0.835, pos: [-0.3, 1.16, -1.35], tgt: [1.2, 0.95, -0.2], fov: 50 },
  { p: 0.88, pos: [-2.6, 2.4, -4.8], tgt: [0, 0.6, 0], fov: 44, ext: 1 },
  { p: 0.93, pos: [-5.5, 7.5, -5.5], tgt: [0, 0.4, 0], fov: 44 },
  { p: 1.00, pos: [-9, 19, -9], tgt: [0, 0, 0], fov: 44 },
];
function resolveKey(k, portrait) {
  const P = v => v === 'eye' ? EYE.clone() : v === 'up' ? EYE.clone().add(V(0, 0.8, 0)) : V(...v);
  const T = v => v === 'fwd' ? EYE.clone().add(FWD.clone().multiplyScalar(3)) : v === 'fwd2' ? EYE.clone().add(V(3, 0.3, 0)) : V(...v);
  const pos = P(k.pos), tgt = T(k.tgt);
  let fov = k.fov;
  if (k.ext) { const d = pos.clone().sub(tgt).multiplyScalar(lerp(1, 1.75, portrait)); pos.copy(tgt).add(d); fov = lerp(fov, fov + 10, portrait); }
  else if (k.pos === 'eye') fov = lerp(fov, 74, portrait);
  return { pos, tgt, fov };
}
const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
const crV = (a, b, c, d, t) => V(cr(a.x, b.x, c.x, d.x, t), cr(a.y, b.y, c.y, d.y, t), cr(a.z, b.z, c.z, d.z, t));
function camAt(p, portrait) {
  const R = K.map(k => resolveKey(k, portrait));
  let i = 0; while (i < K.length - 2 && p > K[i + 1].p) i++;
  const t = smooth(clamp((p - K[i].p) / (K[i + 1].p - K[i].p)));
  const a = R[Math.max(0, i - 1)], b = R[i], c = R[i + 1], d = R[Math.min(R.length - 1, i + 2)];
  return { pos: crV(a.pos, b.pos, c.pos, d.pos, t), tgt: crV(a.tgt, b.tgt, c.tgt, d.tgt, t), fov: lerp(b.fov, c.fov, t) };
}

/* ───────── звук мотора (синтез, без файлов) ───────── */
const Engine = (() => {
  let ctx = null, master, o1, o2, lfo, filt, nf, rpm = 0, t0 = 0, on = true, started = false;
  function curve(k) { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x); } return c; }
  function start() {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      const sh = ctx.createWaveShaper(); sh.curve = curve(3.5); sh.oversample = '2x';
      filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 1.4;
      const out = ctx.createGain(); out.gain.value = 0.55;
      o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o2 = ctx.createOscillator(); o2.type = 'square';
      const g1 = ctx.createGain(); g1.gain.value = .55; const g2 = ctx.createGain(); g2.gain.value = .3;
      o1.connect(g1).connect(sh); o2.connect(g2).connect(sh);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true; nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.Q.value = .9;
      const ng = ctx.createGain(); ng.gain.value = .35; ns.connect(nf).connect(ng).connect(sh);
      lfo = ctx.createOscillator(); lfo.type = 'sine'; const lg = ctx.createGain(); lg.gain.value = .3; lfo.connect(lg).connect(out.gain);
      sh.connect(filt).connect(out).connect(master);
      o1.start(); o2.start(); ns.start(); lfo.start();
      t0 = ctx.currentTime; started = true;
      master.gain.setTargetAtTime(0.42, t0, 0.05);
      $('#snd').style.display = 'block';
    } catch (e) { started = false; }
  }
  function update(target) {
    if (!started) return;
    const t = ctx.currentTime - t0;
    let r;
    if (t < 0.75) r = 230 + Math.sin(t * 38) * 70;              // стартер
    else if (t < 1.05) r = lerp(300, 3400, (t - .75) / .3);      // схватил
    else if (t < 2.6) r = lerp(3400, 950, easeOut((t - 1.05) / 1.55));
    else r = target;
    rpm += (r - rpm) * (t < 2.6 ? 0.5 : 0.08);
    const f = rpm / 60 * 3;
    const now = ctx.currentTime;
    o1.frequency.setTargetAtTime(f, now, 0.02); o2.frequency.setTargetAtTime(f / 2, now, 0.02);
    lfo.frequency.setTargetAtTime(Math.max(4, f / 3), now, 0.02);
    filt.frequency.setTargetAtTime(260 + rpm * 0.32, now, 0.03);
    nf.frequency.setTargetAtTime(120 + rpm * 0.08, now, 0.05);
  }
  function toggle() { if (!started) return; on = !on; master.gain.setTargetAtTime(on ? 0.42 : 0, ctx.currentTime, 0.1); $('#snd').textContent = on ? '♪ ЗВУК: ВКЛ' : '♪ ЗВУК: ВЫКЛ'; }
  function fade(k) { if (started && on) master.gain.setTargetAtTime(0.42 * k, ctx.currentTime, 0.2); }
  return { start, update, toggle, fade, get rpm() { return rpm; } };
})();
$('#snd').onclick = Engine.toggle;

/* ───────── надписи ───────── */
const O = { hero: $('#o-hero'), scroll: $('#o-scroll'), s0: $('#o-sub0'), s1: $('#o-sub1'), s2: $('#o-sub2'), s3: $('#o-sub3'), s4: $('#o-sub4'), slogan: $('#o-slogan') };
$('#heroName').textContent = CFG.NAME; $('#heroAge').textContent = CFG.AGE;
O.s0.textContent = CFG.SUBS[0]; O.s1.textContent = CFG.SUBS[1]; O.s2.textContent = CFG.SUBS[2]; O.s3.textContent = CFG.SUBS[3]; O.s4.textContent = CFG.SUBS[4];
const wrapChars = (el, t) => { el.innerHTML = t.split(' ').map(w => `<span class="w" style="white-space:nowrap;display:inline-block;opacity:1;transform:none;filter:none">${[...w].map(ch => `<span class="c">${ch.replace(/</g, '&lt;')}</span>`).join('')}</span>`).join(' '); return [...el.querySelectorAll('span.c')]; };
const sl1 = wrapChars($('#sl1'), CFG.SLOGAN_1), sl2 = wrapChars($('#sl2'), CFG.SLOGAN_2);
$('#fName').textContent = CFG.NAME; $('#fAge').textContent = `${CFG.AGE} лет`;
$('#fSign').textContent = CFG.SIGN; $('#credits').innerHTML = CFG.CREDITS;
const vis = (el, k, dy = 10) => { el.style.opacity = k.toFixed(3); el.style.transform = `translateY(${((1 - k) * dy).toFixed(1)}px)` + (el === O.slogan ? ' translateY(-50%)' : ''); };
const band = (p, a, b, f = 0.025) => Math.min(range(p, a, a + f), 1 - range(p, b - f, b));

/* ───────── управление: скролл и перетаскивание машины ───────── */
const track = $('#track');
let pT = 0, p = 0, lastScroll = scrollY, scrollVel = 0;
function readScroll() { const max = track.offsetHeight - innerHeight; pT = clamp(scrollY / Math.max(1, max)); }
addEventListener('scroll', readScroll, { passive: true });
let spin = 0, spinVel = 0.35, drag = null;
canvas.addEventListener('pointerdown', e => { if (p < 0.1) drag = { x: e.clientX }; });
addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; spin += dx * 0.008; spinVel = dx * 0.4; });
addEventListener('pointerup', () => { drag = null; });

/* ───────── финал ───────── */
let typed = false;
new IntersectionObserver(es => es.forEach(e => {
  coinsOn = e.isIntersecting;
  if (e.isIntersecting && !typed) {
    typed = true; haptic('success');
    const el = $('#fTxt'), txt = CFG.GREETING; let i = 0;
    (function step() { el.textContent = txt.slice(0, ++i); if (i < txt.length) setTimeout(step, txt[i - 1] === '\n' ? 260 : 26); })();
  }
}), { threshold: 0.25 }).observe($('#final'));
$('#again').onclick = () => { scrollTo({ top: 0, behavior: 'smooth' }); };
$('#pen').onclick = () => {
  const b = $('#pen'); if (b.dataset.done) return; b.dataset.done = 1;
  burst = 1; haptic('success'); Engine.rev && Engine.rev();
  b.textContent = 'СДЕЛКА ЗАКРЫТА ✓'; b.classList.add('done');
  const r = $('#penRes'); r.textContent = CFG.PEN_RESULT; r.style.opacity = 1;
};

/* ───────── главный цикл ───────── */
let started = false, clock = new THREE.Clock(), fpsT = 0, fpsN = 0, slowStreak = 0, flags = {};
const st = { mode: 'lock', cnt: 0, notif: 0, unlock: 0 };
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  p += (pT - p) * (1 - Math.exp(-dt * 3.2));
  const portrait = clamp((1 - camera.aspect) / 0.55);

  // вращение в начале и плавная остановка
  const settle = smooth(range(p, 0.07, 0.16));
  if (!drag) { spin += spinVel * dt * (1 - settle); spinVel += (0.35 - spinVel) * dt * 1.5; }
  const target = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
  carSpin.rotation.y = lerp(spin, target, settle);

  // камера
  const c = camAt(p, portrait);
  const bob = range(p, 0.42, 0.46) * (1 - range(p, 0.78, 0.82));
  c.pos.y += Math.sin(time * 1.7) * 0.002 * bob; c.pos.z += Math.sin(time * 1.1) * 0.0015 * bob;
  camera.position.copy(c.pos); camera.lookAt(c.tgt);
  if (Math.abs(camera.fov - c.fov) > 0.01) { camera.fov = c.fov; camera.updateProjectionMatrix(); }

  // фары
  if (started) setHead(Math.max(head.flash || 0, 0.85 + Math.sin(time * 60) * 0.02 * (head.flash || 0)));
  if (head.flash) head.flash = Math.max(0, head.flash - dt * 1.2);

  // салон
  const inside = p > 0.35 && p < 0.84;
  if (!inside) { key.intensity = 90; rimA.intensity = rimB.intensity = 5; }
  rig.visible = inside;
  if (inside) {
    // левая рука на руле
    const gt = gripTransform(HP.gAng);
    handL.pose(HP.lpose);
    aimArm(handL, gt.pos, gt.q, V(-0.24, -0.5, -0.12), V(-0.6, 0.6, 0.4));
    // правая рука поднимает телефон
    const up = ease(range(p, 0.43, 0.5));
    const tilt = ease(range(p, 0.5, 0.53));
    const wp = V(lerp(0.26, lerp(HP.rx, HP.rxP, portrait), up), lerp(-0.62, HP.ry, up), lerp(-0.28, HP.rz, up));
    const hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(lerp(-0.2, HP.rrx, up) + lerp(0.3, 0, tilt), Math.PI + lerp(0.6, HP.rry, up), lerp(0.5, HP.rrz, up)));
    handR.pose(HP.rpose);
    aimArm(handR, wp, hq, V(0.26, -0.62, -0.05), V(0.5, 0.2, -0.5));
    // экран
    const on = range(p, 0.505, 0.525);
    st.unlock = ease(range(p, 0.545, 0.575));
    st.cnt = range(p, 0.58, 0.66);
    st.notif = range(p, 0.67, 0.69);
    phone.scrMat.color.setScalar(lerp(0, 0.92, on));
    phone.light.intensity = on * 0.03;
    dash.intensity = 0.06 * range(p, 0.38, 0.44);
    const ins = range(p, 0.33, 0.40) * (1 - range(p, 0.80, 0.86)); carMats.forEach(m => m.envMapIntensity = lerp(1.2, 0.28, ins));
    key.intensity = lerp(90, 6, ins); rimA.intensity = rimB.intensity = lerp(5, 0.6, ins);
    Wallet.draw(st);
    if (!flags.notif && st.notif > 0.5) { flags.notif = 1; haptic('success'); }
    if (!flags.count && st.cnt > 0.02) { flags.count = 1; haptic('light'); }
  }

  // звук: обороты от скорости прокрутки
  const sv = Math.abs(scrollY - lastScroll) / Math.max(dt, 0.001); lastScroll = scrollY;
  scrollVel += (sv - scrollVel) * 0.1;
  Engine.update(950 + Math.min(5200, scrollVel * 2.2));
  Engine.fade(1 - range(p, 0.92, 1) * 0.7);

  // надписи
  vis(O.hero, started ? 1 - range(p, 0.04, 0.09) : 0);
  vis(O.scroll, started ? (1 - range(p, 0.005, 0.03)) * (0.6 + 0.4 * Math.sin(time * 3)) : 0, 0);
  vis(O.s0, band(p, 0.13, 0.24));
  vis(O.s1, band(p, 0.26, 0.36));
  vis(O.s2, band(p, 0.85, 0.93));
  vis(O.s3, band(p, 0.395, 0.465));
  vis(O.s4, band(p, 0.47, 0.535));
  const sp = range(p, 0.70, 0.76), sk = band(p, 0.70, 0.82);
  O.slogan.style.opacity = sk.toFixed(3);
  sl1.forEach((s, i) => s.classList.toggle('in', sp * 1.15 * (sl1.length + sl2.length) > i));
  sl2.forEach((s, i) => s.classList.toggle('in', sp * 1.15 * (sl1.length + sl2.length) > sl1.length + i + 2));
  if (!flags.slogan && sp > 0.6) { flags.slogan = 1; haptic('heavy'); }

  if (window.__blink) window.__blink.material.color.setRGB(3 * (0.35 + 0.65 * (Math.sin(time * 2.2) > 0.6)), 0.2, 0.3);
  // монеты
  billMesh.visible = coinsOn || p > 0.97; coinMesh.visible = false;
  if (billMesh.visible) {
    const sp = 1 + burst * 2.2; burst = Math.max(0, burst - dt * 0.35);
    billData.forEach((d, i) => {
      d.y -= d.vy * dt * sp; d.ph += d.sp * dt;
      if (d.y < -2.6) { d.y = 2.6 + Math.random() * 1.2; d.x = (Math.random() - .5) * 3.4; }
      dummy.position.set(d.x * (camera.aspect < 1 ? 0.55 : 1) + Math.sin(d.ph) * 0.25, d.y, d.z);
      dummy.rotation.set(Math.sin(d.ph * 1.3) * 1.1, d.ph * 0.6, d.rz + Math.sin(d.ph) * 0.6); dummy.updateMatrix(); billMesh.setMatrixAt(i, dummy.matrix);
    });
    billMesh.instanceMatrix.needsUpdate = true;
  }
  if (coinMesh.visible) {
    coinData.forEach((d, i) => {
      d.y -= d.vy * dt; d.rx += d.vr * dt; d.ry += d.vr * 0.7 * dt;
      if (d.y < -2.6) { d.y = 2.6 + Math.random() * 1.5; d.x = (Math.random() - .5) * 3.2; }
      dummy.position.set(d.x * (camera.aspect < 1 ? 0.6 : 1), d.y, d.z); dummy.rotation.set(d.rx, d.ry, 0); dummy.updateMatrix(); coinMesh.setMatrixAt(i, dummy.matrix);
    });
    coinMesh.instanceMatrix.needsUpdate = true;
  }

  if (useBloom) composer.render(dt); else renderer.render(scene, camera);

  // адаптивное качество
  fpsT += dt; fpsN++;
  if (fpsT > 2) {
    const fps = fpsN / fpsT; fpsT = 0; fpsN = 0;
    if (DEBUG) { const f = $('#fps'); f.style.display = 'block'; f.textContent = `${fps.toFixed(0)} fps · dpr ${DPR} · bloom ${useBloom} · p ${p.toFixed(3)}`; }
    if (started && fps < 32) { slowStreak++; if (slowStreak >= 2) { slowStreak = 0; if (useBloom) useBloom = false; else if (DPR > 1) { DPR = Math.max(1, DPR - 0.25); renderer.setPixelRatio(DPR); composer.setPixelRatio(DPR); } } } else slowStreak = 0;
  }
}

function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  readScroll();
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
loadCar(k => { $('#load').textContent = `ЗАГРУЗКА ${Math.round(k * 100)}%`; }).then(() => {
  renderer.compile(scene, camera);
  $('#load').textContent = 'ГОТОВО';
  const b = $('#engine'); b.disabled = false; b.classList.add('ready');
});
$('#engine').onclick = () => {
  if (started) return;
  started = true; Engine.start(); haptic('heavy');
  head.flash = 1;
  $('#gate').classList.add('gone'); document.body.classList.remove('locked');
  scrollTo(0, 0); readScroll();
  setTimeout(() => $('#gate').remove(), 1400);
};
requestAnimationFrame(frame);
const ray = new THREE.Raycaster();
function pick(x, y) { ray.setFromCamera(new THREE.Vector2(x, y), camera); const h = ray.intersectObject(carSpin, true)[0]; if (!h) return null; const l = rig.worldToLocal(h.point.clone()); return [+l.x.toFixed(3), +l.y.toFixed(3), +l.z.toFixed(3), h.object.name.slice(0, 40)]; }
window.__dbg = { pick, HP, setP: v => { pT = p = v; }, camera, scene, carSpin, rig, handL, handR, EYE, FWD, placeRig, phone };
