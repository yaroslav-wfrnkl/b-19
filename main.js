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
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { createPost } from './scenes.js';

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
camera.layers.enable(1);
scene.add(camera);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.4, 1.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());
let useBloom = true;
function fitBloom() { bloom.setSize(Math.round(innerWidth * renderer.getPixelRatio() * 0.5), Math.round(innerHeight * renderer.getPixelRatio() * 0.5)); }
fitBloom();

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
const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 0.62, metalness: 0.0, envMap: ENV, envMapIntensity: 0.07, transparent: true, opacity: 0.86 }));
floor.rotation.x = -Math.PI / 2; scene.add(floor); floor.layers.set(1);
function radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const pool = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,255,255,.10)'], [.5, 'rgba(255,255,255,.03)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
pool.rotation.x = -Math.PI / 2; pool.position.y = 0.002; scene.add(pool); pool.layers.set(1);

/* студия: световые панели, зеркальный пол, хромированная «19» */
const bars = [];
for (let i = 0; i < 5; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(8, 0.05, 0.2), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
  m.position.set(0, 4.2, (i - 2) * 0.8); scene.add(m); bars.push({ m, k: 0 });
}
let reveal = 0;
const _floorFix = () => { if (!mirror) { floor.material.transparent = false; floor.material.opacity = 1; } };
const LOWQ = IS_MOBILE && (navigator.hardwareConcurrency || 4) <= 4;
let mirror = null, mirrorOK = !LOWQ;
if (mirrorOK) {
  mirror = new Reflector(new THREE.CircleGeometry(40, 64), { textureWidth: Math.round(innerWidth * DPR * 0.36), textureHeight: Math.round(innerHeight * DPR * 0.36), color: 0x8c8c8c, clipBias: 0.003 });
  mirror.camera.layers.set(0); mirror.camera.layers.enable(2);
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.003; scene.add(mirror);
}
_floorFix();
let monument = null;
let FONT = null;
new FontLoader().load('lib/fonts/helvetiker_19.json', font => {
  FONT = font;
  const g = new TextGeometry(String(CFG.AGE), { font, size: 3.1, depth: 0.5, curveSegments: 10, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 4 });
  g.computeBoundingBox(); const bb = g.boundingBox; g.translate(-(bb.max.x + bb.min.x) / 2, -bb.min.y, -(bb.max.z + bb.min.z) / 2);
  monument = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.16, envMap: ENV, envMapIntensity: 0 }));
  monument.position.set(-5.2, 0, -5.2); monument.rotation.y = Math.PI / 4; scene.add(monument);
});

/* ───────── машина ───────── */
const carRoot = new THREE.Group(); scene.add(carRoot);
const carSpin = new THREE.Group(); carRoot.add(carSpin);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(0,0,0,.92)'], [.55, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.006; shadow.scale.set(5.6, 2.9, 1); carSpin.add(shadow);
let carLoaded = false;

