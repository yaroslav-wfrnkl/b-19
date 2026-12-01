/* Маскот JL (из приложения JL VPN): глаза выглядывают из-за шара, руки держат его снизу.
   Вместо глобуса — шар-кнопка ENGINE START. Руки — объёмные: плоская форма из приложения (lib/map/hands.dart)
   «натянута» на шар, пальцы лежат на его лицевой стороне. Всё в единицах радиуса шара (u), потом × R метров.
   Глаза рисуются отдельно, на canvas 2D поверх кадра (eyes2d.js) — по точке eyesAnchor(). */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ── форма руки из приложения (правая; y вниз, единицы — радиус глобуса) ──
const FINGERS = [
  // угол основания, радиус, угол кончика, радиус, полуширина у основания и у кончика
  [24, 1.09, -1, 0.92, 0.046, 0.024],   // мизинец
  [32, 1.11, 11, 0.875, 0.052, 0.028],  // безымянный
  [41, 1.12, 25, 0.845, 0.054, 0.029],  // средний
  [50, 1.11, 40, 0.88, 0.052, 0.028],   // указательный
  [71, 1.08, 59, 0.885, 0.062, 0.033],  // большой
];
const polar = (deg, r) => { const a = deg * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r]; };
function bez(p0, p1, p2, p3, t) { const u = 1 - t; return [0, 1].map(k => p0[k] * u * u * u + p1[k] * 3 * u * u * t + p2[k] * 3 * u * t * t + p3[k] * t * t * t); }
// контур ладони из приложения (y вниз) — продолжаем вниз, в предплечье
function palmPoly() {
  const pts = [];
  const cub = (a, b, c, d, n) => { for (let i = 1; i <= n; i++) pts.push(bez(a, b, c, d, i / n)); };
  pts.push([1.06, 0.40]);
  cub([1.06, 0.40], [1.14, 0.70], [1.08, 1.05], [1.04, 1.65], 14);
  pts.push([0.66, 1.65]);
  cub([0.66, 1.65], [0.64, 1.42], [0.54, 1.22], [0.32, 1.02], 14);
  pts.push([0.50, 0.60], [1.00, 0.05]);
  return pts;
}

