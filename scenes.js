// Сцены после Порше: биржа → слот-машина → торт. Без звука.
// Связки: камера выныривает из экрана телефона в свечи графика; после звона из колокола падает монета,
// камера летит за ней прямо в прорезь автомата; автомат выплёвывает купюры, камера летит за одной,
// и она встаёт в стенку торта из купюр.
// Свет не создаём новый: берём три лампы машины (key/rimA/rimB) и переставляем их,
// чтобы число источников не менялось и шейдеры не пересобирались на лету.

export function createPost(X) {
  const { THREE, scene, ENV, RoundedBoxGeometry, haptic, billCanvas, lights, getFont, rain, NAME } = X;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const range = (p, a, b) => clamp((p - a) / (b - a));
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeIn = t => t * t;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const rnd = (s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(1906);
  const std = o => new THREE.MeshStandardMaterial({ envMap: ENV, ...o });
  const GOLD = 0xffcf73;
  const gold = (r = 0.24, e = 1) => std({ color: GOLD, metalness: 1, roughness: r, envMapIntensity: e });
  const tex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { g, c, draw }; return t; };
  const glowTex = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const glow = (col, s, op = 1) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); sp.scale.setScalar(s); return sp; };
  if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
  // плавно гасим всё окружение сцены (когда камера уходит за монетой/купюрой в темноту)
  // «свет гаснет / зажигается»: полноэкранная чёрная плёнка поверх окружения сцены.
  // Монета, купюра-герой и дождь из купюр рисуются ПОСЛЕ неё (renderOrder 100) и остаются яркими.
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { a: { value: 0 } },
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float a; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
    transparent: true, depthTest: false, depthWrite: false }));
  dark.frustumCulled = false; dark.renderOrder = 50; dark.layers.set(1); dark.visible = false; scene.add(dark);
  let darkK = 1;
  function fader(root) { return k => { darkK = k; root.visible = k > 0.003; }; }
  const above = m => { (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => { x.transparent = true; x.forceSinglePass = true; }); m.renderOrder = 100; return m; };

  /* ───── общие предметы для связок: монета и купюра ───── */
  const coinFace = tex(256, 256, (g) => {
    const r = g.createRadialGradient(110, 100, 10, 128, 128, 128); r.addColorStop(0, '#ffe08e'); r.addColorStop(.55, '#dca43c'); r.addColorStop(1, '#8c5c16');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(110,70,15,.75)'; g.lineWidth = 7; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(128, 128, 98, 0, 7); g.stroke();
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102); g.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 104px "Times New Roman",Georgia,serif';
    g.fillStyle = 'rgba(255,245,210,.7)'; g.fillText('19', 128, 136); g.fillStyle = 'rgba(105,66,12,.9)'; g.fillText('19', 128, 132);
  });
  const coinGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.014, 40);
  const coinMats = () => [gold(0.32, 1.1), std({ map: coinFace, metalness: 1, roughness: 0.42, envMapIntensity: 1.2 }), std({ map: coinFace, metalness: 1, roughness: 0.42, envMapIntensity: 1.2 })];
  const billMap = new THREE.CanvasTexture(billCanvas); billMap.colorSpace = THREE.SRGBColorSpace;
  const billMat = () => std({ map: billMap, side: THREE.DoubleSide, roughness: 0.75, metalness: 0, envMapIntensity: 0.5, emissive: 0x0b2a18, emissiveIntensity: 0.35 });
  const billGeo = new THREE.PlaneGeometry(0.4, 0.175, 6, 1);
  // одинаковое «кувыркание» по общему времени — чтобы при смене сцены предмет не дёргался
  const tumbleCoin = (o, t) => o.rotation.set(t * 6.5, t * 2.2, 0.3);
  const flutterBill = (o, t) => o.rotation.set(-0.9 + Math.sin(t * 2.6) * 0.35, Math.sin(t * 1.3) * 0.5, Math.sin(t * 3.1) * 0.3);
  const FOLLOW = { off: V(0.0, 0.5, 0.42), fov: 44, pf: 1 };          // ракурс «за предметом» — один и тот же на стыке сцен

  /* ───── свет: три лампы машины на время сцен ───── */
  const { key, a: la, b: lb } = lights;
  const L0 = { kp: key.position.clone(), kt: key.target.position.clone(), kc: key.color.clone(), ka: key.angle, kpe: key.penumbra, kd: key.distance, kde: key.decay,
    ap: la.position.clone(), ac: la.color.clone(), ad: la.distance, bp: lb.position.clone(), bc: lb.color.clone(), bd: lb.distance };
  function restore() {
    key.position.copy(L0.kp); key.target.position.copy(L0.kt); key.color.copy(L0.kc); key.angle = L0.ka; key.penumbra = L0.kpe; key.distance = L0.kd; key.decay = L0.kde;
    la.position.copy(L0.ap); la.color.copy(L0.ac); la.distance = L0.ad; lb.position.copy(L0.bp); lb.color.copy(L0.bc); lb.distance = L0.bd;
  }
  const _cA = new THREE.Color(), _cB = new THREE.Color();
  function setL(o, d) {
    if (d.k) { key.position.copy(d.k[0]).add(o); key.target.position.copy(d.k[1]).add(o); key.color.copy(d.k[2]); key.intensity = d.k[3]; key.angle = d.k[4] ?? 0.6; key.penumbra = 0.6; key.distance = 40; key.decay = 1.4; }
    if (d.a) { la.position.copy(d.a[0]).add(o); la.color.copy(d.a[1]); la.intensity = d.a[2]; la.distance = d.a[3] ?? 14; }
    if (d.b) { lb.position.copy(d.b[0]).add(o); lb.color.copy(d.b[1]); lb.intensity = d.b[2]; lb.distance = d.b[3] ?? 14; }
  }
  const col = h => new THREE.Color(h);
  const mixL = (A, B, t) => {             // смешивание двух наборов света (для плавного перехода к «следящему» свету)
    const r = {}; for (const k of ['k', 'a', 'b']) { const a = A[k], b = B[k]; r[k] = a.map((v, i) => v && v.isVector3 ? v.clone().lerp(b[i], t) : v && v.isColor ? v.clone().lerp(b[i], t) : typeof v === 'number' ? lerp(v, b[i] ?? v, t) : v); } return r;
  };
  const followL = obj => ({ k: [obj.clone().add(V(0.4, 2.2, 1.2)), obj.clone(), col(0xfff1d6), 7, 0.3], a: [obj.clone().add(V(-0.5, 0.35, 0.45)), col(0xffc070), 0.9, 2.5], b: [obj.clone().add(V(0, -2, -2)), col(0xffffff), 0, 6] });
  const OFF = i => V(400 + i * 150, 0, 0);
  const floorMat = (c = 0x0b0b0c, r = 0.5) => std({ color: c, roughness: r, metalness: 0.2, envMapIntensity: 0.35 });

  /* ══════════════ 1. БИРЖА: свечи растут, в конце звон колокола и падает монета ══════════════ */
  function stock(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const env = new THREE.Group(); grp.add(env);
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
    if (C[0].cl < C[0].op) { C[0].cl = C[0].op * 1.06; C[0].hi = Math.max(C[0].hi, C[0].cl); C[0].up = true; C[1].op = C[0].cl; }   // первая свеча — зелёная: из неё выходит камера
    const cUp = new THREE.Color(0.06, 0.95, 0.36), cDn = new THREE.Color(1.0, 0.07, 0.14);
    C.forEach((c, i) => { bodies.setColorAt(i, c.up ? cUp : cDn); wicks.setColorAt(i, c.up ? cUp : cDn); });
    // первая свеча — того же зелёного, что последняя свеча на экране телефона (стык «нырнули — вынырнули» без скачка цвета)
    const c0col = new THREE.Color(...(window.__c0 || [0.03, 0.62, 0.19])); bodies.setColorAt(0, c0col); wicks.setColorAt(0, c0col);
    env.add(bodies, wicks);
    const pts = C.map(c => V(c.x, c.cl * HS, 0.2));
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeSeg = N * 8, tubeRad = 6;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, tubeSeg, 0.022, tubeRad, false), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.5, 0.7) }));
    env.add(tube);
    const tip = glow(new THREE.Color(0.5, 1, 0.7), 0.9); env.add(tip);
    const lab = tex(512, 192, () => {}); let labV = -1;
    function drawLab(v) {
      const { g } = lab.userData; g.clearRect(0, 0, 512, 192);
      g.fillStyle = 'rgba(6,20,12,.78)'; g.beginPath(); g.roundRect(6, 20, 500, 150, 26); g.fill(); g.strokeStyle = 'rgba(80,255,150,.6)'; g.lineWidth = 3; g.stroke();
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#9fb3a6'; g.font = '700 34px "SF Mono",Menlo,monospace'; g.fillText('$ANDR', 34, 62);
      g.fillStyle = '#5dff9a'; g.font = '800 70px Inter,Arial,sans-serif'; g.fillText(`▲ +${Math.round(v).toLocaleString('ru-RU')}%`, 30, 126);
      lab.needsUpdate = true;
    }
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lab, transparent: true, depthWrite: false, fog: false })); label.scale.set(1.7, 0.64, 1); env.add(label);
    const g1 = new THREE.GridHelper(44, 88, 0x1f6b3c, 0x123a22); g1.position.set(7, 0, -4); g1.material.transparent = true; g1.material.opacity = 0.55; env.add(g1);
    const g2 = new THREE.GridHelper(44, 88, 0x1a5733, 0x0e2c1a); g2.rotation.x = Math.PI / 2; g2.position.set(7, 0, -4.5); g2.material.transparent = true; g2.material.opacity = 0.35; env.add(g2);
    const TK = ['ANDR ▲ +1900%', 'BTC ▲ 119 000', 'ETH ▲ 3 210', 'VAULT·19 ▲ ∞', 'LUCK ▲ 100%', 'LOVE ▲ всем', 'MONEY ▲ нам', 'P911 ▲ GT3'];
    const tick = tex(2048, 96, (g) => { g.fillStyle = '#020604'; g.fillRect(0, 0, 2048, 96); g.font = '700 54px "SF Mono",Menlo,monospace'; g.textBaseline = 'middle'; let x = 20; for (let r = 0; r < 2; r++) TK.forEach(s => { g.fillStyle = /▲/.test(s) ? '#47ff8e' : '#ff5470'; g.fillText(s, x, 50); x += g.measureText(s).width + 70; }); });
    tick.wrapS = THREE.RepeatWrapping; tick.repeat.set(2.2, 1);
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(40, 0.55), new THREE.MeshBasicMaterial({ map: tick, color: new THREE.Color(1.5, 1.5, 1.5), fog: false })); tape.position.set(7, 7.8, -4.4); env.add(tape);
    // колокол (как у брокеров в «Волке»)
    const BELL = V(15.4, 6.6, 1.6);
    const bellRoot = new THREE.Group(); bellRoot.position.copy(BELL); env.add(bellRoot);
    const brass = std({ color: 0xe0a94a, metalness: 1, roughness: 0.2, envMapIntensity: 1.3, emissive: 0x3a2200, emissiveIntensity: 0 });
    const prof = [[0.0, 0.56], [0.1, 0.56], [0.16, 0.53], [0.2, 0.46], [0.21, 0.33], [0.235, 0.2], [0.29, 0.08], [0.36, 0.0], [0.365, -0.025], [0.34, -0.02], [0.27, 0.06], [0.2, 0.3], [0.17, 0.48], [0.0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y));
    const swing = new THREE.Group(); bellRoot.add(swing);
    const bell = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), brass); bell.position.y = -0.6; swing.add(bell);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 10, 24), brass); crown.position.y = -0.02; swing.add(crown);
    const clap = new THREE.Group(); clap.position.y = -0.1; swing.add(clap);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), gold(0.3)); rod.position.y = -0.25; clap.add(rod);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), gold(0.3)); ball.position.y = -0.52; clap.add(ball);
    const steel = std({ color: 0x2a2c30, metalness: 1, roughness: 0.35, envMapIntensity: 0.8 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 7.1, 12), steel); pole.position.set(BELL.x + 0.85, 3.55, BELL.z); env.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.07), steel); arm.position.set(BELL.x + 0.42, BELL.y + 0.02, BELL.z); env.add(arm);
    const bglow = glow(new THREE.Color(1, 0.75, 0.35), 1.6, 0); bglow.position.copy(BELL).add(V(0, -0.35, 0)); env.add(bglow);
    const fade = fader(env);
    // монета, которая выпадет из колокола
    const coin = above(new THREE.Mesh(coinGeo, coinMats())); coin.visible = false; grp.add(coin);
    const LIP = BELL.clone().add(V(0, -0.66, 0));
    const coinAt = s => { const u = range(s, 0.86, 1); return LIP.clone().add(V(0.05 * u, -5.0 * easeIn(u), 0.08 * u)); };
    let rung = -1, flash = 0, lastS = 0, now = 0;
    const dm = new THREE.Object3D();
    function ring(t) { if (rung >= 0) return; rung = t; haptic('heavy'); setTimeout(() => haptic('success'), 220); rain(); flash = 1; }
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
        // колокол: зовёт тапнуть, звенит сам, если не тапнули
        const pulse = rung < 0 && s > 0.7 ? 0.5 + 0.5 * Math.sin(time * 5) : 0;
        brass.emissiveIntensity = pulse * 0.9 + flash * 2; bglow.material.opacity = 0.25 * pulse + flash * 0.8;
        if (rung < 0 && s > 0.84) ring(time);
        if (rung >= 0) { const t = time - rung; const ang = 0.5 * Math.exp(-t * 0.9) * Math.sin(t * 5.2); swing.rotation.z = ang; clap.rotation.z = -ang * 1.6 * Math.exp(-t * 0.4); }
        flash = Math.max(0, flash - dt * 1.2);
        const f = 1 + flash * 1.8; bodies.material.color.setScalar(f); tube.material.color.setRGB(0.3 * f, 1.5 * f, 0.7 * f);
        // монета и уход в темноту
        coin.visible = s > 0.86; const cp = coinAt(s); coin.position.copy(cp); tumbleCoin(coin, time);
        fade(1 - range(s, 0.885, 0.965));
        const base = { k: [V(BELL.x - 2, 9, 5), BELL.clone(), col(0xfff1d6), 30 + flash * 60, 0.45], a: [V(tp.x, tp.y + 0.5, 1.5), col(0x3dff8a), 3 + flash * 6, 9], b: [V(BELL.x - 1, BELL.y + 0.5, 3), col(0xffc070), 2.5 * (s > 0.6 ? 1 : 0.2), 8] };
        setL(o, mixL(base, followL(cp), range(s, 0.86, 0.92)));
      },
      cam(s) {
        const o = this.camMain(s);
        // начало: камера выходит из зелёной свечи (в неё нырнули на экране телефона)
        if (s < 0.12) {
          const c0 = C[0], yo = c0.op * HS, h = Math.max(Math.abs(c0.cl * HS - yo), 0.05), yc = Math.min(yo, c0.cl * HS) + h / 2;
          const e = Math.pow(clamp(s / 0.12), 1.6), ee = e * e * (3 - 2 * e);
          const cp = V(0, yc, 0.15 + 0.008), ct = V(0, yc, 0.149);
          o.pos.copy(cp.lerp(o.pos, ee)); o.tgt.copy(ct.lerp(o.tgt, ee)); o.pf = lerp(1, o.pf, ee);
        }
        return o;
      },
      camMain(s) {
        const k = clamp(s / 0.72); const tp = curve.getPointAt(Math.min(0.999, k));
        const fp = V(tp.x - 2.4, tp.y * 0.55 + 1.3, 5.6), ft = V(tp.x - 0.2, tp.y * 0.8 + 0.3, 0);
        const intro = 1 - easeOut(range(s, 0, 0.12)); fp.add(V(-1.5 * intro, 2.5 * intro, 3 * intro));
        const bp = BELL.clone().add(V(-2.6, -0.2, 3.6)), bt = BELL.clone().add(V(-0.55, -0.55, 0));
        const b = ease(range(s, 0.72, 0.84));
        const shake = rung >= 0 ? Math.exp(-(now - rung) * 3) * 0.04 : 0;
        const pos = fp.lerp(bp, b).add(V(Math.sin(now * 40) * shake, Math.cos(now * 37) * shake, 0)), tgt = ft.lerp(bt, b);
        // за монетой: тот же ракурс, что и в начале слот-машины
        const fw = ease(range(s, 0.86, 0.93)), cp = coinAt(s);
        pos.lerp(cp.clone().add(FOLLOW.off), fw); tgt.lerp(cp, fw);
        return { pos, tgt, fov: lerp(44, FOLLOW.fov, fw), pf: lerp(1.55, FOLLOW.pf, fw) };
      },
      tap() { if (lastS > 0.6 && rung < 0) { ring(now); return true; } return false; },
      hold(t) { return rung >= 0 && t - rung < 1.1 ? 0.88 : 1; },              // колокол звенит — дальше не листается
    };
  }

  /* ══════════════ 2. СЛОТ-МАШИНА: монета в прорезь → рычаг → 19 · 19 · 19 → купюры ══════════════ */
  function slot(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const env = new THREE.Group(); grp.add(env);
    const lacq = std({ color: 0x6a0c16, metalness: 0.35, roughness: 0.22, envMapIntensity: 0.9 });
    const black = std({ color: 0x0c0c0f, metalness: 0.4, roughness: 0.3, envMapIntensity: 0.6 });
    const G = gold(0.22, 1.1);
    const box = (w, h, d, m, x, y, z, r = 0.04) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); b.position.set(x, y, z); env.add(b); return b; };
    box(2.0, 1.05, 1.1, lacq, 0, 0.525, 0);
    box(2.0, 0.34, 0.95, black, 0, 2.08, -0.05); box(2.0, 0.3, 0.95, black, 0, 1.18, -0.05);
    box(0.25, 0.62, 0.95, black, -0.875, 1.62, -0.05); box(0.25, 0.62, 0.95, black, 0.875, 1.62, -0.05);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.62), std({ color: 0x050505, roughness: 0.9 })); back.position.set(0, 1.62, -0.48); env.add(back);
    for (const [w, h, x, y] of [[1.6, 0.06, 0, 1.96], [1.6, 0.06, 0, 1.28], [0.06, 0.74, -0.78, 1.62], [0.06, 0.74, 0.78, 1.62]]) box(w, h, 0.08, G, x, y, 0.44, 0.02);
    box(2.12, 0.78, 0.8, G, 0, 2.64, -0.08, 0.08);
    box(2.06, 0.08, 1.16, G, 0, 1.06, 0, 0.03);
    box(1.2, 0.16, 0.34, G, 0, 0.3, 0.62, 0.04);
    // прорезь для монеты на полке
    const SLOTP = V(0.6, 1.105, 0.5);
    box(0.3, 0.03, 0.12, std({ color: 0xd9dde3, metalness: 1, roughness: 0.18, envMapIntensity: 1.1 }), SLOTP.x, SLOTP.y + 0.012, SLOTP.z, 0.01);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.01, 0.022), new THREE.MeshBasicMaterial({ color: 0x000000 })); slit.position.set(SLOTP.x, SLOTP.y + 0.028, SLOTP.z); env.add(slit);
    const mq = tex(1024, 256, (g) => { g.fillStyle = '#1a0306'; g.fillRect(0, 0, 1024, 256); const gr = g.createLinearGradient(0, 40, 0, 216); gr.addColorStop(0, '#fff3c2'); gr.addColorStop(.5, '#ffc93d'); gr.addColorStop(1, '#ff8a1e'); g.fillStyle = gr; g.font = '900 150px Impact,"Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('JACKPOT', 512, 134); });
    const marquee = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshBasicMaterial({ map: mq, color: new THREE.Color(0.6, 0.6, 0.6), fog: false })); marquee.position.set(0, 2.64, 0.33); env.add(marquee);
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
      const piv = new THREE.Group(); piv.position.set(x, 1.62, 0.0); env.add(piv);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.44, 48, 1, false), reelMat); m.rotation.z = -Math.PI / 2; piv.add(m);
      const start = -((([2, 3, 4][i]) + 0.5) / NS) * Math.PI * 2;
      return { piv, phi: start, from: start, to: start, t0: 0, dur: 0, stopped: false };
    });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.62), std({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0, envMapIntensity: 1.4, depthWrite: false })); glass.position.set(0, 1.62, 0.43); env.add(glass);
    const BP = []; const c = new THREE.Color();
    for (let i = 0; i < 14; i++) { BP.push(V(-0.98 + i * (1.96 / 13), 3.0, 0.35)); BP.push(V(-0.98 + i * (1.96 / 13), 2.19, 0.455)); }   // лампочки — на лицевых гранях, а не утоплены в корпус
    for (let i = 0; i < 7; i++) { BP.push(V(-0.86, 1.32 + i * 0.1, 0.49)); BP.push(V(0.86, 1.32 + i * 0.1, 0.49)); }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), BP.length);
    const dm = new THREE.Object3D(); BP.forEach((p, i) => { dm.position.copy(p); dm.updateMatrix(); bulbs.setMatrixAt(i, dm.matrix); bulbs.setColorAt(i, new THREE.Color(1, 1, 1)); }); env.add(bulbs);
    const lever = new THREE.Group(); lever.position.set(1.08, 1.35, 0.05); env.add(lever);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 24), G); boss.rotation.z = Math.PI / 2; lever.add(boss);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.05, 12), std({ color: 0xd9dde3, metalness: 1, roughness: 0.15, envMapIntensity: 1.2 })); arm.position.set(0.08, 0.5, 0); lever.add(arm);
    const knobMat = std({ color: 0xd10f1f, metalness: 0.1, roughness: 0.12, envMapIntensity: 1.2, emissive: 0x500006, emissiveIntensity: 0 });
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 18), knobMat); knob.position.set(0.08, 1.05, 0); lever.add(knob);
    lever.rotation.x = -0.12;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMat(0x0a0a0b, 0.3)); floor.rotation.x = -Math.PI / 2; env.add(floor);
    // монеты джекпота
    const CN = 120; const coinMat = gold(0.26, 1.2);
    const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 0.013, 20), coinMat, CN); env.add(coins); coins.frustumCulled = false;
    const CD = Array.from({ length: CN }, () => ({ on: false, p: V(), v: V(), r: V(), w: V(), rest: false }));
    CD.forEach((cd, i) => { dm.position.set(0, -5, 0); dm.updateMatrix(); coins.setMatrixAt(i, dm.matrix); });
    // купюры, которые выплёвывает автомат
    const BN = 40; const bills = new THREE.InstancedMesh(billGeo, billMat(), BN); env.add(bills); bills.frustumCulled = false;
    const BD = Array.from({ length: BN }, (_, i) => ({ d: i / BN * 0.9 + rnd() * 0.08, a: (rnd() - 0.5) * 1.6, up: 0.9 + rnd() * 1.4, fw: 1.4 + rnd() * 1.8, ph: rnd() * 6.28 }));
    BD.forEach((b, i) => { dm.position.set(0, -5, 0); dm.updateMatrix(); bills.setMatrixAt(i, dm.matrix); });
    const fade = fader(env);
    // монета из колокола и купюра, за которой улетит камера
    const coin = above(new THREE.Mesh(coinGeo, coinMats())); grp.add(coin);
    const coinAt = s => { const e = easeIn(range(s, 0, 0.12)), r = Math.pow(1 - e, 3); return V(SLOTP.x - 0.05 * r, lerp(SLOTP.y + 1.9, SLOTP.y - 0.1, e), SLOTP.z + 0.18 * r); };
    const hero = above(new THREE.Mesh(billGeo, billMat())); hero.visible = false; grp.add(hero);
    const MOUTH = V(0, 0.42, 0.72);
    const heroAt = s => { const u = range(s, 0.76, 1); return MOUTH.clone().add(V(0.35 * u, 1.6 * u - 0.4 * u * u, 2.4 * u)); };
    let pulled = -1, jack = -1, spawnN = 0, lastS = 0, now = 0, inSlot = false;
    function pull(t) {
      if (pulled >= 0) return; pulled = t; haptic('heavy');
      reels.forEach((r, i) => { r.from = r.phi; const turns = 5 + i * 2; r.to = Math.ceil((r.phi + turns * Math.PI * 2) / (Math.PI * 2)) * Math.PI * 2 - (0.5 / NS) * Math.PI * 2; r.t0 = t + 0.3; r.dur = 1.3 + i * 0.5; });
    }
    function forceJackpot(t) { if (pulled < 0) pull(t - 3); reels.forEach(r => { r.t0 = Math.min(r.t0, t - r.dur - 0.01); }); }
    const _q = new THREE.Quaternion(), qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    return {
      grp, name: 'slot',
      update(s, dt, time) {
        now = time; lastS = s;
        if (pulled < 0 && s > 0.42) pull(time);
        if (jack < 0 && s > 0.66) forceJackpot(time);
        const lt = pulled >= 0 ? time - pulled : -1;
        lever.rotation.x = -0.12 + (lt >= 0 ? (lt < 0.25 ? easeOut(lt / 0.25) : 1 - easeOut(clamp((lt - 0.25) / 0.5))) * 1.25 : 0);
        knobMat.emissiveIntensity = pulled < 0 && s > 0.28 ? 0.6 + 0.6 * Math.sin(time * 6) : 0;
        let spinning = false;
        reels.forEach(r => {
          if (pulled >= 0 && r.dur) {
            const k = clamp((time - r.t0) / r.dur); if (k < 1) spinning = true;
            r.phi = lerp(r.from, r.to, 1 - Math.pow(1 - k, 2.4));
            if (k >= 1 && !r.stopped) { r.stopped = true; haptic('medium'); }
          }
          r.piv.rotation.x = r.phi;
        });
        if (jack < 0 && pulled >= 0 && reels.every(r => r.stopped)) { jack = time; haptic('success'); rain(); }
        if (jack >= 0) {
          const want = Math.min(CN, Math.floor((time - jack) * 40));
          while (spawnN < want) { const cd = CD[spawnN++]; cd.on = true; cd.rest = false; cd.p.set((rnd() - 0.5) * 0.7, 0.42, 0.72); cd.v.set((rnd() - 0.5) * 1.6, 0.8 + rnd() * 1.4, 1.0 + rnd() * 1.6); cd.r.set(rnd() * 6, rnd() * 6, rnd() * 6); cd.w.set((rnd() - .5) * 18, (rnd() - .5) * 18, (rnd() - .5) * 18); }
          CD.forEach((cd, i) => {
            if (!cd.on || cd.rest) return;
            cd.v.y -= 9.8 * dt; cd.p.addScaledVector(cd.v, dt); cd.r.addScaledVector(cd.w, dt);
            if (cd.p.y < 0.007) { cd.p.y = 0.007; cd.v.y = -cd.v.y * 0.32; cd.v.x *= 0.7; cd.v.z *= 0.7; cd.w.multiplyScalar(0.6); if (Math.abs(cd.v.y) < 0.25 && cd.v.length() < 0.35) { cd.rest = true; cd.r.x = 0; cd.r.z = 0; } }
            dm.position.copy(cd.p); dm.rotation.set(cd.r.x, cd.r.y, cd.r.z); dm.updateMatrix(); coins.setMatrixAt(i, dm.matrix);
          });
          coins.instanceMatrix.needsUpdate = true;
        }
        // купюры летят из лотка (по скроллу, чтобы камера могла лететь за одной)
        const bs = range(s, 0.7, 1);
        BD.forEach((b, i) => {
          const u = clamp((bs - b.d) * 3);
          if (u <= 0) { dm.position.set(0, -5, 0); dm.scale.setScalar(0.001); dm.rotation.set(0, 0, 0); }
          else { dm.position.copy(MOUTH).add(V(b.a * u, b.up * u * 1.4 - 0.9 * u * u, b.fw * u * 1.6)); dm.rotation.set(-0.9 + Math.sin(time * 2.4 + b.ph) * 0.5, Math.sin(time * 1.3 + b.ph) * 0.6 + b.ph, Math.sin(time * 3 + b.ph) * 0.4); dm.scale.setScalar(1); }
          dm.updateMatrix(); bills.setMatrixAt(i, dm.matrix);
        });
        bills.instanceMatrix.needsUpdate = true;
        // лампочки
        const sp = jack >= 0 ? 14 : spinning ? 9 : 2.5;
        BP.forEach((p, i) => { const on = jack >= 0 ? ((Math.floor(time * 8) + i) % 2) : ((Math.floor(time * sp) + i) % 5 === 0 ? 1 : 0.25); const k = 0.3 + on * 0.7; c.setRGB(2.6 * k, 1.7 * k, 0.5 * k); bulbs.setColorAt(i, c); });
        bulbs.instanceColor.needsUpdate = true;
        const jk = jack >= 0 ? 0.5 + 0.5 * Math.sin((time - jack) * 18) : 0;
        marquee.material.color.setScalar(0.6 + (jack >= 0 ? 1.4 + jk * 0.8 : spinning ? 0.4 : 0));
        // монета падает в прорезь ребром; автомат проявляется из темноты
        coin.visible = s < 0.12; const cp = coinAt(s); coin.position.copy(cp);
        tumbleCoin(coin, time); const al = easeOut(range(s, 0.05, 0.11)); if (al > 0) { _q.copy(coin.quaternion).slerp(qFlat, al); coin.quaternion.copy(_q); }
        if (s > 0.12 && !inSlot) { inSlot = true; haptic('light'); } if (s < 0.1) inSlot = false;
        hero.visible = s > 0.76; const hp = heroAt(s); hero.position.copy(hp); flutterBill(hero, time);
        fade(range(s, 0.01, 0.12) * (1 - range(s, 0.88, 0.965)));
        const base = { k: [V(0.5, 5.5, 4.2), V(0, 1.2, 0), col(0xfff4e0), 16, 0.5], a: [V(0, 2.0, 1.3), col(0xffc070), 0.3 + jk * 1.2, 3], b: [V(-2.5, 2.8, -2.2), col(0xff2244), 5, 10] };
        setL(o, s < 0.5 ? mixL(followL(cp), base, range(s, 0, 0.16)) : mixL(base, followL(hp), range(s, 0.76, 0.84)));
      },
      cam(s) {
        const a = ease(range(s, 0.14, 0.34)), b = ease(range(s, 0.5, 0.7));
        const pos = V(0.95, 1.55, 2.2).lerp(V(0.25, 1.85, 3.6), a).lerp(V(1.6, 1.3, 4.4), b);
        const tgt = V(0.55, 1.15, 0.5).lerp(V(0, 1.62, 0.2), a).lerp(V(0, 0.9, 0.6), b);
        if (jack >= 0) { const sh = Math.exp(-(now - jack) * 2.5) * 0.025; pos.x += Math.sin(now * 43) * sh; pos.y += Math.cos(now * 39) * sh; }
        // начало: за монетой (тот же ракурс, что в конце биржи), конец: за купюрой
        const cp = coinAt(Math.min(s, 0.12)), w0 = 1 - ease(range(s, 0.1, 0.2));
        pos.lerp(cp.clone().add(FOLLOW.off), w0); tgt.lerp(cp, w0);
        const hp = heroAt(s), w1 = ease(range(s, 0.76, 0.84));
        pos.lerp(hp.clone().add(FOLLOW.off), w1); tgt.lerp(hp, w1);
        return { pos, tgt, fov: lerp(lerp(42, FOLLOW.fov, w0), FOLLOW.fov, w1), pf: lerp(lerp(1.55, FOLLOW.pf, w0), FOLLOW.pf, w1) };
      },
      tap() { if (lastS > 0.25 && pulled < 0) { pull(now); return true; } return false; },
      hold(t) { if (pulled < 0) return 1; if (jack < 0) return t - pulled > 7 ? 1 : 0.62; return t - jack < 0.9 ? 0.62 : 1; },   // пока крутятся барабаны
    };
  }

  /* ══════════════ 3. ТОРТ ИЗ ПАЧЕК: купюра встаёт в стенку, 19 свечей, задуваем ══════════════ */
  function cake(o) {
    const grp = new THREE.Group(); grp.position.copy(o); scene.add(grp);
    const env = new THREE.Group(); grp.add(env);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMat(0x0b0a09, 0.55)); floor.rotation.x = -Math.PI / 2; env.add(floor);
    const cloth = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.62, 64), std({ color: 0x120d0b, roughness: 0.9, envMapIntensity: 0.2 })); cloth.position.y = 0.31; env.add(cloth);
    const G = gold(0.2, 1.1), GS = gold(0.6, 0.9);            // блюдо матовое: глянец давал белое «пятно света» под тортом
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.15, 0.05, 64), GS); stand.position.y = 0.88; env.add(stand);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.26, 24), GS); stem.position.y = 0.74; env.add(stem);
    const bt = tex(512, 512, (g) => {
      g.fillStyle = '#efe7d2'; g.fillRect(0, 0, 512, 512);
      g.save(); g.translate(225, 256); g.rotate(-Math.PI / 2); g.drawImage(billCanvas, -256, -225, 512, 450); g.restore();
      g.fillStyle = '#e4dcc4'; g.fillRect(460, 0, 52, 512); g.fillStyle = 'rgba(120,110,80,.35)'; for (let y = 0; y < 512; y += 4) g.fillRect(460, y, 52, 1);
      g.fillStyle = '#d9b55a'; g.fillRect(0, 230, 450, 52); g.fillStyle = 'rgba(80,50,10,.6)'; g.font = '700 26px Arial'; g.textAlign = 'center'; g.fillText('$ 10 000', 225, 265);
    });
    const bg = new THREE.BoxGeometry(0.17, 0.42, 0.06); { const U = bg.attributes.uv; for (let i = 0; i < U.count; i++) { if (i >= 16 && i < 20) U.setX(i, U.getX(i) * 0.88); else U.setXY(i, 0.92 + U.getX(i) * 0.07, U.getY(i)); } }
    const TIERS = [[0.95, 0.91], [0.68, 1.33], [0.42, 1.75]];
    const slots = []; TIERS.forEach(([r, y]) => { const n = Math.floor(Math.PI * 2 * r / 0.165); for (let i = 0; i < n; i++) slots.push({ a: i / n * Math.PI * 2, r, y }); });
    const bundles = new THREE.InstancedMesh(bg, std({ map: bt, roughness: 0.7, metalness: 0, envMapIntensity: 0.35 }), slots.length); env.add(bundles);
    const dm = new THREE.Object3D();
    const GAP = 0;                                           // пустое место в нижнем ярусе — туда встанет купюра
    const slotM = (s, i, k = 1) => { dm.position.set(Math.sin(s.a) * (s.r + 0.03), s.y + 0.21, Math.cos(s.a) * (s.r + 0.03)); dm.rotation.set(0, s.a, 0); dm.scale.setScalar(k); dm.updateMatrix(); bundles.setMatrixAt(i, dm.matrix); };
    slots.forEach((s, i) => slotM(s, i, i === GAP ? 0.0001 : 1));
    const velvet = std({ color: 0x0c3a22, roughness: 0.85, metalness: 0, envMapIntensity: 0.25 });
    TIERS.forEach(([r, y]) => {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.42, 48), velvet); core.position.y = y + 0.21; env.add(core);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.075, r + 0.075, 0.07, 64, 1, true), G); band.position.y = y + 0.21; env.add(band);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.018, 8, 64), G); lip.rotation.x = Math.PI / 2; lip.position.y = y + 0.42; env.add(lip);
    });
    const TOP = 2.17, CR = 0.3, NC = 19;
    const candles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.017, 0.017, 0.22, 10), std({ color: 0xfff1d8, roughness: 0.55, emissive: 0x2a1a05, emissiveIntensity: 0.6, envMapIntensity: 0.3 }), NC); env.add(candles);
    const FP = new Float32Array(NC * 3), base = [];
    for (let i = 0; i < NC; i++) { const a = i / NC * Math.PI * 2; const p = V(Math.sin(a) * CR, TOP + 0.11, Math.cos(a) * CR); dm.position.copy(p); dm.rotation.set(0, 0, 0); dm.scale.setScalar(1); dm.updateMatrix(); candles.setMatrixAt(i, dm.matrix); base.push(V(p.x, TOP + 0.26, p.z)); }
    const flameT = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 78, 2, 64, 70, 60); r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(.25, 'rgba(255,200,90,.9)'); r.addColorStop(.6, 'rgba(255,110,20,.35)'); r.addColorStop(1, 'rgba(255,80,0,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(64, 70, 34, 56, 0, 0, 7); g.fill(); });
    const fGeo = new THREE.BufferGeometry(); fGeo.setAttribute('position', new THREE.BufferAttribute(FP, 3));
    const flames = new THREE.Points(fGeo, new THREE.PointsMaterial({ map: flameT, size: 0.15, color: new THREE.Color(2.2, 1.6, 0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); flames.frustumCulled = false; env.add(flames);
    const SN = NC * 5, SP = new Float32Array(SN * 3), SD = [];
    for (let i = 0; i < SN; i++) SD.push({ i: i % NC, o: rnd() });
    const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(SP, 3));
    const smoke = new THREE.Points(sGeo, new THREE.PointsMaterial({ map: glowTex, size: 0.16, color: 0x9a9a9a, transparent: true, opacity: 0, depthWrite: false, fog: false })); smoke.frustumCulled = false; env.add(smoke);
    let topper = null;
    const KN = 220, confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.028), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0xffffff }), KN); confetti.frustumCulled = false; env.add(confetti);
    const KD = Array.from({ length: KN }, () => ({ p: V(0, -9, 0), v: V(), r: V(rnd() * 6, rnd() * 6, rnd() * 6), w: V((rnd() - .5) * 14, (rnd() - .5) * 14, (rnd() - .5) * 14) }));
    const pal = [[1.6, .35, .5], [1.6, 1.3, .3], [.3, 1.4, .6], [.35, .8, 1.6], [1.5, 1.5, 1.5], [1.6, .8, .2]];
    KD.forEach((k, i) => { const cc = pal[i % pal.length]; confetti.setColorAt(i, new THREE.Color(cc[0], cc[1], cc[2])); dm.position.copy(k.p); dm.updateMatrix(); confetti.setMatrixAt(i, dm.matrix); });
    // купюра-герой: прилетает из темноты и встаёт в пустое место стенки
    const hero = above(new THREE.Mesh(billGeo, billMat())); grp.add(hero);
    const fade = fader(env);
    const gs = slots[GAP]; const GPOS = V(Math.sin(gs.a) * (gs.r + 0.06), gs.y + 0.21, Math.cos(gs.a) * (gs.r + 0.06));
    const HSTART = GPOS.clone().add(V(0.5, 1.15, 2.6));
    const heroAt = s => HSTART.clone().lerp(GPOS, easeOut(range(s, 0, 0.13)));
    const qEnd = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gs.a, Math.PI / 2));
    const btn = document.getElementById('blow');
    let blown = -1, lastS = 0, now = 0, mic = null, placed = false;
    function blow(t) {
      if (blown >= 0) return; blown = t ?? now; haptic('heavy');
      setTimeout(() => { haptic('success'); rain(); }, 700);
      KD.forEach(k => { k.p.set((rnd() - .5) * 0.4, TOP + 0.3, (rnd() - .5) * 0.4); const a = rnd() * 6.28, sp = 1.6 + rnd() * 2.6; k.v.set(Math.cos(a) * sp * 0.6, 3.2 + rnd() * 2.6, Math.sin(a) * sp * 0.6); });
      if (mic) { try { mic.stream.getTracks().forEach(t => t.stop()); } catch (e) {} mic = null; }
      btn && btn.classList.remove('on');
    }
    async function listen() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw 0;
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
        mic = { stream, an, buf: new Float32Array(an.fftSize), hot: 0 };
        btn && btn.classList.add('listen');
      } catch (e) { blow(); }
    }
    if (btn) btn.onclick = () => { if (blown >= 0) return; haptic('light'); if (mic) blow(); else listen(); };
    const _q = new THREE.Quaternion();
    return {
      grp, name: 'cake',
      update(s, dt, time) {
        now = time; lastS = s;
        if (!topper) { const font = getFont(); if (font) { const tg = new X.TextGeometry('19', { font, size: 0.23, depth: 0.04, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 }); tg.computeBoundingBox(); tg.translate(-(tg.boundingBox.max.x + tg.boundingBox.min.x) / 2, 0, -0.02); const TG = gold(0.34, 1.0); topper = new THREE.Mesh(tg, TG); topper.position.y = TOP + 0.3; env.add(topper);
          const hw = (tg.boundingBox.max.x - tg.boundingBox.min.x) / 2;
          for (const sx of [-0.45, 0.45]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 6), TG); st.position.set(sx * hw, -0.14, 0); topper.add(st); } } }
        if (topper) {
          // топпер крутится; в запечённом фильме в конце делает быстрый оборот и встаёт цифрами к зрителю (финальный кадр — фон поздравления)
          let a = time * 0.6; const f0 = window.__faceT0;
          if (f0 !== undefined && time >= f0) {
            const a0 = f0 * 0.6, D = 3.0, v0 = 0.6, u = Math.min(1, (time - f0) / D);
            let dl = (0.9 - a0) % (Math.PI * 2); if (dl < 0) dl += Math.PI * 2; if (dl < v0 * D / 2.2) dl += Math.PI * 2;
            a = a0 + (u * u * u - 2 * u * u + u) * v0 * D + (-2 * u * u * u + 3 * u * u) * dl;
          }
          topper.rotation.y = a;
        }
        fade(range(s, 0.03, 0.13));
        // купюра встаёт в стенку
        const hk = range(s, 0, 0.13);
        hero.visible = hk < 1; hero.position.copy(heroAt(s)); flutterBill(hero, time);
        if (hk > 0.5) { _q.copy(hero.quaternion).slerp(qEnd, easeOut(range(hk, 0.5, 1))); hero.quaternion.copy(_q); }
        slotM(gs, GAP, hk >= 1 ? 1 : 0.0001); bundles.instanceMatrix.needsUpdate = true;
        if (hk >= 1 && !placed) { placed = true; haptic('light'); } if (hk < 0.95) placed = false;
        if (mic) { mic.an.getFloatTimeDomainData(mic.buf); let e = 0; for (const v of mic.buf) e += v * v; e = Math.sqrt(e / mic.buf.length); mic.hot = e > 0.09 ? mic.hot + 1 : Math.max(0, mic.hot - 1); if (mic.hot > 5) blow(); }
        if (btn) btn.classList.toggle('on', blown < 0 && s > 0.3 && s < 0.97);
        if (blown < 0 && s > 0.8) blow();
        const bt2 = blown >= 0 ? time - blown : -1;
        for (let i = 0; i < NC; i++) {
          const out = bt2 >= 0 && bt2 > (i / NC) * 0.35; const b = base[i];
          FP[i * 3] = b.x + Math.sin(time * 13 + i) * 0.006; FP[i * 3 + 1] = out ? -50 : b.y + Math.sin(time * 17 + i * 2) * 0.008; FP[i * 3 + 2] = b.z;
        }
        fGeo.attributes.position.needsUpdate = true; flames.material.size = 0.14 + Math.sin(time * 21) * 0.008;
        smoke.material.opacity = bt2 >= 0 ? 0.45 * (1 - clamp((bt2 - 1.5) / 2.5)) : 0;
        if (bt2 >= 0) { SD.forEach((d, j) => { const life = bt2 - (d.i / NC) * 0.35 - d.o * 0.4; const b = base[d.i]; if (life < 0) { SP[j * 3 + 1] = -50; return; } SP[j * 3] = b.x + Math.sin(life * 3 + d.o * 6) * 0.05 * life; SP[j * 3 + 1] = b.y + life * 0.35; SP[j * 3 + 2] = b.z + Math.cos(life * 2.4 + d.o * 6) * 0.05 * life; }); sGeo.attributes.position.needsUpdate = true; }
        if (bt2 >= 0 && bt2 < 9) { KD.forEach((k, i) => { k.v.y -= 3.2 * dt; k.v.multiplyScalar(1 - dt * 0.9); if (k.v.y < -0.9) k.v.y = -0.9; k.p.addScaledVector(k.v, dt); k.r.addScaledVector(k.w, dt); if (k.p.y < 0.63 && Math.hypot(k.p.x, k.p.z) < 2.2) { k.p.y = 0.63; k.v.set(0, 0, 0); k.w.set(0, 0, 0); } else if (k.p.y < 0.01) { k.p.y = 0.01; k.v.set(0, 0, 0); k.w.set(0, 0, 0); } dm.position.copy(k.p); dm.rotation.set(k.r.x, k.r.y, k.r.z); dm.scale.setScalar(1); dm.updateMatrix(); confetti.setMatrixAt(i, dm.matrix); }); confetti.instanceMatrix.needsUpdate = true; }
        const fl = blown < 0 ? 1 : 1 - clamp(bt2 / 0.4);
        const base2 = { k: [V(1.2, 6.5, 4.5), V(0, 1.6, 0), col(0xffe9cc), 10 + (1 - fl) * 30, 0.42], a: [V(0, TOP + 1.0, 0.3), col(0xffa040), fl * (6.0 + Math.sin(time * 23) * 0.6 + Math.sin(time * 37) * 0.35), 6], b: [V(-2.5, 2.6, -2), col(0x5a7dff), 3 + (1 - fl) * 4, 10] };
        setL(o, mixL(followL(heroAt(s)), base2, range(s, 0.04, 0.2)));
      },
      cam(s) {
        const a = ease(range(s, 0.12, 0.34)), b = ease(range(s, 0.62, 1));
        const pos = V(0.6, 1.9, 4.6).lerp(V(0, 2.55, 2.6), a);
        const tgt = V(0, 1.3, 0.6).lerp(V(0, 2.05, 0), a);
        const ang = b * 0.9; const orbit = V(Math.sin(ang) * 4.4, 2.7, Math.cos(ang) * 4.4);
        pos.lerp(orbit, b); tgt.lerp(V(0, 1.55, 0), b);
        const hp = heroAt(Math.min(s, 0.1)), w = 1 - ease(range(s, 0.07, 0.17));
        pos.lerp(hp.clone().add(FOLLOW.off), w); tgt.lerp(hp, w);
        return { pos, tgt, fov: lerp(42, FOLLOW.fov, w), pf: lerp(1.55, FOLLOW.pf, w) };
      },
      tap() { if (lastS > 0.3 && blown < 0) { blow(); return true; } return false; },
      hold(t) { return blown >= 0 && t - blown < 1.6 ? 0.86 : 1; },            // свечи гаснут, летит конфетти
    };
  }

  const list = [stock(OFF(0)), slot(OFF(1)), cake(OFF(2))];
  list.forEach(s => s.grp.visible = false);
  let cur = -1;
  const tmp = V();
  return {
    list,
    // докуда сюжет может ехать прямо сейчас (в общей шкале прогресса): незавершённая анимация держит
    holdPP(time, carEnd) { let cap = 1; list.forEach((S, i) => { const h = S.hold ? S.hold(time) : 1; if (h < 1) cap = Math.min(cap, carEnd + (i + h) / list.length * (1 - carEnd)); }); return cap; },
    update(q, dt, time, portrait, camera) {
      const idx = Math.min(list.length - 1, Math.floor(q * list.length));
      const s = clamp(q * list.length - idx);
      if (idx !== cur) { if (cur >= 0) list[cur].grp.visible = false; cur = idx; list[cur].grp.visible = true; }
      const S = list[cur]; S.update(s, dt, time);
      dark.visible = darkK > 0.003 && darkK < 0.997; dark.material.uniforms.a.value = 1 - darkK;
      const c = S.cam(s); const o = S.grp.position;
      const pf = c.pf ?? 1.55;
      tmp.copy(c.pos).sub(c.tgt).multiplyScalar(lerp(1, pf, portrait));
      camera.position.copy(c.tgt).add(tmp).add(o); camera.lookAt(tmp.copy(c.tgt).add(o));
      const fov = c.fov + portrait * 10; if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
      return s;
    },
    leave() { if (cur >= 0) list[cur].grp.visible = false; cur = -1; dark.visible = false; restore(); const b = document.getElementById('blow'); b && b.classList.remove('on'); },
    tap() { return cur >= 0 ? list[cur].tap() : false; },
    showAll(v) { list.forEach((s, i) => s.grp.visible = v || i === cur); dark.visible = v; },
  };
}