// фары: свечения + прожекторы
const head = { glow: [], spots: [], k: 0 };
const beamTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  for (let x = 0; x < 256; x++) { const t = x / 255, w = 10 + t * 54, a = Math.pow(1 - t, 1.6) * 0.9; const gr = g.createLinearGradient(0, 64 - w, 0, 64 + w); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x, 64 - w, 1, w * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
function addHeadlights() {
  const tex = radialTex([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(220,235,255,.7)'], [1, 'rgba(0,0,0,0)']]);
  for (const z of [-0.62, 0.62]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xdde8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.position.set(1.98, 0.69, z * 1.06); s.scale.setScalar(0.34); carSpin.add(s); head.glow.push(s);
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.6), new THREE.MeshBasicMaterial({ map: beamTex, color: 0xdde8ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.rotation.x = -Math.PI / 2; beam.rotation.z = -z * 0.12; beam.position.set(2.15 + 3.5, 0.012, z * 1.25); carSpin.add(beam); head.spots.push(beam);
  }
}
addHeadlights();
function plateTex() {
  const c = document.createElement('canvas'); c.width = 1040; c.height = 224; const g = c.getContext('2d');
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  rr(0, 0, 1040, 224, 24); g.fillStyle = '#111'; g.fill(); rr(8, 8, 1024, 208, 18); g.fillStyle = '#f4f4f2'; g.fill();
  g.strokeStyle = '#111'; g.lineWidth = 7; rr(18, 18, 1004, 188, 14); g.stroke(); g.fillStyle = '#111'; g.fillRect(772, 18, 7, 188);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#111';
  g.font = '700 128px "Arial Narrow",Arial,sans-serif'; g.fillText('А', 100, 178); g.fillText('ДР', 640, 178);
  g.font = '700 168px "Arial Narrow",Arial,sans-serif'; g.fillText('019', 355, 182);
  g.font = '700 112px "Arial Narrow",Arial,sans-serif'; g.fillText('40', 900, 122);
  g.font = '700 40px Arial,sans-serif'; g.fillText('RUS', 862, 192);
  [['#fff', 160], ['#1c3fa8', 170], ['#d52b1e', 180]].forEach(([col, y]) => { g.fillStyle = col; g.fillRect(920, y, 62, 10); }); g.strokeStyle = '#111'; g.lineWidth = 2; g.strokeRect(920, 160, 62, 30);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
(function plates() {
  const tex = plateTex();
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1, envMap: ENV, envMapIntensity: 0.4 });
  for (const [x, y, ry] of [[2.262, 0.42, Math.PI / 2], [-2.232, 0.555, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), mat); m.position.set(x, y, 0); m.rotation.y = ry; carSpin.add(m); carMats.push(mat);
  }
})();
const _hf = V(), _hc = V();
function setHead(k) {
  head.k = k;
  _hf.set(1, 0, 0).transformDirection(carSpin.matrixWorld); _hc.copy(camera.position).normalize();
  const face = clamp(_hf.dot(_hc) * 2.2 + 0.35);
  head.glow.forEach(s => s.material.opacity = k * face); head.spots.forEach(s => s.material.opacity = 0.32 * k);
}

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
    o.frustumCulled = true; o.userData.car = true;
    if (Array.isArray(o.material)) o.material = o.material.map(toStd); else o.material = toStd(o.material);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (!m) return;
      if (m.isMeshStandardMaterial) { m.envMap = ENV; m.envMapIntensity = 1.2; carMats.push(m); }
      if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.28; m.roughness = 0.03; m.metalness = 0; m.depthWrite = false; }
    });
  });
  carSpin.add(obj);
}
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
// упрощённая копия машины — только для отражения в зеркальном полу (слой 2), основная — слой 1
const LAYER_CAR = 1, LAYER_REFL = 2;
function loadReflCar() {
  return new Promise(res => {
    loader.load('models/porsche_lo.glb', g => {
      const obj = g.scene; obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(V(0, 0, 0));
      if (size.z > size.x) obj.rotation.y = Math.PI / 2;
      obj.rotation.y += CFG.CAR.yaw || 0; obj.updateMatrixWorld(true); box.setFromObject(obj); box.getSize(size);
      obj.scale.multiplyScalar(4.53 / size.x); obj.updateMatrixWorld(true); box.setFromObject(obj);
      const c = box.getCenter(V(0, 0, 0)); obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
      obj.traverse(o => { if (!o.isMesh) return; o.layers.set(LAYER_REFL); const ms = Array.isArray(o.material) ? o.material : [o.material];
        o.material = Array.isArray(o.material) ? ms.map(toStd) : toStd(o.material);
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.envMap = ENV; m.envMapIntensity = 1.2; carMats.push(m); if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.28; m.depthWrite = false; } }); });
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
  let lastDraw = 0;
  function draw(st) {
    const key = [st.mode, st.cnt.toFixed(3), st.notif.toFixed(3), st.unlock.toFixed(3)].join('|');
    const counting = st.cnt > 0 && st.cnt < 1, tNow = performance.now();
    if (key === last && !counting) return;
    if (counting && key.split('|')[0] === last.split('|')[0] && tNow - lastDraw < 50) return;   // перерисовка экрана не чаще 20 раз в секунду
    last = key; lastDraw = tNow;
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
  const light = { intensity: 0 };
  return { grp, scrMat, light };
}

/* ───────── часы (свой дизайн, без чужих брендов) ───────── */
const W0 = V(0, 30, 0);
const Watch = (() => {
  const grp = new THREE.Group(); grp.position.copy(W0); grp.rotation.set(0.12, -0.32, 0); scene.add(grp);
  const gold = new THREE.MeshStandardMaterial({ color: 0xe8b85c, metalness: 1, roughness: 0.22, envMap: ENV, envMapIntensity: 0.75 });
  const goldB = new THREE.MeshStandardMaterial({ color: 0xf2cf88, metalness: 1, roughness: 0.12, envMap: ENV, envMapIntensity: 0.9 });
  const cs = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0198, 0.0088, 96), gold); cs.rotation.x = Math.PI / 2; cs.position.z = -0.0050; grp.add(cs);
  const bez = new THREE.Mesh(new THREE.TorusGeometry(0.0186, 0.0019, 20, 120), goldB); bez.position.z = 0.0011; grp.add(bez);
  for (const [x, y] of [[-0.0118, 0.0212], [0.0118, 0.0212], [-0.0118, -0.0212], [0.0118, -0.0212]]) { const l = new THREE.Mesh(new RoundedBoxGeometry(0.0046, 0.009, 0.0052, 2, 0.0015), gold); l.position.set(x, y, -0.0036); l.rotation.x = y > 0 ? 0.25 : -0.25; grp.add(l); }
  const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0034, 24), goldB); cr.rotation.z = Math.PI / 2; cr.position.set(0.0218, 0, -0.0034); grp.add(cr);
  const leather = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 0.62, metalness: 0, envMap: ENV, envMapIntensity: 0.25 });
  for (const y of [1, -1]) { const st = new THREE.Mesh(new RoundedBoxGeometry(0.0186, 0.07, 0.0034, 2, 0.0012), leather); st.position.set(0, y * 0.059, -0.0055); st.rotation.x = y * 0.18; grp.add(st); }
  // циферблат
  const dc = document.createElement('canvas'); dc.width = dc.height = 1024; const g = dc.getContext('2d');
  const gr = g.createRadialGradient(512, 512, 0, 512, 512, 512); gr.addColorStop(0, '#13231b'); gr.addColorStop(.7, '#06100b'); gr.addColorStop(1, '#010302'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
  g.save(); g.translate(512, 512); for (let i = 0; i < 360; i++) { g.rotate(Math.PI / 180); g.fillStyle = `rgba(255,255,255,${i % 2 ? .025 : .045})`; g.fillRect(0, -1, 512, 2); } g.restore();
  const goldGrad = (x0, y0, x1, y1) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, '#fff1c4'); q.addColorStop(.5, '#d9a441'); q.addColorStop(1, '#8a5f1c'); return q; };
  g.save(); g.translate(512, 512);
  for (let i = 0; i < 60; i++) { g.save(); g.rotate(i / 60 * Math.PI * 2); g.fillStyle = '#d9b46a'; g.fillRect(-1.5, -492, 3, i % 5 ? 14 : 24); g.restore(); }
  for (let i = 0; i < 12; i++) { if (i === 3) continue; g.save(); g.rotate(i / 12 * Math.PI * 2); g.fillStyle = goldGrad(-12, -430, 12, -330); if (i === 0) { g.fillRect(-30, -440, 18, 112); g.fillRect(12, -440, 18, 112); } else g.fillRect(-11, -430, 22, 96); g.restore(); }
  g.restore();
  g.textAlign = 'center'; g.fillStyle = '#e6c27a';
  g.font = '600 50px "Times New Roman",Georgia,serif'; try { g.letterSpacing = '6px'; } catch (e) {} g.fillText(CFG.NAME.toUpperCase(), 512, 300); try { g.letterSpacing = '0px'; } catch (e) {}
  g.font = 'italic 400 34px "Times New Roman",Georgia,serif'; g.fillText('XIX', 512, 348);
  g.font = '500 24px "Times New Roman",Georgia,serif'; g.fillText('AUTOMATIC', 512, 690); g.font = '400 22px "Times New Roman",Georgia,serif'; g.fillText('06 · 12 · 2026', 512, 726);
  g.fillStyle = goldGrad(640, 460, 780, 560); g.fillRect(646, 466, 132, 92); g.fillStyle = '#f7f4ec'; g.fillRect(654, 474, 116, 76);
  const dt = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.SRGBColorSpace; dt.anisotropy = 8;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.0172, 96), new THREE.MeshStandardMaterial({ map: dt, emissive: 0xffffff, emissiveMap: dt, emissiveIntensity: 0.32, roughness: 0.5, metalness: 0.1, envMap: ENV, envMapIntensity: 0.12 })); grp.add(dial);
  // окошко даты: «05» → «06»
  const nc = document.createElement('canvas'); nc.width = 128; nc.height = 256; const ng = nc.getContext('2d');
  ng.fillStyle = '#f7f4ec'; ng.fillRect(0, 0, 128, 256); ng.fillStyle = '#111'; ng.font = '700 72px "Times New Roman",Georgia,serif'; ng.textAlign = 'center'; ng.textBaseline = 'middle';
  ng.fillText('06', 64, 64); ng.fillText('05', 64, 192);
  const nt = new THREE.CanvasTexture(nc); nt.colorSpace = THREE.SRGBColorSpace; nt.repeat.set(1, 0.5); nt.offset.set(0, 0);
  const date = new THREE.Mesh(new THREE.PlaneGeometry(0.00383, 0.00255), new THREE.MeshBasicMaterial({ map: nt })); date.position.set(0.00666, 0, 0.00008); grp.add(date);
  // стрелки
  const hand = (len, w, tail, th) => { const sh = new THREE.Shape(); sh.moveTo(0, -tail); sh.lineTo(w / 2, 0); sh.lineTo(0, len); sh.lineTo(-w / 2, 0); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false }); };
  const handMat = new THREE.MeshStandardMaterial({ color: 0xf4d494, metalness: 1, roughness: 0.32, emissive: 0x7a5414, emissiveIntensity: 0.7, envMap: ENV, envMapIntensity: 0.9 });
  const hH = new THREE.Mesh(hand(0.0098, 0.0019, 0.0016, 0.0003), handMat); hH.position.z = 0.0003; grp.add(hH);
  const hM = new THREE.Mesh(hand(0.0152, 0.0015, 0.002, 0.0003), handMat); hM.position.z = 0.0007; grp.add(hM);
  const hS = new THREE.Mesh(hand(0.016, 0.00045, 0.0045, 0.00015), handMat); hS.position.z = 0.0011; grp.add(hS);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.0005, 20), goldB); cap.rotation.x = Math.PI / 2; cap.position.z = 0.0014; grp.add(cap);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.0182, 96), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0, metalness: 0, envMap: ENV, envMapIntensity: 2, depthWrite: false })); glass.position.z = 0.0024; grp.add(glass);
  const light = { intensity: 0 };
  const wm = []; grp.traverse(o => { if (o.material && o.material.envMapIntensity !== undefined) wm.push([o.material, o.material.envMapIntensity]); }); 
  function set(t) {                                   // t — секунды интро
    const s = t < 6 ? 54 + Math.floor(t) + clamp((t - Math.floor(t)) * 9) : 60;
    const sec = s / 60, min = (59 + s / 60) / 60, hr = (11 + 59 / 60 + s / 3600) / 12;
    hS.rotation.z = -sec * Math.PI * 2; hM.rotation.z = -min * Math.PI * 2; hH.rotation.z = -hr * Math.PI * 2;
    nt.offset.y = 0.5 * easeOut(range(t, 6.0, 6.45));
    const vis = range(t, 0, 0.9) * (1 - range(t, 6.6, 7.1));
    light.intensity = 0.35 * vis; wm.forEach(([m, k]) => m.envMapIntensity = k * vis);
    date.material.color.setScalar(Math.max(0.03, vis)); dial.material.emissiveIntensity = 0.32 * vis; handMat.emissiveIntensity = 0.7 * vis;
    grp.visible = t < 7.25;
    if (M) {
      // стрелки модели: углы по часовой от 12, φ0 — как стоят в файле
      const cw = (ax, deg) => { ax.rotation.y = -THREE.MathUtils.degToRad(deg - ax.userData.a0); };
      cw(M.hS, sec * 360); cw(M.hM, min * 360); cw(M.hH, hr * 360);
      const r = easeOut(range(t, 6.0, 6.45));
      M.dateTex.offset.y = M.dateH * (1 - r); M.dayTex.offset.y = M.dayH * (1 - easeOut(range(t, 6.08, 6.55)));
    }
  }
  // настоящая модель (Sketchfab), если лежит в models/watch.glb; иначе остаются нарисованные часы
  let M = null;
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
      const ld = new GLTFLoader(); ld.setMeshoptDecoder(MeshoptDecoder);
      ld.load(url, gl => {
        try {
          const model = gl.scene; model.updateMatrixWorld(true);
          const node = (...ns) => { for (const n of ns) { const o = model.getObjectByName(n); if (o) return o.isMesh ? o : o.getObjectByProperty('isMesh', true); } return null; };
          const hands = { hH: node('arrow_small', 'arrow_small_3'), hM: node('arrow_medium', 'arrow_medium_4'), hS: node('arrow_big', 'arrow_big_5') };
          const pin = node('arrow_cylinder', 'arrow_cylinder_6'), dialN = node('tablo', 'tablo_2');
          if (!hands.hH || !hands.hM || !hands.hS || !pin || !dialN) throw new Error('watch: nodes not found');
          const wCenter = m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.getCenter(V()).applyMatrix4(m.matrixWorld); };
          // ориентация: нормаль циферблата (локальный +Y) → +Z группы, «12 часов» (локальный −Z) → +Y группы
          const mw = dialN.matrixWorld, nrm = V(0, 1, 0).transformDirection(mw), up0 = V(0, 0, -1).transformDirection(mw), right = V().crossVectors(up0, nrm).normalize();
          const up = V().crossVectors(nrm, right);
          const B = new THREE.Matrix4().makeBasis(right, up, nrm);
          const c = wCenter(pin);
          const bb = dialN.geometry.boundingBox || (dialN.geometry.computeBoundingBox(), dialN.geometry.boundingBox);
          const sz = bb.getSize(V()).multiplyScalar(dialN.matrixWorld.getMaxScaleOnAxis());
          const rDial = Math.max(sz.x, sz.y, sz.z) / 2;
          // стрелки: каждую сажаем на свою ось по центру циферблата (после сжатия у мешей смещён ноль)
          const qDial = new THREE.Quaternion().setFromRotationMatrix(B);
          // у оси стрелки локальный Y смотрит по нормали циферблата, вокруг него и крутим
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
          // золото вместо стали, своё окружение
          const goldC = new THREE.Color(0xffcf73);
          model.traverse(o => {
            if (!o.isMesh) return; o.frustumCulled = false;
            o.material = toStd(o.material); const m = o.material; m.envMap = ENV; m.envMapIntensity = 0.62;
            if (/silver|metal|logo_2$/.test(m.name)) { m.color.copy(goldC); m.metalness = 1; m.roughness = Math.max(m.roughness, 0.2); }
            if (/glass/.test(m.name)) { m.envMapIntensity = 0.5; m.depthWrite = false; }
            wm.push([m, m.envMapIntensity]);
          });
          // даты: 05 → 06, день: SATURDAY → SUNDAY
          const serif = h => `700 ${Math.round(h * 0.82)}px "Times New Roman",Georgia,serif`;
          const dm = node('tablo_28', 'tablo_28_14'), wd = node('tablo_monday', 'tablo_monday_13');
          const D = wheelTex(0.182, 0.802, 0.301, 0.699, '06', '05', serif);
          const Y = wheelTex(0.197, 0.817, 0.414, 0.579, 'SUNDAY', 'SATURDAY', h => `700 ${Math.round(h * 0.7)}px "Times New Roman",Georgia,serif`);
          if (dm) { dm.material.map = D.t; dm.material.needsUpdate = true; }
          if (wd) { wd.material.map = Y.t; wd.material.needsUpdate = true; }
          [...grp.children].forEach(ch => ch.visible = false);
          grp.add(holder);
          M = { ...hands, dateTex: D.t, dateH: D.h, dayTex: Y.t, dayH: Y.h };
        } catch (e) { console.warn(e); }
        res();
      }, undefined, () => res());
    });
  }
  return { set, grp, load, light };
})();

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
billMesh.frustumCulled = false; camera.add(billMesh); billMesh.visible = false; billMesh.layers.set(1);
const billData = Array.from({ length: BILLS }, () => ({ x: (Math.random() - .5) * 3.4, y: 2.4 + Math.random() * 7, z: -2.8 - Math.random() * 2.6, vy: .35 + Math.random() * .45, ph: Math.random() * 6.28, sp: 1 + Math.random() * 2, rz: Math.random() * 6 }));
let burst = 0;
const coinMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.016, 32), new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.22, envMapIntensity: 1.8 }), COINS);
coinMesh.frustumCulled = false; camera.add(coinMesh); coinMesh.visible = false;
const coinData = Array.from({ length: COINS }, () => ({ x: (Math.random() - .5) * 3.2, y: 2.4 + Math.random() * 6, z: -3.2 - Math.random() * 2.5, vy: .6 + Math.random() * .9, rx: Math.random() * 6, ry: Math.random() * 6, vr: 1 + Math.random() * 3 }));
const dummy = new THREE.Object3D();
let coinsOn = false;