// ── SDF ──
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return b + (a - b) * h - k * h * (1 - h); };
// круглый конус между точками a,b с радиусами r1,r2 (iq)
function sdRoundCone(px, py, pz, a, b, r1, r2) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
function sdPoly2(x, y, P) {               // знаковое расстояние до многоугольника (iq)
  let d = (x - P[0][0]) ** 2 + (y - P[0][1]) ** 2, s = 1;
  for (let i = 0, j = P.length - 1; i < P.length; j = i, i++) {
    const ex = P[j][0] - P[i][0], ey = P[j][1] - P[i][1], wx = x - P[i][0], wy = y - P[i][1];
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = y >= P[i][1], c2 = y < P[j][1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

/** Правая рука в единицах шара, система шара: x вправо, y вверх, z к зрителю (шар — центр 0, радиус 1). */
function handSDF() {
  // пальцы: кривая из приложения, поднятая на поверхность шара (с отступом на толщину пальца)
  const segs = [];
  for (const [ba, br, ta, tr, bw, tw] of FINGERS) {
    const p0 = polar(ba, br), p1 = polar(ba + (ta - ba) * 0.4, br + 0.02), p2 = polar(ba + (ta - ba) * 0.8, tr + 0.14), p3 = polar(ta, tr);
    const N = 14; let prev = null;
    for (let i = 0; i <= N; i++) {
      const t = i / N, [x, yd] = bez(p0, p1, p2, p3, t);
      const tip = t <= 0.82 ? 0 : (t - 0.82) / 0.18;
      const rho = Math.max(0.006, (bw + (tw - bw) * t * t) * (1 - 0.85 * tip * tip));
      const r = Math.hypot(x, yd), R1 = 1 + rho * 0.92;
      const z = r < R1 ? Math.sqrt(R1 * R1 - r * r) : -0.9 * (r - R1);
      const c = [x, -yd, z];
      if (prev) segs.push([prev.c, c, prev.rho, rho]);
      prev = { c, rho };
    }
  }
  const poly = palmPoly().map(([x, y]) => [x, -y]);       // y вверх
  const ARM_A = [0.85, -1.30, -0.05], ARM_B = [0.95, -3.6, -0.20];
  const bb = segs.map(([a, b, r1, r2]) => ({ min: [0, 1, 2].map(k => Math.min(a[k], b[k]) - Math.max(r1, r2) - 0.06), max: [0, 1, 2].map(k => Math.max(a[k], b[k]) + Math.max(r1, r2) + 0.06), a, b, r1, r2 }));
  return function (x, y, z) {
    // ладонь: плита за краем шара, толщина ~0.13, со скруглением
    const d2 = sdPoly2(x, y, poly), dz = Math.abs(z + 0.05) - 0.055;
    let d = Math.min(Math.max(d2, dz), 0) + Math.hypot(Math.max(d2, 0), Math.max(dz, 0)) - 0.05;
    // предплечье: эллиптическое сечение (тоньше по z), к локтю чуть толще
    d = smin(d, sdRoundCone(x, y, (z + 0.05) / 0.72, ARM_A, [ARM_B[0], ARM_B[1], (ARM_B[2] + 0.05) / 0.72], 0.23, 0.29) * 0.72, 0.08);
    for (const s of bb) {
      if (x < s.min[0] || y < s.min[1] || z < s.min[2] || x > s.max[0] || y > s.max[1] || z > s.max[2]) continue;
      d = smin(d, sdRoundCone(x, y, z, s.a, s.b, s.r1, s.r2), 0.035);
    }
    return d;
  };
}

/** Сетка поверхности по SDF (naive surface nets), нормали — по градиенту SDF. */
function surfaceNets(f, min, max, step) {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1, ny = Math.ceil((max[1] - min[1]) / step) + 1, nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const F = new Float32Array(nx * ny * nz), I = (x, y, z) => x + nx * (y + ny * z);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) F[I(x, y, z)] = f(min[0] + x * step, min[1] + y * step, min[2] + z * step);
  const cx = nx - 1, cy = ny - 1, cz = nz - 1, C = (x, y, z) => x + cx * (y + cy * z);
  const vid = new Int32Array(cx * cy * cz).fill(-1), pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = new Float32Array(8);
  for (let z = 0; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) {
    let neg = 0;
    for (let k = 0; k < 8; k++) { const v = F[I(x + (k & 1), y + ((k >> 1) & 1), z + ((k >> 2) & 1))]; corner[k] = v; if (v < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      const va = corner[a], vb = corner[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; n++;
    }
    vid[C(x, y, z)] = pos.length / 3;
    pos.push(min[0] + (x + sx / n) * step, min[1] + (y + sy / n) * step, min[2] + (z + sz / n) * step);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let z = 1; z < cz; z++) for (let y = 1; y < cy; y++) for (let x = 0; x < cx; x++) {      // рёбра вдоль x
    const a = F[I(x, y, z)], b = F[I(x + 1, y, z)]; if ((a < 0) === (b < 0)) continue;
    quad(vid[C(x, y - 1, z - 1)], vid[C(x, y, z - 1)], vid[C(x, y, z)], vid[C(x, y - 1, z)], !(a < 0));
  }
  for (let z = 1; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 1; x < cx; x++) {      // вдоль y (оси z, x)
    const a = F[I(x, y, z)], b = F[I(x, y + 1, z)]; if ((a < 0) === (b < 0)) continue;
    quad(vid[C(x - 1, y, z - 1)], vid[C(x - 1, y, z)], vid[C(x, y, z)], vid[C(x, y, z - 1)], !(a < 0));
  }
  for (let z = 0; z < cz; z++) for (let y = 1; y < cy; y++) for (let x = 1; x < cx; x++) {      // вдоль z (оси x, y)
    const a = F[I(x, y, z)], b = F[I(x, y, z + 1)]; if ((a < 0) === (b < 0)) continue;
    quad(vid[C(x - 1, y - 1, z)], vid[C(x, y - 1, z)], vid[C(x, y, z)], vid[C(x - 1, y, z)], !(a < 0));
  }
  const nrm = new Float32Array(pos.length), e = step * 0.5;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; nrm[i] = gx / l; nrm[i + 1] = gy / l; nrm[i + 2] = gz / l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

// ── материал рук: как в приложении — тёмная заливка (сверху светлее) и тонкий светящийся контур ──
// контур — «вывернутая оболочка»: та же сетка чуть больше, видны только её задние грани
const HAND_VS = `uniform float uGrow; varying vec3 vN; varying vec3 vV; varying vec3 vL;
  void main(){ vec3 p = position + normal * uGrow; vL = position; vec4 mv = modelViewMatrix * vec4(p,1.); vV = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }`;
function handMaterial() {
  const uniforms = {
    uTop: { value: new THREE.Color('#1f1349') }, uBot: { value: new THREE.Color('#0e0824') },
    uRim: { value: new THREE.Color('#9a5cff') }, uRimI: { value: 1 }, uOpacity: { value: 1 },
    uFade: { value: new THREE.Vector2(-1.5, -2.65) }, uGrow: { value: 0 },
  };
  const body = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms, vertexShader: HAND_VS,
    fragmentShader: `uniform vec3 uTop, uBot, uRim; uniform float uRimI, uOpacity; uniform vec2 uFade;
      varying vec3 vN; varying vec3 vV; varying vec3 vL;
      void main(){
        vec3 n = normalize(vN), v = normalize(vV);
        float nv = abs(dot(n, v));
        vec3 body = mix(uBot, uTop, clamp((vL.y + 1.6) / 2.4, 0., 1.)) * (0.7 + 0.3 * nv);
        vec3 col = body + uRim * pow(1. - nv, 4.) * 0.35 * uRimI;
        float fade = smoothstep(uFade.y, uFade.x, vL.y);         // растворяется: темнеет и становится прозрачной (часы за ней проступают плавно)
        gl_FragColor = vec4(col * fade, uOpacity * fade);
      }`,
  });
  const line = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: { ...uniforms, uGrow: { value: 0.016 } }, vertexShader: HAND_VS,
    fragmentShader: `uniform vec3 uRim; uniform float uRimI, uOpacity; uniform vec2 uFade; varying vec3 vL;
      void main(){ float fade = smoothstep(uFade.y, uFade.x, vL.y); float f6 = fade * fade * fade; f6 *= f6; gl_FragColor = vec4(uRim * 2.2 * uRimI * fade, uOpacity * f6); }`,
  });
  // k — растворение 0…1: темнота поднимается от локтя к кончикам пальцев
  return { body, line, set(k) { const a = -1.5 + 1.95 * k; uniforms.uFade.value.set(a, a - 1.15 + 0.6 * k); uniforms.uOpacity.value = 1; } };
}

// ── шар-кнопка: тёмный глянец, по центру ENGINE / START / STOP, металлический ободок ──
function buttonTexture(noText = false) {
  const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  // лицевая сторона шара (+z) в равнопромежуточной развёртке — u = 0.25
  const cx = W * 0.25, cy = H * 0.5;
  g.fillStyle = '#0b0b0d'; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(cx, cy - H * 0.06, 0, cx, cy, H * 0.34);
  rg.addColorStop(0, '#3a3a3c'); rg.addColorStop(0.62, '#141416'); rg.addColorStop(1, '#0b0b0d');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  if (noText) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }   // для экрана блокировки: на шаре — обратный отсчёт поверх
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const F = '-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
  const sp = (txt, s) => txt.split('').join(String.fromCharCode(8202).repeat(s));
  g.fillStyle = '#8a8a8a'; g.font = `600 30px ${F}`; g.fillText(sp('ENGINE', 3), cx, cy - 58);
  g.fillStyle = '#dedede'; g.font = `700 52px ${F}`; g.fillText(sp('START', 2), cx, cy + 2);
  g.fillStyle = '#8a8a8a'; g.font = `600 30px ${F}`; g.fillText(sp('STOP', 3), cx, cy + 58);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function makeMascot({ R = 0.14, env = null, noText = false } = {}) {
  const root = new THREE.Group();                 // система шара: центр шара, x вправо, y вверх, z к зрителю
  const unit = new THREE.Group(); unit.scale.setScalar(R); root.add(unit);
  // шар
  const ballMat = new THREE.MeshStandardMaterial({ map: buttonTexture(noText), roughness: 0.28, metalness: 0.15, envMap: env, envMapIntensity: 0.55 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), ballMat); unit.add(ball);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.005, 0.018, 12, 128), new THREE.MeshStandardMaterial({ color: 0x5a5a5e, metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 0.9 }));
  unit.add(ring);
  // руки: правая и зеркальная левая (одна геометрия)
  const t0 = performance.now();
  const geo = surfaceNets(handSDF(), [0.18, -3.75, -0.55], [1.38, 0.15, 0.62], 0.014);
  const buildMs = Math.round(performance.now() - t0);
  const matR = handMaterial(), matL = handMaterial();
  const mk = mt => { const g = new THREE.Group(); const b = new THREE.Mesh(geo, mt.body), l = new THREE.Mesh(geo, mt.line); l.renderOrder = -1; g.add(l, b); return g; };
  const handR = mk(matR); unit.add(handR);
  const handL = mk(matL); handL.scale.x = -1;
  // левая рука — на шарнире запястья (на ней часы): при нажатии поднимает часы к глазам
  const pivot = new THREE.Group(); unit.add(pivot);
  pivot.add(handL);
  const WRIST = V(-0.85, -1.30, -0.05);           // запястье левой руки (центр сечения), единицы шара
  return { root, unit, ball, ring, handR, handL, pivot, mats: [matL, matR], WRIST, R, buildMs, verts: geo.attributes.position.count };
}
