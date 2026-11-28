// Сцены после Порше: биржа → хранилище → слот-машина → торт.
// Всё процедурное (без тяжёлых моделей), каждая сцена — одна группа, видна только активная.
// Свет не создаём новый: берём три лампы машины (key/rimA/rimB) и переставляем их,
// чтобы число источников не менялось и шейдеры не пересобирались на лету.

export function createPost(X) {
  const { THREE, scene, ENV, RoundedBoxGeometry, Engine, haptic, billCanvas, lights, getFont, rain, NAME } = X;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const range = (p, a, b) => clamp((p - a) / (b - a));
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const smooth = t => t * t * (3 - 2 * t);
  const rnd = (s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(1906);
  const std = o => new THREE.MeshStandardMaterial({ envMap: ENV, ...o });
  const GOLD = 0xffcf73;
  const gold = (r = 0.24, e = 1) => std({ color: GOLD, metalness: 1, roughness: r, envMapIntensity: e });
  const tex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { g, c, draw }; return t; };
  const glowTex = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const glow = (col, s, op = 1) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); sp.scale.setScalar(s); return sp; };
  const Y = new THREE.Vector3(0, 1, 0);
  if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

  /* ───── звук ───── */
  const A = () => Engine.audio && Engine.audio();
  function env(a, node, at, pk, dec) { const g = a.ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(pk, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + dec); node.connect(g).connect(a.out); return g; }
  function partials(base, list, at = 0, type = 'sine') { const a = A(); if (!a) return; const t0 = a.ctx.currentTime + at; list.forEach(([m, pk, d]) => { const o = a.ctx.createOscillator(); o.type = type; o.frequency.value = base * m; env(a, o, t0, pk, d); o.start(t0); o.stop(t0 + d + 0.05); }); }
  const sfx = {
    bell: () => partials(330, [[1, .22, 4], [2.0, .14, 3], [2.42, .11, 2.6], [3.0, .08, 2], [4.16, .06, 1.4], [5.43, .04, 1], [0.5, .1, 3.5]]),
    clink: (f = 2900) => partials(Math.min(f, 3800), [[1, .05, .22], [2.76, .025, .12]]),
    jingle: () => [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => partials(f, [[1, .07, .5], [2, .02, .25]], i * 0.085, 'triangle')),
    chord: () => { [[523, 0], [659, .12], [784, .24], [1047, .36]].forEach(([f, d]) => partials(f, [[1, .06, 1.6], [2, .02, .8]], d, 'triangle')); },
    thunk: () => { Engine.noise && Engine.noise('lowpass', 300, 0.4, 0.12); Engine.tone && Engine.tone('sine', 90, 0.25, 0.18); },
    click: () => Engine.tick && Engine.tick(false),
    whoosh: (dur = 0.8, f0 = 400, f1 = 2600, pk = 0.22) => { const a = A(); if (!a) return; const t0 = a.ctx.currentTime; const n = a.ctx.createBufferSource(); n.buffer = a.nbuf; const bp = a.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(f0, t0); bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.6); bp.frequency.exponentialRampToValueAtTime(f0 * 0.7, t0 + dur); n.connect(bp); const g = a.ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(pk, t0 + dur * 0.4); g.gain.linearRampToValueAtTime(0, t0 + dur); bp.connect(g).connect(a.out); n.start(t0); n.stop(t0 + dur + 0.05); },
    creak: (dur = 1.6) => { const a = A(); if (!a) return; const t0 = a.ctx.currentTime; const o = a.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t0); o.frequency.linearRampToValueAtTime(52, t0 + dur); const bp = a.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 6; const lf = a.ctx.createOscillator(); lf.frequency.value = 13; const lg = a.ctx.createGain(); lg.gain.value = 18; lf.connect(lg).connect(o.frequency); o.connect(bp); const g = a.ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.16, t0 + 0.2); g.gain.linearRampToValueAtTime(0.0, t0 + dur); bp.connect(g).connect(a.out); o.start(t0); lf.start(t0); o.stop(t0 + dur + .05); lf.stop(t0 + dur + .05); },
  };

  /* ───── свет: три лампы машины на время сцен ───── */
  const { key, a: la, b: lb } = lights;
  const L0 = { kp: key.position.clone(), kt: key.target.position.clone(), kc: key.color.clone(), ka: key.angle, kpe: key.penumbra, kd: key.distance, kde: key.decay,
    ap: la.position.clone(), ac: la.color.clone(), ad: la.distance, bp: lb.position.clone(), bc: lb.color.clone(), bd: lb.distance };
  function restore() {
    key.position.copy(L0.kp); key.target.position.copy(L0.kt); key.color.copy(L0.kc); key.angle = L0.ka; key.penumbra = L0.kpe; key.distance = L0.kd; key.decay = L0.kde;
    la.position.copy(L0.ap); la.color.copy(L0.ac); la.distance = L0.ad; lb.position.copy(L0.bp); lb.color.copy(L0.bc); lb.distance = L0.bd;
  }
  function setL(o, d) { // d: {k:[pos,tgt,color,int,angle], a:[pos,color,int,dist], b:[...]}, всё в локальных координатах сцены
    if (d.k) { key.position.copy(d.k[0]).add(o); key.target.position.copy(d.k[1]).add(o); key.color.set(d.k[2]); key.intensity = d.k[3]; key.angle = d.k[4] ?? 0.6; key.penumbra = 0.6; key.distance = 40; key.decay = 1.4; }
    if (d.a) { la.position.copy(d.a[0]).add(o); la.color.set(d.a[1]); la.intensity = d.a[2]; la.distance = d.a[3] ?? 14; }
    if (d.b) { lb.position.copy(d.b[0]).add(o); lb.color.set(d.b[1]); lb.intensity = d.b[2]; lb.distance = d.b[3] ?? 14; }
  }
  const OFF = i => V(400 + i * 150, 0, 0);
  const floorMat = (col = 0x0b0b0c, r = 0.5) => std({ color: col, roughness: r, metalness: 0.2, envMapIntensity: 0.35 });

  /* ══════════════ 1. БИРЖА: акция $ANDR улетает в космос, в конце бьём в колокол ══════════════ */
  function stock(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const N = 34, W = 0.42, HS = 0.3;
    const C = []; let prev = 1;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1); const base = Math.pow(20, Math.pow(t, 1.9));
      let cl = i === N - 1 ? 20 : base * (1 + (rnd() - 0.5) * 0.16); if (i > 2 && i < N - 3 && rnd() < 0.22) cl = prev * (0.9 + rnd() * 0.06);
      const op = prev; const hi = Math.max(op, cl) * (1 + rnd() * 0.05), lo = Math.min(op, cl) * (1 - rnd() * 0.04);
      C.push({ x: i * W, op, cl, hi, lo, up: cl >= op }); prev = cl;
    }
    const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 1, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    const wicks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 1, 0.035), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    const cUp = new THREE.Color(0.06, 0.95, 0.36), cDn = new THREE.Color(1.0, 0.07, 0.14);
    C.forEach((c, i) => { bodies.setColorAt(i, c.up ? cUp : cDn); wicks.setColorAt(i, c.up ? cUp : cDn); });
    grp.add(bodies, wicks);
    // линия цены
    const pts = C.map(c => V(c.x, c.cl * HS, 0.2));
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeSeg = N * 8, tubeRad = 6;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, tubeSeg, 0.022, tubeRad, false), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.5, 0.7) }));
    grp.add(tube);
    const tip = glow(new THREE.Color(0.5, 1, 0.7), 0.9); grp.add(tip);
    // подпись цены у острия (часть интерфейса биржи)
    const lab = tex(512, 192, () => {}); let labV = -1;
    function drawLab(v) {
      const { g } = lab.userData; g.clearRect(0, 0, 512, 192);
      g.fillStyle = 'rgba(6,20,12,.78)'; g.beginPath(); g.roundRect(6, 20, 500, 150, 26); g.fill(); g.strokeStyle = 'rgba(80,255,150,.6)'; g.lineWidth = 3; g.stroke();
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#9fb3a6'; g.font = '700 34px "SF Mono",Menlo,monospace'; g.fillText('$ANDR', 34, 62);
      g.fillStyle = '#5dff9a'; g.font = '800 70px Inter,Arial,sans-serif'; g.fillText(`▲ +${Math.round(v).toLocaleString('ru-RU')}%`, 30, 126);
      lab.needsUpdate = true;
    }
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lab, transparent: true, depthWrite: false, fog: false })); label.scale.set(1.7, 0.64, 1); grp.add(label);
    // сетка пола и стены
    const g1 = new THREE.GridHelper(44, 88, 0x1f6b3c, 0x123a22); g1.position.set(7, 0, -4); g1.material.transparent = true; g1.material.opacity = 0.55; grp.add(g1);
    const g2 = new THREE.GridHelper(44, 88, 0x1a5733, 0x0e2c1a); g2.rotation.x = Math.PI / 2; g2.position.set(7, 0, -4.5); g2.material.transparent = true; g2.material.opacity = 0.35; grp.add(g2);
    // бегущая строка
    const TK = ['ANDR ▲ +1900%', 'BTC ▲ 119 000', 'ETH ▲ 3 210', 'VAULT·19 ▲ ∞', 'LUCK ▲ 100%', 'LOVE ▲ всем', 'MONEY ▲ нам', 'P911 ▲ TURBO S'];
    const tick = tex(2048, 96, (g) => { g.fillStyle = '#020604'; g.fillRect(0, 0, 2048, 96); g.font = '700 54px "SF Mono",Menlo,monospace'; g.textBaseline = 'middle'; let x = 20; for (let r = 0; r < 2; r++) TK.forEach(s => { g.fillStyle = /▲/.test(s) ? '#47ff8e' : '#ff5470'; g.fillText(s, x, 50); x += g.measureText(s).width + 70; }); });
    tick.wrapS = THREE.RepeatWrapping; tick.repeat.set(2.2, 1);
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(40, 0.55), new THREE.MeshBasicMaterial({ map: tick, color: new THREE.Color(1.5, 1.5, 1.5), fog: false })); tape.position.set(7, 7.8, -4.4); grp.add(tape);
    // колокол (как у брокеров в «Волке»)
    const BELL = V(15.4, 6.6, 1.6);
    const bellRoot = new THREE.Group(); bellRoot.position.copy(BELL); grp.add(bellRoot);
    const brass = std({ color: 0xe0a94a, metalness: 1, roughness: 0.2, envMapIntensity: 1.3, emissive: 0x3a2200, emissiveIntensity: 0 });
    const prof = [[0.0, 0.56], [0.1, 0.56], [0.16, 0.53], [0.2, 0.46], [0.21, 0.33], [0.235, 0.2], [0.29, 0.08], [0.36, 0.0], [0.365, -0.025], [0.34, -0.02], [0.27, 0.06], [0.2, 0.3], [0.17, 0.48], [0.0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y));
    const swing = new THREE.Group(); bellRoot.add(swing);
    const bell = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), brass); bell.position.y = -0.6; swing.add(bell);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 10, 24), brass); crown.position.y = -0.02; swing.add(crown);
    const clap = new THREE.Group(); clap.position.y = -0.1; swing.add(clap);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), gold(0.3)); rod.position.y = -0.25; clap.add(rod);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), gold(0.3)); ball.position.y = -0.52; clap.add(ball);
    const steel = std({ color: 0x2a2c30, metalness: 1, roughness: 0.35, envMapIntensity: 0.8 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 7.1, 12), steel); pole.position.set(BELL.x + 0.85, 3.55, BELL.z); grp.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.07), steel); arm.position.set(BELL.x + 0.42, BELL.y + 0.02, BELL.z); grp.add(arm);
    const bglow = glow(new THREE.Color(1, 0.75, 0.35), 1.6, 0); bglow.position.copy(BELL).add(V(0, -0.35, 0)); grp.add(bglow);
    let rung = -1, flash = 0;
    const dm = new THREE.Object3D();
    function ring(now) { if (rung >= 0) return; rung = now; sfx.bell(); haptic('heavy'); setTimeout(() => haptic('success'), 220); rain(); flash = 1; }
    let lastS = 0, now = 0;
    return {
      grp, name: 'stock',
      update(s, dt, time) {
        now = time; lastS = s;
        const k = clamp(s / 0.72) * (N - 1);
        C.forEach((c, i) => {
          const a = easeOut(clamp(k - i + 1)); const yo = c.op * HS, yc = c.cl * HS;
          const top = lerp(yo, yc, a), y0 = Math.min(yo, top), h = Math.max(Math.abs(top - yo), 0.05);
          const vis = a > 0 ? 1 : 0; dm.position.set(c.x, y0 + h / 2, 0); dm.scale.set(vis, h * vis, vis); dm.rotation.set(0, 0, 0); dm.updateMatrix(); bodies.setMatrixAt(i, dm.matrix);
          const wl = c.lo * HS, wh = lerp(yo, c.hi * HS, a); dm.position.set(c.x, (wl + wh) / 2, 0); dm.scale.set(vis, Math.max(0.01, wh - wl) * vis, vis); dm.updateMatrix(); wicks.setMatrixAt(i, dm.matrix);
        });
        bodies.instanceMatrix.needsUpdate = wicks.instanceMatrix.needsUpdate = true;
        const kk = clamp(k / (N - 1)); const per = tubeRad * 6;
        tube.geometry.setDrawRange(0, Math.max(per, Math.floor(kk * tubeSeg) * per));
        const tp = curve.getPointAt(Math.min(0.999, kk)); tip.position.copy(tp); tip.scale.setScalar(0.7 + Math.sin(time * 8) * 0.08 + flash * 1.2);
        const v = kk > 0.995 ? 1900 : Math.min(1900, Math.max(0, Math.round((tp.y / HS - 1) * 10) * 10)); if (v !== labV) { labV = v; drawLab(v); }
        label.position.copy(tp).add(V(-0.2, 0.75, 0.3));
        tick.offset.x = (tick.offset.x + dt * 0.035) % 1;
        // колокол
        const pulse = rung < 0 && s > 0.7 ? 0.5 + 0.5 * Math.sin(time * 5) : 0;
        brass.emissiveIntensity = pulse * 0.9 + flash * 2; bglow.material.opacity = 0.25 * pulse + flash * 0.8;
        if (rung < 0 && s > 0.9) ring(time);
        if (rung >= 0) { const t = time - rung; const ang = 0.5 * Math.exp(-t * 0.9) * Math.sin(t * 5.2); swing.rotation.z = ang; clap.rotation.z = -ang * 1.6 * Math.exp(-t * 0.4); }
        flash = Math.max(0, flash - dt * 1.2);
        const f = 1 + flash * 1.8; bodies.material.color.setScalar(f); tube.material.color.setRGB(0.3 * f, 1.5 * f, 0.7 * f);
        setL(o, { k: [V(BELL.x - 2, 9, 5), BELL.clone(), 0xfff1d6, 30 + flash * 60, 0.45], a: [V(tp.x, tp.y + 0.5, 1.5), 0x3dff8a, 3 + flash * 6, 9], b: [V(BELL.x - 1, BELL.y + 0.5, 3), 0xffc070, 2.5 * (s > 0.6 ? 1 : 0.2), 8] });
      },
      cam(s) {
        const k = clamp(s / 0.72); const tp = curve.getPointAt(Math.min(0.999, k));
        const fp = V(tp.x - 2.4, tp.y * 0.55 + 1.3, 5.6), ft = V(tp.x - 0.2, tp.y * 0.8 + 0.3, 0);
        const intro = 1 - easeOut(range(s, 0, 0.12)); fp.add(V(-1.5 * intro, 2.5 * intro, 3 * intro));
        const bp = BELL.clone().add(V(-2.6, -0.2, 3.6)), bt = BELL.clone().add(V(-0.55, -0.55, 0));
        const b = ease(range(s, 0.72, 0.88));
        const shake = rung >= 0 ? Math.exp(-(now - rung) * 3) * 0.04 : 0;
        return { pos: fp.lerp(bp, b).add(V(Math.sin(now * 40) * shake, Math.cos(now * 37) * shake, 0)), tgt: ft.lerp(bt, b), fov: 44 };
      },
      tap() { if (lastS > 0.6 && rung < 0) { ring(now); return true; } return false; },
      busy: () => false,
    };
  }

  /* ══════════════ 2. ХРАНИЛИЩЕ: дверь сейфа, золотые слитки складываются в «19» ══════════════ */
  function vault(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const CY = 1.9, R = 1.55;
    const wallMat = std({ color: 0x2b2e33, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.55 });
    const sh = new THREE.Shape(); sh.moveTo(-9, 0); sh.lineTo(9, 0); sh.lineTo(9, 7.5); sh.lineTo(-9, 7.5); sh.lineTo(-9, 0);
    const hole = new THREE.Path(); hole.absarc(0, CY, R + 0.06, 0, Math.PI * 2, true); sh.holes.push(hole);
    const wall = new THREE.Mesh(new THREE.ShapeGeometry(sh, 48), wallMat); grp.add(wall);
    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, 0.9, 64, 1, true), std({ color: 0x3a3d42, metalness: 1, roughness: 0.35, side: THREE.BackSide, envMapIntensity: 0.6 }));
    tunnel.rotation.x = Math.PI / 2; tunnel.position.set(0, CY, -0.45); grp.add(tunnel);
    const chrome = std({ color: 0xb9bec6, metalness: 1, roughness: 0.22, envMapIntensity: 0.75 });
    const frame = new THREE.Mesh(new THREE.TorusGeometry(R + 0.1, 0.09, 16, 72), chrome); frame.position.set(0, CY, 0.03); grp.add(frame);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMat(0x101113, 0.8)); floor.rotation.x = -Math.PI / 2; floor.position.z = -6; grp.add(floor);
    // дверь
    const hinge = new THREE.Group(); hinge.position.set(-R - 0.02, CY, 0.02); grp.add(hinge);
    const door = new THREE.Group(); door.position.set(R + 0.02, 0, 0); hinge.add(door);
    const doorMat = std({ color: 0x8d939b, metalness: 1, roughness: 0.34, envMapIntensity: 0.6 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.5, 72), doorMat); disc.rotation.x = Math.PI / 2; door.add(disc);
    for (const [r, t] of [[1.25, 0.05], [0.95, 0.035], [0.55, 0.05]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 12, 72), chrome); ring.position.z = 0.25; door.add(ring); }
    const BN = 14; const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 14), chrome, BN); bolts.position.z = -0.12; door.add(bolts);
    const wheel = new THREE.Group(); wheel.position.z = 0.36; door.add(wheel);
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.045, 14, 48), chrome));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 24), chrome); hub.rotation.x = Math.PI / 2; wheel.add(hub);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.96, 10), chrome); sp.rotation.z = i * Math.PI / 3; wheel.add(sp); for (const e of [-1, 1]) { const kn = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), chrome); kn.position.set(Math.cos(i * Math.PI / 3 + Math.PI / 2) * 0.5 * e, Math.sin(i * Math.PI / 3 + Math.PI / 2) * 0.5 * e, 0); wheel.add(kn); } }
    for (const y of [0.9, -0.9]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 16), chrome); h.position.set(-R - 0.02, y, 0); door.add(h); }
    // свет изнутри
    const shine = glow(new THREE.Color(1.0, 0.72, 0.3), 5.5, 0); shine.position.set(0, CY, -1.2); grp.add(shine);
    const halo = glow(new THREE.Color(1.0, 0.6, 0.2), 7, 0); halo.position.set(0, 2.2, -12.5); grp.add(halo);
    // слитки
    const ingotT = tex(512, 256, (g) => {
      const gr = g.createLinearGradient(0, 0, 512, 256); gr.addColorStop(0, '#b8862c'); gr.addColorStop(.45, '#f7d585'); gr.addColorStop(1, '#a87623');
      g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = 'rgba(110,72,16,.7)'; g.lineWidth = 5; g.beginPath(); g.roundRect(26, 22, 460, 212, 18); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const eng = (t, y, f) => { g.font = f; g.fillStyle = 'rgba(255,246,210,.75)'; g.fillText(t, 256, y + 2); g.fillStyle = 'rgba(96,60,10,.85)'; g.fillText(t, 256, y); };
      eng(NAME.toUpperCase(), 78, '800 56px "Times New Roman",Georgia,serif'); eng('999.9', 140, '700 48px "Times New Roman",Georgia,serif'); eng('FINE GOLD · 1 KG · №19', 196, '600 26px "Times New Roman",Georgia,serif');
      g.fillStyle = '#c99a3c'; g.fillRect(0, 0, 14, 256);
    });
    const ig = new THREE.BoxGeometry(0.42, 0.12, 0.2); { const P = ig.attributes.position, U = ig.attributes.uv; for (let i = 0; i < P.count; i++) { if (P.getY(i) > 0) { P.setX(i, P.getX(i) * 0.84); P.setZ(i, P.getZ(i) * 0.74); } if (i < 8 || i >= 12) U.setXY(i, 0.012, 0.5); } ig.computeVertexNormals(); }
    const ingotMat = std({ map: ingotT, metalness: 1, roughness: 0.3, envMapIntensity: 1.9 });
    const slots = [];
    const pile = (cx, cz, rot) => { for (let L = 0; L < 5; L++) { const nx = 5 - L, nz = Math.max(1, 3 - Math.floor(L / 2)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) slots.push({ p: V(cx + (i - (nx - 1) / 2) * 0.45, 0.06 + L * 0.12, cz + (j - (nz - 1) / 2) * 0.24), r: rot }); } };
    pile(-1.3, -12.6, 0.05); pile(1.3, -12.6, -0.05); pile(-4.6, -12.2, 0.4); pile(4.6, -12.2, -0.4);
    // «19» из слитков: пиксельный шрифт 5×7, на пиксель — два слитка
    const F = { '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'], '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'] };
    const form = []; const digits = String(19).split('');
    digits.forEach((d, di) => { const cx = (di - (digits.length - 1) / 2) * 2.6; F[d].forEach((row, r) => row.split('').forEach((ch, c) => { if (ch !== '#') return; for (let sub = 0; sub < 2; sub++) form.push(V(cx + (c - 2) * 0.45, 0.6 + (13 - (r * 2 + sub)) * 0.235, -10.4)); })); });
    // берём верхние слитки дальних куч
    const rear = slots.map((s, i) => ({ s, i })).filter(e => e.s.p.z < -11).sort((a, b) => b.s.p.y - a.s.p.y);
    const movers = form.map((f, j) => { const e = rear[j % rear.length]; return { from: e.s, to: f, idx: e.i, d: j * 0.003 + rnd() * 0.008, done: false }; });
    const moving = new Map(movers.map(m => [m.idx, m]));
    const bars = new THREE.InstancedMesh(ig, ingotMat, slots.length); grp.add(bars);
    const dm = new THREE.Object3D(); const _p = V(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(); const qf = new THREE.Quaternion(), qt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const place = (i, p, q) => { dm.position.copy(p); dm.quaternion.copy(q); dm.scale.setScalar(1); dm.updateMatrix(); bars.setMatrixAt(i, dm.matrix); };
    slots.forEach((s, i) => place(i, s.p, qf.setFromAxisAngle(Y, s.r)));
    const flags = {}; let lastWheel = 0, clinks = 0, now = 0;
    return {
      grp, name: 'vault',
      update(s, dt, time) {
        now = time;
        const wk = ease(range(s, 0.1, 0.3)); wheel.rotation.z = -wk * Math.PI * 3;
        const wq = Math.floor(wk * 18); if (wq !== lastWheel && wk > 0 && wk < 1) { lastWheel = wq; sfx.click(); }
        const bk = easeOut(range(s, 0.29, 0.35));
        for (let i = 0; i < BN; i++) { const a = i / BN * Math.PI * 2; const r = R + 0.12 - bk * 0.36; dm.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); dm.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2); dm.scale.setScalar(1); dm.updateMatrix(); bolts.setMatrixAt(i, dm.matrix); }
        bolts.instanceMatrix.needsUpdate = true;
        if (!flags.bolt && bk > 0.5) { flags.bolt = 1; sfx.thunk(); haptic('heavy'); }
        const dk = ease(range(s, 0.36, 0.56)); hinge.rotation.y = -dk * 1.95;
        if (!flags.creak && dk > 0.02) { flags.creak = 1; sfx.creak(1.8); }
        if (!flags.whoosh && dk > 0.5) { flags.whoosh = 1; sfx.whoosh(1.2, 300, 1800, 0.18); haptic('medium'); }
        shine.material.opacity = 0.42 * dk * (1 - range(s, 0.5, 0.62)); shine.scale.setScalar(3.5 + dk * 2);
        // слитки летят в «19»
        let cnt = 0;
        movers.forEach(m => {
          const t = range(s, 0.62 + m.d, 0.62 + m.d + 0.12), e = ease(t);
          const p = _p.copy(m.from.p).lerp(m.to, e); p.y += Math.sin(Math.PI * e) * 1.4;
          const q = _q1.setFromAxisAngle(Y, m.from.r).slerp(qt, e);
          q.multiply(_q2.setFromAxisAngle(Y, (1 - e) * Math.PI * 2 * (m.idx % 2 ? 1 : -1)));
          place(m.idx, p, q);
          if (t >= 1 && !m.done) { m.done = true; if (clinks < 30) { clinks++; sfx.clink(2500 + rnd() * 1200); } if (++cnt < 2) haptic('light'); }
          if (t < 1) m.done = false;
        });
        bars.instanceMatrix.needsUpdate = true;
        if (!flags.formed && s > 0.84) { flags.formed = 1; sfx.chord(); haptic('success'); }
        const inn = ease(range(s, 0.5, 0.7)); halo.material.opacity = 0.22 * inn;
        setL(o, { k: [V(1.5, 6.5, 6).lerp(V(0.5, 6.5, -2.5), inn), V(0, CY, 0).lerp(V(0, 2.2, -10.4), inn), 0xfff0d8, lerp(16 * (1 - 0.6 * dk), 36, inn), lerp(0.5, 0.42, inn)], a: [V(0, 4.2, -7.5), 0xffb347, 1 + dk * 14, 18], b: [V(0, 2.4, -8), 0xffd48a, dk * 5, 10] });
      },
      cam(s) {
        const t1 = ease(range(s, 0, 0.3)), t2 = ease(range(s, 0.5, 0.72));
        const pos = V(0.6, CY + 0.3, 7.5).lerp(V(0.15, CY, 4.2), t1).lerp(V(0, 2.3, -0.8), t2);
        const tgt = V(0, CY, 0).lerp(V(0, 2.2, -10.4), t2);
        const drift = range(s, 0.8, 1); pos.add(V(Math.sin(now * 0.4) * 0.25 * drift, 0, 0.2 * drift));
        return { pos, tgt, fov: 46, pf: lerp(1.55, 1.18, t2) };
      },
      tap() { return false; }, busy: () => false,
    };
  }

  /* ══════════════ 3. СЛОТ-МАШИНА: дёргаем ручку → 19 · 19 · 19 → монеты ══════════════ */
  function slot(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const lacq = std({ color: 0x6a0c16, metalness: 0.35, roughness: 0.22, envMapIntensity: 0.9 });
    const black = std({ color: 0x0c0c0f, metalness: 0.4, roughness: 0.3, envMapIntensity: 0.6 });
    const G = gold(0.22, 1.1);
    const box = (w, h, d, m, x, y, z, r = 0.04) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); b.position.set(x, y, z); grp.add(b); return b; };
    box(2.0, 1.05, 1.1, lacq, 0, 0.525, 0);                         // низ
    box(2.0, 0.34, 0.95, black, 0, 2.08, -0.05); box(2.0, 0.3, 0.95, black, 0, 1.18, -0.05); // над и под окном
    box(0.25, 0.62, 0.95, black, -0.875, 1.62, -0.05); box(0.25, 0.62, 0.95, black, 0.875, 1.62, -0.05);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.62), std({ color: 0x050505, roughness: 0.9 })); back.position.set(0, 1.62, -0.48); grp.add(back);
    for (const [w, h, x, y] of [[1.6, 0.06, 0, 1.96], [1.6, 0.06, 0, 1.28], [0.06, 0.74, -0.78, 1.62], [0.06, 0.74, 0.78, 1.62]]) box(w, h, 0.08, G, x, y, 0.44, 0.02);
    box(2.12, 0.78, 0.8, G, 0, 2.64, -0.08, 0.08);                    // верхушка
    box(2.06, 0.08, 1.16, G, 0, 1.06, 0, 0.03);                       // кант
    const tray = box(1.2, 0.16, 0.34, G, 0, 0.3, 0.62, 0.04);
    // табло JACKPOT
    const mq = tex(1024, 256, (g) => { g.fillStyle = '#1a0306'; g.fillRect(0, 0, 1024, 256); const gr = g.createLinearGradient(0, 40, 0, 216); gr.addColorStop(0, '#fff3c2'); gr.addColorStop(.5, '#ffc93d'); gr.addColorStop(1, '#ff8a1e'); g.fillStyle = gr; g.font = '900 150px Impact,"Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('JACKPOT', 512, 134); });
    const marquee = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshBasicMaterial({ map: mq, color: new THREE.Color(0.6, 0.6, 0.6), fog: false })); marquee.position.set(0, 2.64, 0.33); grp.add(marquee);
    // барабаны
    const SYM = ['19', 'cherry', '7', 'BAR', '$', 'gem', '★', '₿'], NS = SYM.length;
    const reelT = tex(2048, 340, (g) => {
      g.fillStyle = '#e8e1cf'; g.fillRect(0, 0, 2048, 340);
      SYM.forEach((s, k) => {
        g.save(); g.translate((k + 0.5) * 256, 170); g.rotate(-Math.PI / 2);
        g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(-170, 126, 340, 3);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (s === '19') { const gr = g.createLinearGradient(0, -80, 0, 80); gr.addColorStop(0, '#fff0b0'); gr.addColorStop(.5, '#e7a92a'); gr.addColorStop(1, '#a86b12'); g.fillStyle = gr; g.strokeStyle = '#5a3606'; g.lineWidth = 8; g.font = '900 170px Impact,"Arial Black",sans-serif'; g.strokeText('19', 0, 8); g.fillText('19', 0, 8); }
        else if (s === '7') { g.fillStyle = '#d0101e'; g.strokeStyle = '#4a0008'; g.lineWidth = 8; g.font = '900 190px Impact,"Arial Black",sans-serif'; g.strokeText('7', 0, 10); g.fillText('7', 0, 10); }
        else if (s === 'BAR') { g.fillStyle = '#111'; g.fillRect(-120, -48, 240, 96); g.fillStyle = '#f5c242'; g.font = '900 78px Impact,"Arial Black",sans-serif'; g.fillText('BAR', 0, 6); }
        else if (s === '$') { g.fillStyle = '#12a150'; g.strokeStyle = '#05381b'; g.lineWidth = 7; g.font = '900 180px Impact,"Arial Black",sans-serif'; g.strokeText('$', 0, 8); g.fillText('$', 0, 8); }
        else if (s === '★') { g.fillStyle = '#ffbf1f'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 36 : 84, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.strokeStyle = '#8a5a00'; g.lineWidth = 6; g.stroke(); }
        else if (s === '₿') { g.fillStyle = '#f7931a'; g.beginPath(); g.arc(0, 0, 82, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '900 110px Arial'; g.fillText('₿', 0, 6); }
        else if (s === 'gem') { g.fillStyle = '#29b6f6'; g.beginPath(); g.moveTo(0, 86); g.lineTo(-86, -14); g.lineTo(-48, -66); g.lineTo(48, -66); g.lineTo(86, -14); g.closePath(); g.fill(); g.strokeStyle = '#0b4f75'; g.lineWidth = 6; g.stroke(); g.beginPath(); g.moveTo(-86, -14); g.lineTo(86, -14); g.moveTo(-26, -66); g.lineTo(0, 86); g.lineTo(26, -66); g.stroke(); }
        else if (s === 'cherry') { g.strokeStyle = '#2e7d32'; g.lineWidth = 9; g.beginPath(); g.moveTo(-36, 20); g.quadraticCurveTo(-10, -60, 30, -80); g.moveTo(40, 30); g.quadraticCurveTo(30, -40, 30, -80); g.stroke(); g.fillStyle = '#d81b2c'; for (const [x, y] of [[-40, 44], [42, 52]]) { g.beginPath(); g.arc(x, y, 42, 0, 7); g.fill(); } g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(-54, 30, 10, 0, 7); g.arc(28, 38, 10, 0, 7); g.fill(); }
        g.restore();
      });
    });
    const reelMat = std({ map: reelT, emissive: 0xffffff, emissiveMap: reelT, emissiveIntensity: 0.1, roughness: 0.45, metalness: 0, envMapIntensity: 0.3 });
    const reels = [-0.5, 0, 0.5].map((x, i) => {
      const piv = new THREE.Group(); piv.position.set(x, 1.62, 0.0); grp.add(piv);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.44, 48, 1, false), reelMat); m.rotation.z = -Math.PI / 2; piv.add(m);
      const start = -((([2, 3, 4][i]) + 0.5) / NS) * Math.PI * 2;
      return { piv, phi: start, from: start, to: start, t0: 0, dur: 0 };
    });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.62), std({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0, envMapIntensity: 1.4, depthWrite: false })); glass.position.set(0, 1.62, 0.43); grp.add(glass);
    // лампочки
    const BP = []; const c = new THREE.Color();
    for (let i = 0; i < 14; i++) { BP.push(V(-0.98 + i * (1.96 / 13), 3.05, 0.3)); BP.push(V(-0.98 + i * (1.96 / 13), 2.24, 0.34)); }
    for (let i = 0; i < 7; i++) { BP.push(V(-0.86, 1.32 + i * 0.1, 0.49)); BP.push(V(0.86, 1.32 + i * 0.1, 0.49)); }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), BP.length);
    const dm = new THREE.Object3D(); BP.forEach((p, i) => { dm.position.copy(p); dm.updateMatrix(); bulbs.setMatrixAt(i, dm.matrix); bulbs.setColorAt(i, new THREE.Color(1, 1, 1)); }); grp.add(bulbs);
    // ручка
    const lever = new THREE.Group(); lever.position.set(1.08, 1.35, 0.05); grp.add(lever);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 24), G); boss.rotation.z = Math.PI / 2; lever.add(boss);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.05, 12), std({ color: 0xd9dde3, metalness: 1, roughness: 0.15, envMapIntensity: 1.2 })); arm.position.set(0.08, 0.5, 0); lever.add(arm);
    const knobMat = std({ color: 0xd10f1f, metalness: 0.1, roughness: 0.12, envMapIntensity: 1.2, emissive: 0x500006, emissiveIntensity: 0 });
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 18), knobMat); knob.position.set(0.08, 1.05, 0); lever.add(knob);
    lever.rotation.x = -0.12;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMat(0x0a0a0b, 0.3)); floor.rotation.x = -Math.PI / 2; grp.add(floor);
    // монеты
    const CN = 150; const coinMat = gold(0.26, 1.2);
    const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 0.013, 20), coinMat, CN); grp.add(coins); coins.frustumCulled = false;
    const CD = Array.from({ length: CN }, () => ({ on: false, p: V(), v: V(), r: V(), w: V(), rest: false }));
    CD.forEach((c, i) => { dm.position.set(0, -5, 0); dm.updateMatrix(); coins.setMatrixAt(i, dm.matrix); });
    let pulled = -1, jack = -1, spawnN = 0, lastClink = 0, lastS = 0, now = 0, ticks = 0;
    function pull(t) {
      if (pulled >= 0) return; pulled = t; sfx.thunk(); haptic('heavy');
      reels.forEach((r, i) => { r.from = r.phi; const turns = 5 + i * 2; r.to = Math.ceil((r.phi + turns * Math.PI * 2) / (Math.PI * 2)) * Math.PI * 2 - (0.5 / NS) * Math.PI * 2; r.t0 = t + 0.3; r.dur = 1.3 + i * 0.5; });
    }
    return {
      grp, name: 'slot',
      update(s, dt, time) {
        now = time; lastS = s;
        if (pulled < 0 && s > 0.42) pull(time);
        // ручка
        const lt = pulled >= 0 ? time - pulled : -1;
        lever.rotation.x = -0.12 + (lt >= 0 ? (lt < 0.25 ? easeOut(lt / 0.25) : 1 - easeOut(clamp((lt - 0.25) / 0.5))) * 1.25 : 0);
        knobMat.emissiveIntensity = pulled < 0 && s > 0.15 ? 0.6 + 0.6 * Math.sin(time * 6) : 0;
        // барабаны
        let spinning = false;
        reels.forEach((r, i) => {
          if (pulled >= 0 && r.dur) {
            const k = clamp((time - r.t0) / r.dur); if (k < 1) spinning = true;
            const e = 1 - Math.pow(1 - k, 2.4); const over = k < 1 ? 0 : 0; r.phi = lerp(r.from, r.to, e) + over;
            if (k >= 1 && !r.stopped) { r.stopped = true; sfx.thunk(); haptic('medium'); }
          }
          r.piv.rotation.x = r.phi;
        });
        if (spinning && Math.floor(time * 14) !== ticks) { ticks = Math.floor(time * 14); sfx.click(); }
        if (jack < 0 && reels.every(r => r.stopped)) { jack = time; sfx.jingle(); haptic('success'); setTimeout(() => sfx.jingle(), 650); rain(); }
        // монеты
        if (jack >= 0) {
          const want = Math.min(CN, Math.floor((time - jack) * 48));
          while (spawnN < want) { const c = CD[spawnN++]; c.on = true; c.rest = false; c.p.set((rnd() - 0.5) * 0.7, 0.42, 0.72); c.v.set((rnd() - 0.5) * 1.6, 0.8 + rnd() * 1.4, 1.0 + rnd() * 1.6); c.r.set(rnd() * 6, rnd() * 6, rnd() * 6); c.w.set((rnd() - .5) * 18, (rnd() - .5) * 18, (rnd() - .5) * 18); }
          let hits = 0;
          CD.forEach((c, i) => {
            if (!c.on || c.rest) return;
            c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); c.r.addScaledVector(c.w, dt);
            if (c.p.y < 0.007) { c.p.y = 0.007; if (Math.abs(c.v.y) > 0.6) hits++; c.v.y = -c.v.y * 0.32; c.v.x *= 0.7; c.v.z *= 0.7; c.w.multiplyScalar(0.6); if (Math.abs(c.v.y) < 0.25 && c.v.length() < 0.35) { c.rest = true; c.r.x = 0; c.r.z = 0; } }
            dm.position.copy(c.p); dm.rotation.set(c.r.x, c.r.y, c.r.z); dm.updateMatrix(); coins.setMatrixAt(i, dm.matrix);
          });
          coins.instanceMatrix.needsUpdate = true;
          if (hits && time - lastClink > 0.05) { lastClink = time; sfx.clink(2600 + rnd() * 1800); }
        }
        // лампочки
        const sp = jack >= 0 ? 14 : spinning ? 9 : 2.5;
        BP.forEach((p, i) => { const on = jack >= 0 ? ((Math.floor(time * 8) + i) % 2) : ((Math.floor(time * sp) + i) % 5 === 0 ? 1 : 0.25); c.setRGB(2.6 * (0.3 + on * 0.7), 1.7 * (0.3 + on * 0.7), 0.5 * (0.3 + on * 0.7)); bulbs.setColorAt(i, c); });
        bulbs.instanceColor.needsUpdate = true;
        const jk = jack >= 0 ? 0.5 + 0.5 * Math.sin((time - jack) * 18) : 0;
        marquee.material.color.setScalar(0.6 + (jack >= 0 ? 1.4 + jk * 0.8 : spinning ? 0.4 : 0));
        setL(o, { k: [V(0.5, 5.5, 4.2), V(0, 1.2, 0), 0xfff4e0, 20, 0.5], a: [V(0, 2.0, 1.3), 0xffc070, 0.3 + jk * 1.2, 3], b: [V(-2.5, 2.8, -2.2), 0xff2244, 5, 10] });
      },
      cam(s) {
        const a = ease(range(s, 0, 0.25)), b = ease(range(s, 0.62, 0.95));
        const pos = V(-0.6, 2.4, 7.2).lerp(V(0.25, 1.85, 3.6), a).lerp(V(1.9, 1.25, 4.3), b);
        const tgt = V(0, 1.7, 0).lerp(V(0, 1.62, 0.2), a).lerp(V(0, 0.7, 0.6), b);
        if (jack >= 0) { const sh = Math.exp(-(now - jack) * 2.5) * 0.025; pos.x += Math.sin(now * 43) * sh; pos.y += Math.cos(now * 39) * sh; }
        return { pos, tgt, fov: 42 };
      },
      tap() { if (lastS > 0.12 && pulled < 0) { pull(now); return true; } return false; },
      busy: () => pulled >= 0 && jack < 0,
    };
  }

  /* ══════════════ 4. ТОРТ ИЗ ПАЧЕК: 19 свечей, задуваем в микрофон ══════════════ */
  function cake(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMat(0x0b0a09, 0.55)); floor.rotation.x = -Math.PI / 2; grp.add(floor);
    const cloth = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.62, 64), std({ color: 0x120d0b, roughness: 0.9, envMapIntensity: 0.2 })); cloth.position.y = 0.31; grp.add(cloth);
    const G = gold(0.2, 1.1);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.15, 0.05, 64), G); stand.position.y = 0.88; grp.add(stand);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.26, 24), G); stem.position.y = 0.74; grp.add(stem);
    // пачки: лицевая сторона — купюра, остальное — торцы бумаги
    const bt = tex(512, 512, (g) => {
      g.fillStyle = '#efe7d2'; g.fillRect(0, 0, 512, 512);
      g.save(); g.translate(225, 256); g.rotate(-Math.PI / 2); g.drawImage(billCanvas, -256, -225, 512, 450); g.restore();
      g.fillStyle = '#e4dcc4'; g.fillRect(460, 0, 52, 512); g.fillStyle = 'rgba(120,110,80,.35)'; for (let y = 0; y < 512; y += 4) g.fillRect(460, y, 52, 1);
      g.fillStyle = '#d9b55a'; g.fillRect(0, 230, 450, 52); g.fillStyle = 'rgba(80,50,10,.6)'; g.font = '700 26px Arial'; g.textAlign = 'center'; g.fillText('$ 10 000', 225, 265);
    });
    const bg = new THREE.BoxGeometry(0.17, 0.42, 0.06); { const U = bg.attributes.uv; for (let i = 0; i < U.count; i++) { if (i >= 16 && i < 20) U.setX(i, U.getX(i) * 0.88); else U.setXY(i, 0.92 + U.getX(i) * 0.07, U.getY(i)); } }
    const TIERS = [[0.95, 0.91], [0.68, 1.33], [0.42, 1.75]];
    const slots = []; TIERS.forEach(([r, y]) => { const n = Math.floor(Math.PI * 2 * r / 0.165); for (let i = 0; i < n; i++) slots.push({ a: i / n * Math.PI * 2, r, y }); });
    const bundles = new THREE.InstancedMesh(bg, std({ map: bt, roughness: 0.7, metalness: 0, envMapIntensity: 0.35 }), slots.length); grp.add(bundles);
    const dm = new THREE.Object3D();
    slots.forEach((s, i) => { dm.position.set(Math.sin(s.a) * (s.r + 0.03), s.y + 0.21, Math.cos(s.a) * (s.r + 0.03)); dm.rotation.set(0, s.a, 0); dm.updateMatrix(); bundles.setMatrixAt(i, dm.matrix); });
    const velvet = std({ color: 0x0c3a22, roughness: 0.85, metalness: 0, envMapIntensity: 0.25 });
    TIERS.forEach(([r, y]) => {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.42, 48), velvet); core.position.y = y + 0.21; grp.add(core);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.075, r + 0.075, 0.07, 64, 1, true), G); band.position.y = y + 0.21; grp.add(band);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.018, 8, 64), G); lip.rotation.x = Math.PI / 2; lip.position.y = y + 0.42; grp.add(lip);
    });
    // свечи
    const TOP = 2.17, CR = 0.3, NC = 19;
    const candles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.017, 0.017, 0.22, 10), std({ color: 0xfff1d8, roughness: 0.55, emissive: 0x2a1a05, emissiveIntensity: 0.6, envMapIntensity: 0.3 }), NC); grp.add(candles);
    const FP = new Float32Array(NC * 3), base = [];
    for (let i = 0; i < NC; i++) { const a = i / NC * Math.PI * 2; const p = V(Math.sin(a) * CR, TOP + 0.11, Math.cos(a) * CR); dm.position.copy(p); dm.rotation.set(0, 0, 0); dm.updateMatrix(); candles.setMatrixAt(i, dm.matrix); base.push(V(p.x, TOP + 0.26, p.z)); }
    const flameT = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 78, 2, 64, 70, 60); r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(.25, 'rgba(255,200,90,.9)'); r.addColorStop(.6, 'rgba(255,110,20,.35)'); r.addColorStop(1, 'rgba(255,80,0,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(64, 70, 34, 56, 0, 0, 7); g.fill(); });
    const fGeo = new THREE.BufferGeometry(); fGeo.setAttribute('position', new THREE.BufferAttribute(FP, 3));
    const flames = new THREE.Points(fGeo, new THREE.PointsMaterial({ map: flameT, size: 0.15, color: new THREE.Color(2.2, 1.6, 0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); flames.frustumCulled = false; grp.add(flames);
    const SN = NC * 5, SP = new Float32Array(SN * 3), SD = [];
    for (let i = 0; i < SN; i++) SD.push({ i: i % NC, t: -1, o: rnd() });
    const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(SP, 3));
    const smoke = new THREE.Points(sGeo, new THREE.PointsMaterial({ map: glowTex, size: 0.16, color: 0x9a9a9a, transparent: true, opacity: 0, depthWrite: false, fog: false })); smoke.frustumCulled = false; grp.add(smoke);
    // «19» сверху
    let topper = null;
    // конфетти
    const KN = 220, confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.028), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0xffffff }), KN); confetti.frustumCulled = false; grp.add(confetti);
    const KD = Array.from({ length: KN }, () => ({ p: V(0, -9, 0), v: V(), r: V(rnd() * 6, rnd() * 6, rnd() * 6), w: V((rnd() - .5) * 14, (rnd() - .5) * 14, (rnd() - .5) * 14) }));
    const pal = [[1.6, .35, .5], [1.6, 1.3, .3], [.3, 1.4, .6], [.35, .8, 1.6], [1.5, 1.5, 1.5], [1.6, .8, .2]];
    KD.forEach((k, i) => { const c = pal[i % pal.length]; confetti.setColorAt(i, new THREE.Color(c[0], c[1], c[2])); dm.position.copy(k.p); dm.updateMatrix(); confetti.setMatrixAt(i, dm.matrix); });
    // кнопка «задуть»
    const btn = document.getElementById('blow');
    let blown = -1, lastS = 0, now = 0, mic = null;
    function blow(t) {
      if (blown >= 0) return; blown = t ?? now; sfx.whoosh(0.9, 500, 1400, 0.3); haptic('heavy');
      setTimeout(() => { sfx.chord(); haptic('success'); rain(); }, 700);
      KD.forEach(k => { k.p.set((rnd() - .5) * 0.4, TOP + 0.3, (rnd() - .5) * 0.4); const a = rnd() * 6.28, sp = 1.6 + rnd() * 2.6; k.v.set(Math.cos(a) * sp * 0.6, 3.2 + rnd() * 2.6, Math.sin(a) * sp * 0.6); });
      if (mic) { try { mic.stream.getTracks().forEach(t => t.stop()); } catch (e) {} mic = null; }
      btn && btn.classList.remove('on');
    }
    async function listen() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw 0;
        const a = A(); const ctx = a ? a.ctx : new (window.AudioContext || window.webkitAudioContext)();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
        mic = { stream, an, buf: new Float32Array(an.fftSize), hot: 0, t0: now };
        btn && btn.classList.add('listen');
      } catch (e) { blow(); }
    }
    if (btn) btn.onclick = () => { if (blown >= 0) return; haptic('light'); if (mic) blow(); else listen(); };
    return {
      grp, name: 'cake',
      update(s, dt, time) {
        now = time; lastS = s;
        if (!topper) { const font = getFont(); if (font) { const tg = new X.TextGeometry('19', { font, size: 0.2, depth: 0.04, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 }); tg.computeBoundingBox(); tg.translate(-(tg.boundingBox.max.x + tg.boundingBox.min.x) / 2, 0, -0.02); topper = new THREE.Mesh(tg, G); topper.position.y = TOP; grp.add(topper); } }
        if (topper) topper.rotation.y = time * 0.6;
        // микрофон
        if (mic) { mic.an.getFloatTimeDomainData(mic.buf); let e = 0; for (const v of mic.buf) e += v * v; e = Math.sqrt(e / mic.buf.length); mic.hot = e > 0.09 ? mic.hot + 1 : Math.max(0, mic.hot - 1); if (mic.hot > 5) blow(); }
        if (btn) btn.classList.toggle('on', blown < 0 && s > 0.2 && s < 0.97);
        if (blown < 0 && s > 0.8) blow();
        // пламя
        const bt = blown >= 0 ? time - blown : -1;
        for (let i = 0; i < NC; i++) {
          const out = bt >= 0 && bt > (i / NC) * 0.35; const b = base[i];
          FP[i * 3] = b.x + Math.sin(time * 13 + i) * 0.006; FP[i * 3 + 1] = out ? -50 : b.y + Math.sin(time * 17 + i * 2) * 0.008; FP[i * 3 + 2] = b.z;
        }
        fGeo.attributes.position.needsUpdate = true; flames.material.size = 0.14 + Math.sin(time * 21) * 0.008;
        // дым
        smoke.material.opacity = bt >= 0 ? 0.45 * (1 - clamp((bt - 1.5) / 2.5)) : 0;
        if (bt >= 0) { SD.forEach((d, j) => { const life = bt - (d.i / NC) * 0.35 - d.o * 0.4; const b = base[d.i]; if (life < 0) { SP[j * 3 + 1] = -50; return; } SP[j * 3] = b.x + Math.sin(life * 3 + d.o * 6) * 0.05 * life; SP[j * 3 + 1] = b.y + life * 0.35; SP[j * 3 + 2] = b.z + Math.cos(life * 2.4 + d.o * 6) * 0.05 * life; }); sGeo.attributes.position.needsUpdate = true; }
        // конфетти
        if (bt >= 0 && bt < 9) { KD.forEach((k, i) => { k.v.y -= 3.2 * dt; k.v.multiplyScalar(1 - dt * 0.9); if (k.v.y < -0.9) k.v.y = -0.9; k.p.addScaledVector(k.v, dt); k.r.addScaledVector(k.w, dt); if (k.p.y < 0.63 && Math.hypot(k.p.x, k.p.z) < 2.2) { k.p.y = 0.63; k.v.set(0, 0, 0); k.w.set(0, 0, 0); } else if (k.p.y < 0.01) { k.p.y = 0.01; k.v.set(0, 0, 0); k.w.set(0, 0, 0); } dm.position.copy(k.p); dm.rotation.set(k.r.x, k.r.y, k.r.z); dm.updateMatrix(); confetti.setMatrixAt(i, dm.matrix); }); confetti.instanceMatrix.needsUpdate = true; }
        const fl = blown < 0 ? 1 : 1 - clamp(bt / 0.4);
        setL(o, { k: [V(1.2, 6.5, 4.5), V(0, 1.6, 0), 0xffe9cc, 10 + (1 - fl) * 30, 0.42], a: [V(0, TOP + 0.45, 0), 0xffa040, fl * (2.4 + Math.sin(time * 23) * 0.25 + Math.sin(time * 37) * 0.15), 5], b: [V(-2.5, 2.6, -2), 0x5a7dff, 3 + (1 - fl) * 4, 10] });
      },
      cam(s) {
        const a = ease(range(s, 0, 0.3)), b = ease(range(s, 0.62, 1));
        const pos = V(0, 2.9, 6.5).lerp(V(0, 2.55, 2.6), a);
        const tgt = V(0, 1.6, 0).lerp(V(0, 2.05, 0), a);
        const ang = b * 0.9; const orbit = V(Math.sin(ang) * 4.4, 2.7, Math.cos(ang) * 4.4);
        pos.lerp(orbit, b); tgt.lerp(V(0, 1.55, 0), b);
        return { pos, tgt, fov: 42 };
      },
      tap() { if (lastS > 0.2 && blown < 0) { blow(); return true; } return false; },
      busy: () => false,
    };
  }

  const list = [stock(OFF(0)), vault(OFF(1)), slot(OFF(2)), cake(OFF(3))];
  list.forEach(s => s.grp.visible = false);
  let cur = -1;
  const tmp = V();
  return {
    list,
    // q ∈ [0,1] — прогресс после Порше; возвращает камеру
    update(q, dt, time, portrait, camera) {
      const idx = Math.min(list.length - 1, Math.floor(q * list.length));
      const s = clamp(q * list.length - idx);
      if (idx !== cur) { if (cur >= 0) list[cur].grp.visible = false; cur = idx; list[cur].grp.visible = true; sfx.whoosh(0.7, 250, 2200, 0.14); }
      const S = list[cur]; S.update(s, dt, time);
      const c = S.cam(s); const o = S.grp.position;
      // на вертикальном экране отходим назад и чуть шире объектив
      tmp.copy(c.pos).sub(c.tgt).multiplyScalar(lerp(1, c.pf ?? 1.55, portrait));
      camera.position.copy(c.tgt).add(tmp).add(o); camera.lookAt(tmp.copy(c.tgt).add(o));
      const fov = c.fov + portrait * 10; if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
      return s;
    },
    leave() { if (cur >= 0) list[cur].grp.visible = false; cur = -1; restore(); const b = document.getElementById('blow'); b && b.classList.remove('on'); },
    tap() { return cur >= 0 ? list[cur].tap() : false; },
    showAll(v) { list.forEach((s, i) => s.grp.visible = v || i === cur); },
  };
}