/* ───────── варп при влёте в салон ───────── */
const WN = 240, wPos = new Float32Array(WN * 6), wData = [];
for (let i = 0; i < WN; i++) { const a = Math.random() * 6.283, r = 0.25 + Math.random() * 2.6; wData.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: -1 - Math.random() * 12, l: 0.5 + Math.random() * 1.8, v: 14 + Math.random() * 16 }); }
const wGeo = new THREE.BufferGeometry(); wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
const warp = new THREE.LineSegments(wGeo, new THREE.LineBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
warp.frustumCulled = false; camera.add(warp);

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
  { p: 0.88, pos: [-1.2, 2.9, -4.4], tgt: [0, 0.6, 0], fov: 44, ext: 1 },
  { p: 0.93, pos: [3.8, 8.5, 1.2], tgt: [-0.3, 0.4, -0.3], fov: 44 },
  { p: 1.00, pos: [8.5, 19, 8.5], tgt: [-0.9, 0, -0.9], fov: 44 },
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

/* ───────── звук (всё синтезируется, без файлов) ───────── */
const Engine = (() => {
  let ctx = null, master, fx, o1, o2, lfo, filt, nf, rpm = 0, t0 = -1, on = true, ready = false, revUntil = 0, nbuf;
  function curve(k) { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x); } return c; }
  function init() {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      fx = ctx.createGain(); fx.gain.value = 0.8; fx.connect(ctx.destination);
      const sh = ctx.createWaveShaper(); sh.curve = curve(3.5); sh.oversample = '2x';
      filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 1.4;
      const out = ctx.createGain(); out.gain.value = 0.55;
      o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o2 = ctx.createOscillator(); o2.type = 'square';
      const g1 = ctx.createGain(); g1.gain.value = .55; const g2 = ctx.createGain(); g2.gain.value = .3;
      o1.connect(g1).connect(sh); o2.connect(g2).connect(sh);
      nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const ns = ctx.createBufferSource(); ns.buffer = nbuf; ns.loop = true; nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.Q.value = .9;
      const ng = ctx.createGain(); ng.gain.value = .35; ns.connect(nf).connect(ng).connect(sh);
      lfo = ctx.createOscillator(); lfo.type = 'sine'; const lg = ctx.createGain(); lg.gain.value = .3; lfo.connect(lg).connect(out.gain);
      sh.connect(filt).connect(out).connect(master);
      o1.frequency.value = 40; o2.frequency.value = 20;
      o1.start(); o2.start(); ns.start(); lfo.start();
      ready = true; $('#snd').style.display = 'block';
    } catch (e) { ready = false; }
  }
  function engineOn() { if (!ready) return; t0 = ctx.currentTime; if (on) master.gain.setTargetAtTime(0.42, t0, 0.05); }
  function update(target) {
    if (!ready || t0 < 0) return;
    const t = ctx.currentTime - t0;
    if (ctx.currentTime < revUntil) target = Math.max(target, 6600);
    let r;
    if (t < 0.75) r = 230 + Math.sin(t * 38) * 70;
    else if (t < 1.05) r = lerp(300, 3400, (t - .75) / .3);
    else if (t < 2.6) r = lerp(3400, 950, easeOut((t - 1.05) / 1.55));
    else r = target;
    rpm += (r - rpm) * (t < 2.6 ? 0.5 : (r > rpm ? 0.16 : 0.07));
    const f = rpm / 60 * 3, now = ctx.currentTime;
    o1.frequency.setTargetAtTime(f, now, 0.02); o2.frequency.setTargetAtTime(f / 2, now, 0.02);
    lfo.frequency.setTargetAtTime(Math.max(4, f / 3), now, 0.02);
    filt.frequency.setTargetAtTime(260 + rpm * 0.32, now, 0.03);
    nf.frequency.setTargetAtTime(120 + rpm * 0.08, now, 0.05);
  }
  function rev() { if (ready && t0 >= 0) revUntil = ctx.currentTime + 0.5; }
  const env = (node, a, peak, dec) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(peak, a + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, a + dec); node.connect(g).connect(fx); return g; };
  function tone(type, f, peak, dec, at = 0) { if (!ready) return; const a = ctx.currentTime + at, o = ctx.createOscillator(); o.type = type; o.frequency.value = f; env(o, a, peak, dec); o.start(a); o.stop(a + dec + 0.05); }
  function noise(fType, f, peak, dec, at = 0) { if (!ready) return; const a = ctx.currentTime + at, n = ctx.createBufferSource(); n.buffer = nbuf; const bq = ctx.createBiquadFilter(); bq.type = fType; bq.frequency.value = f; n.connect(bq); env(bq, a, peak, dec); n.start(a); n.stop(a + dec + 0.05); }
  function tick(loud) { tone('square', 3400, loud ? 0.05 : 0.03, 0.03); noise('highpass', 5000, loud ? 0.12 : 0.07, 0.02); }
  function chime() { tone('sine', 1568, 0.09, 1.6); tone('sine', 2349, 0.06, 1.3, 0.12); tone('sine', 3136, 0.035, 1.0, 0.24); }
  function clunk() { noise('lowpass', 420, 0.55, 0.14); tone('sine', 68, 0.35, 0.22); }
  function kaching() { noise('highpass', 3000, 0.18, 0.05); tone('triangle', 2637, 0.1, 0.7, 0.06); tone('sine', 3520, 0.08, 0.8, 0.09); tone('sine', 5274, 0.05, 0.6, 0.12); }
  function toggle() { if (!ready) return; on = !on; master.gain.setTargetAtTime(on && t0 >= 0 ? 0.42 : 0, ctx.currentTime, 0.1); fx.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05); $('#snd').textContent = on ? '♪ ЗВУК: ВКЛ' : '♪ ЗВУК: ВЫКЛ'; }
  function fade(k) { if (ready && on && t0 >= 0) master.gain.setTargetAtTime(0.42 * k, ctx.currentTime, 0.2); }
  const audio = () => (ready && t0 >= 0 ? { ctx, out: fx, nbuf } : null);
  return { init, engineOn, update, rev, tick, chime, clunk, kaching, toggle, fade, tone, noise, audio };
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

/* ───────── сцены после Порше ───────── */
let rainUntil = -1;
const Post = createPost({ THREE, scene, ENV, RoundedBoxGeometry, TextGeometry, Engine, haptic, billCanvas: billMesh.material.map.image, lights: { key, a: rimA, b: rimB }, getFont: () => FONT, NAME: CFG.NAME,
  rain: () => { burst = 1; rainUntil = clock.elapsedTime + 7; } });
const CAR_END = 0.57;   // доля ленты под историю с Порше, остальное — четыре сцены
const veilEl = $('#veil');

/* ───────── управление: скролл и перетаскивание машины ───────── */
const track = $('#track');
let pT = 0, PP = 0, p = 0, q = 0, post = false, lastScroll = scrollY, scrollVel = 0;
function readScroll() { const max = track.offsetHeight - innerHeight; pT = clamp(scrollY / Math.max(1, max)); }
addEventListener('scroll', readScroll, { passive: true });
let spin = 0, spinVel = 0.35, drag = null;
let tapStart = null;
canvas.addEventListener('pointerdown', e => { tapStart = { x: e.clientX, y: e.clientY }; if (p < 0.1) drag = { x: e.clientX }; });
addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; spin += dx * 0.008; spinVel = dx * 0.4; });
addEventListener('pointerup', e => {
  drag = null;
  if (tapStart && post && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 8) Post.tap();
  else if (tapStart && introDone && p < 0.12 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 8) {
    const r = canvas.getBoundingClientRect(); tapRay.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)), camera);
    if (tapRay.intersectObject(carSpin, true).length) { Engine.rev(); head.flash = 1; haptic('heavy'); }
  }
  tapStart = null;
});
const tapRay = new THREE.Raycaster(); tapRay.layers.enableAll();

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


/* ───────── главный цикл ───────── */
let started = false, clock = new THREE.Clock(), fpsT = 0, fpsN = 0, slowStreak = 0, flags = {};
let introStart = 0, introT = -1, introDone = false, lastTick = -1, keyOnWatch = false, lastFrameT = 0;
const st = { mode: 'lock', cnt: 0, notif: 0, unlock: 0 };
if (DEBUG) renderer.info.autoReset = false;
function frame(nowMs) {
  requestAnimationFrame(frame);
  if (nowMs - lastFrameT < 15.5) return; lastFrameT = nowMs;
  if (DEBUG) { window.__info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, progs: renderer.info.programs.length, tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries }; renderer.info.reset(); }
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  // сюжет не обгоняет зрителя: даже при резком свайпе идёт со своей скоростью
  const vmax = PP < CAR_END ? ((p > 0.38 && p < 0.84) ? 0.034 : 0.055) * CAR_END : 0.021;
  PP += clamp((pT - PP) * (1 - Math.exp(-dt * 2.4)), -vmax * dt * 1.6, vmax * dt);
  p = clamp(PP / CAR_END); q = clamp((PP - CAR_END) / (1 - CAR_END));
  const wasPost = post; post = PP > CAR_END;
  if (wasPost && !post) Post.leave();
  // чёрная шторка на стыках сцен
  let vl = 0; for (let k = 0; k < 4; k++) { const b = CAR_END + k * (1 - CAR_END) / 4; vl = Math.max(vl, clamp((0.009 - Math.abs(PP - b)) / 0.005)); }
  veilEl.style.opacity = vl.toFixed(3);
  const portrait = clamp((1 - camera.aspect) / 0.55);

  // вращение в начале и плавная остановка
  const settle = smooth(range(p, 0.07, 0.16));
  if (!introDone) spin = -0.33;
  else if (!drag) { spin += spinVel * dt * (1 - settle); spinVel += (0.35 - spinVel) * dt * 1.5; }
  const target = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
  carSpin.rotation.y = lerp(spin, target, settle);

  // интро: часы → полночь → мотор → свет
  if (started && !introDone) {
    introT = window.__introFreeze ?? (performance.now() - introStart) / 1000;
    Watch.set(introT);
    const sec = Math.floor(introT);
    if (introT < 6 && sec !== lastTick) { lastTick = sec; Engine.tick(sec >= 3); }
    if (!flags.mid && introT >= 6) { flags.mid = 1; Engine.chime(); haptic('heavy'); }
    if (!flags.eng && introT >= 7.2) { flags.eng = 1; Engine.engineOn(); }
    if (!flags.flash && introT >= 8.0) { flags.flash = 1; head.flash = 1; haptic('medium'); }
    bars.forEach((b, i) => { const at = 8.45 + i * 0.32; if (!b.done && introT >= at) { b.done = 1; Engine.clunk(); haptic('light'); } b.k = easeOut(range(introT, at, at + 0.25)); });
    
    $('#skip').style.opacity = introT < 7 ? '0.6' : '0';
    if (introT >= 10.2) { introDone = true; document.body.classList.remove('locked'); $('#skip').remove(); }
  }
  if (introDone) bars.forEach(b => b.k = 1);
  reveal = bars.reduce((a, b) => a + b.k, 0) / bars.length;
  const barVis = 1 - range(camera.position.y, 3.0, 3.9);
  bars.forEach(b => { b.m.visible = barVis > 0.01; b.m.material.color.setScalar(1.7 * b.k * barVis * (b.k < 1 ? 0.55 + 0.45 * Math.random() : 1)); });

  // камера
  const c = camAt(p, portrait);
  if (started && !introDone && introT < 7.2) {
    const a = lerp(-0.5, 0.1, clamp(introT / 7)), R = lerp(0.125, 0.155, portrait) - 0.012 * clamp(introT / 6) + Math.pow(Math.max(0, introT - 6.2), 2) * 0.12;
    c.pos.copy(W0).add(V(Math.sin(a) * R, 0.012 + R * 0.08, Math.cos(a) * R)); c.tgt.copy(W0);
    c.fov = lerp(30, 40, portrait);
  }
  const bob = range(p, 0.42, 0.46) * (1 - range(p, 0.78, 0.82));
  c.pos.y += Math.sin(time * 1.7) * 0.002 * bob; c.pos.z += Math.sin(time * 1.1) * 0.0015 * bob;
  if (post) Post.update(q, dt, time, portrait, camera);
  else {
    camera.position.copy(c.pos); camera.lookAt(c.tgt);
    if (Math.abs(camera.fov - c.fov) > 0.01) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
  }

  // фары
  if (started) setHead(Math.max(head.flash || 0, 0.85 + Math.sin(time * 60) * 0.02 * (head.flash || 0)));
  if (head.flash) head.flash = Math.max(0, head.flash - dt * 1.2);

  // салон
  const inside = p > 0.35 && p < 0.84;
  const ins = range(p, 0.33, 0.40) * (1 - range(p, 0.80, 0.86));
  const watchLit = started && !introDone && introT < 7.2;
  if (watchLit !== keyOnWatch) {
    keyOnWatch = watchLit;
    if (watchLit) { key.position.copy(W0).add(V(0.12, 0.2, 0.25)); key.target.position.copy(W0); key.distance = 2; key.angle = 0.5; key.penumbra = 0.6; key.decay = 1.5; }
    else { key.position.set(2.5, 8, 3.5); key.target.position.set(0, 0.4, 0); key.distance = 40; key.angle = 0.55; key.penumbra = 0.7; key.decay = 1.6; }
  }
  if (watchLit) { key.intensity = Watch.light.intensity; rimA.intensity = rimB.intensity = 0; }
  else if (!post) { key.intensity = lerp(90, 6, ins) * reveal; rimA.intensity = rimB.intensity = lerp(5, 0.6, ins) * reveal; }
  carMats.forEach(m => m.envMapIntensity = Math.max(0.03, lerp(1.2, 0.28, ins) * reveal));
  if (monument) monument.material.envMapIntensity = 2.4 * reveal;
  pool.material.opacity = reveal;
  if (mirror) mirror.visible = mirrorOK && introDone && !inside && !post;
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
    Wallet.draw(st);
    if (!flags.notif && st.notif > 0.5) { flags.notif = 1; haptic('success'); }
    if (!flags.count && st.cnt > 0.02) { flags.count = 1; haptic('light'); }
    if (!flags.kaching && st.cnt >= 0.999) { flags.kaching = 1; Engine.kaching(); haptic('success'); const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
  }

  // звук: обороты от скорости прокрутки
  const sv = Math.abs(scrollY - lastScroll) / Math.max(dt, 0.001); lastScroll = scrollY;
  scrollVel += (sv - scrollVel) * 0.1;
  // варп
  const wk = band(p, 0.27, 0.37, 0.03) * (introDone ? 1 : 0);
  warp.visible = wk > 0.01; warp.material.opacity = wk * 0.8;
  if (warp.visible) {
    wData.forEach((d, i) => { d.z += d.v * dt * (0.4 + wk); if (d.z > -0.6) d.z -= 12.5; const o = i * 6; wPos[o] = wPos[o + 3] = d.x; wPos[o + 1] = wPos[o + 4] = d.y; wPos[o + 2] = d.z; wPos[o + 5] = d.z - d.l * (0.4 + wk); });
    wGeo.attributes.position.needsUpdate = true;
  }
  Engine.update(950 + Math.min(5200, scrollVel * 2.2) + wk * 3500);
  Engine.fade(post ? 0 : 1 - range(p, 0.92, 1) * 0.7);

  // надписи

  vis(O.scroll, introDone ? (1 - range(p, 0.005, 0.03)) * (0.6 + 0.4 * Math.sin(time * 3)) : 0, 0);

  const sp = range(p, 0.70, 0.76), sk = band(p, 0.70, 0.82);
  O.slogan.style.opacity = sk.toFixed(3);
  sl1.forEach((s, i) => s.classList.toggle('in', sp * 1.15 * (sl1.length + sl2.length) > i));
  sl2.forEach((s, i) => s.classList.toggle('in', sp * 1.15 * (sl1.length + sl2.length) > sl1.length + i + 2));
  if (!flags.slogan && sp > 0.6) { flags.slogan = 1; haptic('heavy'); }

  // монеты
  billMesh.visible = coinsOn || (p > 0.97 && !post) || time < rainUntil; coinMesh.visible = false;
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
    if (introDone && fps < 34 && !Q.includes('hq')) { slowStreak++; if (slowStreak >= 2) { slowStreak = 0; degrade(); } } else slowStreak = 0;
  }
}

let qLevel = 0;
function degrade() {
  qLevel++;
  const setDpr = d => { DPR = d; renderer.setPixelRatio(DPR); composer.setPixelRatio(DPR); fitBloom(); if (mirror) mirror.getRenderTarget().setSize(Math.round(innerWidth * DPR * 0.36), Math.round(innerHeight * DPR * 0.36)); };
  if (DPR > 1.25) setDpr(1.25);
  else if (mirrorOK && mirror) { mirrorOK = false; mirror.visible = false; floor.material.opacity = 1; floor.material.transparent = false; }
  else if (DPR > 1) setDpr(1);
  else if (useBloom) useBloom = false;
  else if (DPR > 0.8) setDpr(0.8);
}
function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  if (mirror) mirror.getRenderTarget().setSize(Math.round(innerWidth * DPR * 0.36), Math.round(innerHeight * DPR * 0.36));
  fitBloom();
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
Promise.all([loadCar(k => { $('#load').textContent = `ЗАГРУЗКА ${Math.round(k * 100)}%`; }).then(ok => ok && mirror ? loadReflCar() : false), Watch.load(CFG.WATCH || 'models/watch.glb')]).then(() => {
  const wv = Watch.grp.visible, rv = rig.visible, mv = mirror && mirror.visible;
  Watch.grp.visible = true; rig.visible = true; if (mirror) mirror.visible = true; Post.showAll(true);
  // варианты шейдеров: для экрана, для буфера блума и для отражения
  renderer.compile(scene, camera);
  renderer.setRenderTarget(composer.readBuffer); renderer.compile(scene, camera);
  if (mirror) { renderer.setRenderTarget(mirror.getRenderTarget()); renderer.compile(scene, mirror.camera); }
  renderer.setRenderTarget(null);
  Post.showAll(false); Watch.grp.visible = wv; rig.visible = rv; if (mirror) mirror.visible = mv;
  $('#load').textContent = 'ГОТОВО';
  const b = $('#engine'); b.disabled = false; b.classList.add('ready');
});
$('#engine').onclick = () => {
  if (started) return;
  started = true; Engine.init(); haptic('heavy');
  introStart = performance.now(); introT = 0;
  $('#gate').classList.add('gone');
  scrollTo(0, 0); readScroll();
  setTimeout(() => $('#gate').remove(), 1400);
};
$('#skip').onclick = () => { if (!introDone) introStart = performance.now() - 7150; };
requestAnimationFrame(frame);
const ray = new THREE.Raycaster(); ray.layers.enableAll();
function pick(x, y) { ray.setFromCamera(new THREE.Vector2(x, y), camera); const h = ray.intersectObject(carSpin, true)[0]; if (!h) return null; const l = rig.worldToLocal(h.point.clone()); return [+l.x.toFixed(3), +l.y.toFixed(3), +l.z.toFixed(3), h.object.name.slice(0, 40)]; }
window.__THREE = THREE;
window.__dbg = { renderer, pick, HP, skipIntro: () => { introStart = performance.now() - 20000; }, setP: v => { pT = PP = p = v * CAR_END; }, go: v => { const max = track.offsetHeight - innerHeight; scrollTo(0, v * max); pT = PP = v; }, Post, CAR_END, camera, scene, carSpin, rig, handL, handR, EYE, FWD, placeRig, phone };
