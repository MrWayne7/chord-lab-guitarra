/* Guitarra 3D de Chord Lab. Un solo lienzo que viaja entre pantallas.
   hero: la guitarra completa. neck: el mástil con el acorde. road: la autopista de arpegios. */
window.G3 = (() => {
  const T = window.THREE;
  if (!T) return null;
  let R, cv, box, host = null, mode = '', O = {}, raf = 0, wake = 0, W = 1, H = 1, seen = true, last = 0;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return null;

  const NEON = 0x00ff9c, BONE = 0xf1ead6, FCOL = { p: 0xff7a45, i: 0xffd23a, m: 0x00ff9c, a: 0x66bdff };
  const scenes = {}, cam = new T.PerspectiveCamera(28, 1, .1, 400), ray = new T.Raycaster(), ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const V = (x, y, z) => new T.Vector3(x, y, z), lerp = (a, b, k) => a + (b - a) * k;

  /* ---- texturas dibujadas ---- */
  function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t }
  function seed(n) { return () => (n = (n * 16807) % 2147483647) / 2147483647 }
  const wood = () => tex(512, 2048, (g, w, h) => {
    const r = seed(7); g.fillStyle = '#3a2118'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) { const x = r() * w; g.strokeStyle = `rgba(${r() > .5 ? '14,6,4' : '112,66,44'},${.05 + r() * .22})`; g.lineWidth = .6 + r() * 3; g.beginPath(); g.moveTo(x, -10); const a = (r() - .5) * 40; g.bezierCurveTo(x + a, h * .3, x - a, h * .7, x + (r() - .5) * 30, h + 10); g.stroke() }
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(8,3,2,${r() * .5})`; g.fillRect(r() * w, r() * h, 1.2, 6 + r() * 26) }
  });
  const burst = () => tex(1024, 1312, (g, w, h) => {
    const r = seed(23), d = g.createRadialGradient(w / 2, h * .6, 40, w / 2, h * .58, h * .6);
    d.addColorStop(0, '#17a06c'); d.addColorStop(.38, '#0c7450'); d.addColorStop(.66, '#04382a'); d.addColorStop(1, '#010b08'); g.fillStyle = d; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'overlay';
    for (let i = 0; i < 420; i++) { const x = r() * w / 2; for (const s of [1, -1]) { g.strokeStyle = `rgba(${r() > .5 ? '255,255,255' : '0,0,0'},${.02 + r() * .06})`; g.lineWidth = .6 + r() * 2.4; g.beginPath(); g.moveTo(w / 2 + s * x, 0); g.bezierCurveTo(w / 2 + s * (x + 20), h * .35, w / 2 + s * (x - 16), h * .65, w / 2 + s * (x + 8), h); g.stroke() } }
  });
  const labels = {};
  function label(t, col = '#00170d') { const k = t + col; return labels[k] || (labels[k] = tex(128, 128, (g) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; const n = t.length; g.font = `700 ${n > 2 ? 58 : n > 1 ? 74 : 92}px "Familjen Grotesk",system-ui,sans-serif`; g.fillText(t, 64, 70) })) }
  const lmat = (t, c) => new T.MeshBasicMaterial({ map: label(t, c), transparent: true, depthWrite: false, toneMapped: false });

  /* ---- materiales ---- */
  let M;
  function mats() {
    const st = (o) => new T.MeshStandardMaterial(o), ph = (o) => new T.MeshPhysicalMaterial(o), wt = wood();
    M = {
      wood: st({ map: wt, roughness: .52, metalness: 0, envMapIntensity: .55 }), lac: ph({ map: burst(), roughness: .42, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: .55 }),
      side: ph({ color: 0x03140e, roughness: .35, clearcoat: 1, clearcoatRoughness: .06 }), black: ph({ color: 0x070a09, roughness: .5, clearcoat: .8, clearcoatRoughness: .12, envMapIntensity: .45 }),
      nick: st({ color: 0xc9cec6, metalness: 1, roughness: .3, envMapIntensity: .75 }), gold: st({ color: 0xd9b46a, metalness: 1, roughness: .28 }), bone: ph({ color: 0xe6dcc0, roughness: .45, clearcoat: .4, envMapIntensity: .45 }),
      pearl: ph({ color: 0xe6f3ec, roughness: .12, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6 }), ebony: ph({ color: 0x17110e, roughness: .45, clearcoat: .5 }),
      dark: new T.MeshBasicMaterial({ color: 0x010403 }), glow: new T.MeshBasicMaterial({ color: NEON, toneMapped: false })
    }
  }
  /* cuerda que vibra en la tarjeta gráfica */
  function string(len, r, bronze, axis) {
    const g = new T.CylinderGeometry(r, r, len, 8, 48), m = new T.MeshStandardMaterial({ color: bronze ? 0xc98f48 : 0xdfe5e2, metalness: 1, envMapIntensity: .8, roughness: bronze ? .38 : .24 }), u = { a: { value: 0 }, t: { value: 0 }, l: { value: len } };
    m.onBeforeCompile = s => { s.uniforms.uA = u.a; s.uniforms.uT = u.t; s.uniforms.uL = u.l; s.vertexShader = 'uniform float uA,uT,uL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat q=position.y/uL+.5;transformed.x+=uA*sin(3.14159*q)*sin(uT*62.+q*2.);') };
    m.customProgramCacheKey = () => 'cuerda'; const o = new T.Mesh(g, m); o.castShadow = true; o.u = u; return o
  }
  function env() {
    const s = new T.Scene(), b = (x, y, z, w, h, d, c, k) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m) };
    s.background = new T.Color(0x0a100d); b(0, 14, 6, 16, 1, 7, 0xffffff, 9); b(-14, 3, 5, 1, 14, 4, 0xfff0d6, 6); b(14, -2, 5, 1, 12, 3, 0x7dffd0, 4); b(3, 2, 16, 5, 9, 1, 0xffffff, 1.6); b(0, -14, 0, 20, 1, 20, 0x0b3a29, 1);
    const p = new T.PMREMGenerator(R), e = p.fromScene(s, .03).texture; p.dispose(); return e
  }
  let ENV;
  function scene(sh) {
    const s = new T.Scene(); s.environment = ENV; const k = new T.DirectionalLight(0xfff3df, 2.4); k.position.set(-7, 9, 16);
    if (sh) { k.castShadow = true; k.shadow.mapSize.set(1024, 1024); const c = k.shadow.camera; c.left = -9; c.right = 9; c.top = 10; c.bottom = -10; c.near = 1; c.far = 50; k.shadow.bias = -.0008; k.shadow.radius = 5 }
    const f = new T.DirectionalLight(0x5dffc0, .9); f.position.set(9, -5, 7); s.add(k, k.target, f); s.k = k; return s
  }
  const fy = (n, L) => -L * (1 - 2 ** (-n / 12));

  function neckPart(g, sp, L, nf, w, z) {
    const len = -fy(nf, L) + .25, m = (a, b, x, y, zz) => { const o = new T.Mesh(a, b); o.position.set(x, y, zz); o.receiveShadow = true; g.add(o); return o };
    m(new T.BoxGeometry(w, len, .5 * z), M.wood, 0, -len / 2, -.25 * z);
    for (const s of [-1, 1]) m(new T.BoxGeometry(.07 * z, len, .52 * z), M.bone, s * (w / 2 + .03 * z), -len / 2, -.25 * z);
    const fg = new T.CylinderGeometry(.075 * z, .075 * z, w, 10); fg.rotateZ(Math.PI / 2);
    for (let i = 1; i <= nf; i++) { const o = m(fg, M.nick, 0, fy(i, L), .01); o.scale.z = .75; o.castShadow = true }
    m(new T.BoxGeometry(w + .14 * z, .26 * z, .62 * z), M.bone, 0, .13 * z, -.06 * z).castShadow = true;
    const ig = new T.CircleGeometry(.24 * z, 28); for (const i of [3, 5, 7, 9, 12, 15, 17, 19]) if (i <= nf) { const y = (fy(i, L) + fy(i - 1, L)) / 2; for (const x of i === 12 ? [-w * .25, w * .25] : [0]) m(ig, M.pearl, x, y, .006) }
  }

  /* ---- 1. la guitarra completa ---- */
  function buildHero() {
    const s = scene(true), g = new T.Group(), L = 25, sp = .37, z = .5, w = 2.35, y14 = fy(14, L); s.add(g);
    neckPart(g, sp, L, 19, w, z);
    const nb = new T.Mesh(new T.CylinderGeometry(w / 2, w / 2, -y14 + 1, 24, 1, false, Math.PI / 2, Math.PI), M.black); nb.scale.z = .75; nb.position.set(0, y14 / 2 - .5, -.24); g.add(nb);
    const pl = [[0, .05], [-2.6, -.05], [-5, -1.3], [-5.7, -3.8], [-4.95, -6.8], [-5.15, -9], [-7, -11.8], [-7.6, -14.4], [-6.5, -17.3], [-3.5, -19], [0, -19.4], [3.5, -19], [6.5, -17.3], [7.6, -14.4], [7, -11.8], [5.15, -9], [4.95, -6.9], [5.5, -5], [4.9, -3.5], [3.4, -3.9], [2, -3], [1.45, -1.4], [1.25, -.1]],
      cu = new T.CatmullRomCurve3(pl.map(p => V(p[0], p[1], 0)), true, 'catmullrom', .5), pts = cu.getSpacedPoints(180), sh = new T.Shape(pts.map(p => new T.Vector2(p.x, p.y))), hy = -4.6, hr = 1.95, ho = new T.Path(); ho.absarc(0, hy, hr, 0, 6.2832, true); sh.holes.push(ho);
    M.lac.map.repeat.set(1 / 16, 1 / 20.5); M.lac.map.offset.set(.5, .97);
    const bg = new T.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: true, bevelSize: .16, bevelThickness: .16, bevelSegments: 4, curveSegments: 40 }), B = new T.Group(); B.position.set(0, y14, -3.95); g.add(B);
    const bm = new T.Mesh(bg, [M.lac, M.side]); bm.castShadow = bm.receiveShadow = true; B.add(bm);
    B.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.filter((_, i) => i % 2).map(p => V(p.x * 1.012, p.y + (p.y + 9.7) * .008, 3.47)), true), 220, .1, 8, true), M.bone));
    const back = new T.Mesh(new T.CircleGeometry(hr + .4, 40), new T.MeshBasicMaterial({ color: 0x021810 })); back.position.set(0, hy, .6); B.add(back);
    const gl = new T.Mesh(new T.TorusGeometry(hr - .12, .05, 10, 80), new T.MeshBasicMaterial({ color: NEON, toneMapped: false })); gl.position.set(0, hy, 3.1); B.add(gl); s.glow = gl;
    for (const [a, b, m] of [[2.1, 2.2, M.bone], [2.26, 2.52, M.pearl], [2.58, 2.66, M.bone]]) { const r = new T.Mesh(new T.RingGeometry(a, b, 80), m); r.position.set(0, hy, 3.575); r.receiveShadow = true; B.add(r) }
    const by = -L - y14, br = new T.Mesh(new T.CapsuleGeometry(.55, 4.6, 8, 20), M.ebony); br.rotation.z = Math.PI / 2; br.scale.z = .5; br.position.set(0, by - .35, 3.62); br.castShadow = true; B.add(br);
    const sd = new T.Mesh(new T.BoxGeometry(2.7, .13, .5), M.bone); sd.position.set(0, by, 3.95); B.add(sd);
    s.st = []; for (let i = 0; i < 6; i++) { const x = (i - 2.5) * sp, t = string(L + .4, .035 - i * .0035, i < 4); t.position.set(x * 1.06, -L / 2, .17); t.rotation.z = x * .0045; g.add(t); s.st.push(t); const p = new T.Mesh(new T.SphereGeometry(.12, 14, 10), M.pearl); p.position.set(x * 1.15, by - .72, 3.95); B.add(p) }
    const hs = new T.Shape(); hs.moveTo(-1.2, 0); hs.bezierCurveTo(-1.3, .8, -1.75, 1, -1.7, 1.9); hs.lineTo(-1.5, 5.4); hs.bezierCurveTo(-1, 5.9, -.4, 5.3, 0, 5.75); hs.bezierCurveTo(.4, 5.3, 1, 5.9, 1.5, 5.4); hs.lineTo(1.7, 1.9); hs.bezierCurveTo(1.75, 1, 1.3, .8, 1.2, 0);
    const hg = new T.Group(), hm = new T.Mesh(new T.ExtrudeGeometry(hs, { depth: .4, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 3 }), M.black); hm.position.z = -.45; hg.add(hm); hg.position.y = .25; hg.rotation.x = -.2; g.add(hg);
    for (let i = 0; i < 6; i++) { const L_ = i < 3, k = L_ ? 2 - i : i - 3, y = 4.5 - k * 1.2, x = L_ ? -1.05 : 1.05, po = new T.Mesh(new T.CylinderGeometry(.13, .16, .55, 16), M.gold); po.rotation.x = Math.PI / 2; po.position.set(x, y, .2); const kn = new T.Mesh(new T.SphereGeometry(.32, 18, 12), M.gold); kn.scale.set(1.25, .8, .5); kn.position.set(L_ ? -2.35 : 2.35, y, -.3); const sh2 = new T.Mesh(new T.CylinderGeometry(.06, .06, .8, 8), M.gold); sh2.rotation.z = Math.PI / 2; sh2.position.set(L_ ? -1.9 : 1.9, y, -.3); hg.add(po, kn, sh2); const a = V((i - 2.5) * sp, .05, .1), b = V(x, y, .28), ln = new T.Mesh(new T.CylinderGeometry(.02, .02, a.distanceTo(b), 5), M.nick); ln.position.copy(a).add(b).multiplyScalar(.5); ln.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); hg.add(ln) }
    const n = 70, pa = new Float32Array(n * 3), rr = seed(5); for (let i = 0; i < n; i++) { pa[i * 3] = (rr() - .5) * 46; pa[i * 3 + 1] = (rr() - .5) * 30; pa[i * 3 + 2] = rr() * 14 - 2 } const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pa, 3)); s.dust = new T.Points(pg, new T.PointsMaterial({ color: 0x9dffd8, size: .11, transparent: true, opacity: .45, depthWrite: false })); s.add(s.dust);
    g.children.forEach(o => o.position.y += 18.5); const wr = new T.Group(); wr.add(g); s.add(wr); s.g = wr; const c = s.k.shadow.camera; c.left = c.bottom = -24; c.right = c.top = 24; c.far = 80; c.updateProjectionMatrix(); s.k.position.set(-14, 18, 30); return s
  }

  /* ---- 2. el mástil con el acorde ---- */
  const NL = 29, NW = 6.3;
  function buildNeck() {
    const s = scene(true); neckPart(s, 1, NL, 19, NW, 1); s.st = [];
    const hs = new T.Mesh(new T.BoxGeometry(NW + .3, 4, .5), M.black); hs.position.set(0, 2.28, -.5); hs.receiveShadow = true; s.add(hs);
    for (let i = 0; i < 6; i++) { const t = string(30, .078 - i * .009, i < 4); t.position.set(i - 2.5, -12, .2); s.add(t); s.st.push(t) }
    const pg = new T.PlaneGeometry(.72, .72), sg = new T.SphereGeometry(.43, 32, 20);
    s.dot = [...Array(6)].map((_, i) => { const g = new T.Group(), b = new T.Mesh(sg, new T.MeshPhysicalMaterial({ color: BONE, roughness: .4, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: .4 })); b.scale.z = .62; b.castShadow = true; const l = new T.Mesh(pg, lmat('1')); l.position.z = .29; g.add(b, l); g.position.set(i - 2.5, -1, .3); g.scale.setScalar(.001); g.b = b; g.l = l; g.to = { x: i - 2.5, y: -1, s: 0 }; s.add(g); return g });
    s.bar = new T.Mesh(new T.CapsuleGeometry(.37, 1, 10, 24), new T.MeshPhysicalMaterial({ color: BONE, roughness: .4, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: .4 })); s.bar.rotation.z = Math.PI / 2; s.bar.castShadow = true; s.bar.scale.set(1, .001, .001); s.bar.to = { x: 0, y: -1, w: 0 }; s.bar.position.z = .27; s.add(s.bar);
    const rg = new T.TorusGeometry(.42, .05, 10, 40); s.gh = [...Array(6)].map((_, i) => { const m = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0x9dffd8, transparent: true, opacity: 0, toneMapped: false })); m.position.set(i - 2.5, -1, .32); s.add(m); return m });
    const og = new T.TorusGeometry(.23, .055, 10, 36); s.op = [...Array(6)].map((_, i) => { const o = new T.Mesh(og, new T.MeshBasicMaterial({ color: BONE, toneMapped: false })), x = new T.Mesh(pg, lmat('×', '#ff6a4d')); s.add(o, x); return { o, x } });
    s.num = [...Array(5)].map(() => { const m = new T.Mesh(new T.PlaneGeometry(.8, .8), lmat('1', '#9db0a7')); s.add(m); return m }); s.cy = -3.5; s.cd = 20; s.ty = -3.5; s.th = 7; return s
  }
  function setNeck() {
    const s = scenes.neck, v = O.v, X = i => (O.lefty ? 2.5 - i : i - 2.5), mx = Math.max(0, ...v.f), fs = v.f.filter(x => x > 0), base = O.base || (mx <= 5 ? 1 : Math.min(...fs)), my = f => (fy(f, NL) + fy(f - 1, NL)) / 2 - (fy(f - 1, NL) - fy(f, NL)) * .06, top = fy(base - 1, NL), bot = fy(base + 4, NL);
    s.dot.forEach((d, i) => { const f = v.f[i], on = f > 0; d.to = { x: X(i), y: on ? my(f) : d.to.y, s: on ? 1 : 0 }; if (d.scale.x < .05) d.position.set(X(i), d.to.y, .3); if (on) { d.b.material.color.set(O.root[i] ? 0x00d884 : BONE); d.b.material.emissive.set(O.root[i] ? 0x00a562 : 0x2a261c); d.b.material.emissiveIntensity = O.root[i] ? .7 : 1; d.l.material.map = label(O.lab[i] || ''); } });
    const b = v.bar; s.bar.to = b ? { x: (X(b[1]) + X(b[2])) / 2, y: my(b[0]), w: Math.abs(b[2] - b[1]) + .001 } : { ...s.bar.to, w: 0 };
    s.gh.forEach((g, i) => { const f = O.next ? O.next.f[i] : -1; g.position.set(X(i), f > 0 ? my(f) : -1, .34); g.tg = f > 0 && f !== v.f[i] ? .75 : 0 });
    s.op.forEach((m, i) => { const y = top + (base === 1 ? .72 : .36); m.o.position.set(X(i), y, .3); m.x.position.set(X(i), y, .3); m.o.visible = v.f[i] === 0; m.x.visible = v.f[i] < 0; m.o.material.color.set(O.root[i] ? NEON : BONE) });
    s.num.forEach((m, k) => { const f = base + k; m.material.map = label(String(f), k === 0 && base > 1 ? '#00ff9c' : '#9db0a7'); m.position.set(-NW / 2 - .62, (fy(f, NL) + fy(f - 1, NL)) / 2, .1) });
    s.st.forEach((t, i) => { t.position.x = X(i); t.material.opacity = v.f[i] < 0 ? .4 : 1; t.material.transparent = v.f[i] < 0 }); s.ty = (top + 1 + bot) / 2; s.th = top + 1.15 - bot; s.k.position.set(-6, s.ty + 9, 16); s.k.target.position.set(0, s.ty, 0)
  }

  /* ---- 3. la autopista de arpegios ---- */
  const LS = 1.35;
  function buildRoad() {
    const s = scene(false); s.fog = new T.Fog(0x04120d, 16, 40); const top = new T.Mesh(new T.PlaneGeometry(40, 70), new T.MeshPhysicalMaterial({ color: 0x064632, roughness: .55, clearcoat: .6, clearcoatRoughness: .2, envMapIntensity: .3 })); top.rotation.x = -Math.PI / 2; top.position.set(0, -.5, -22); s.add(top);
    const hole = new T.Mesh(new T.CircleGeometry(5.1, 80), new T.MeshBasicMaterial({ color: 0x010806, fog: false })); hole.rotation.x = -Math.PI / 2; hole.position.y = -.47; s.add(hole);
    for (const [a, b, m] of [[5.1, 5.24, M.bone], [5.34, 5.8, M.pearl], [5.9, 6.02, M.bone]]) { const r = new T.Mesh(new T.RingGeometry(a, b, 96), m); r.rotation.x = -Math.PI / 2; r.position.y = -.46; s.add(r) }
    s.ring = new T.Mesh(new T.TorusGeometry(5.02, .05, 8, 100), new T.MeshBasicMaterial({ color: NEON, toneMapped: false, transparent: true })); s.ring.rotation.x = Math.PI / 2; s.ring.position.y = -.42; s.add(s.ring);
    s.st = []; for (let i = 0; i < 6; i++) { const t = string(64, .075 - i * .0085, i < 4); t.rotation.x = Math.PI / 2; t.position.set((i - 2.5) * LS, 0, -22); s.add(t); s.st.push(t) }
    const line = new T.Mesh(new T.BoxGeometry(LS * 6.1, .03, .1), new T.MeshBasicMaterial({ color: BONE, toneMapped: false })); line.position.set(0, .02, 0); s.add(line);
    s.beat = [...Array(16)].map(() => { const m = new T.Mesh(new T.BoxGeometry(LS * 6.1, .02, .05), new T.MeshBasicMaterial({ color: 0x9dffd8, transparent: true, opacity: .22 })); m.visible = false; s.add(m); return m });
    const pg = new T.PlaneGeometry(.82, .82), cg = new T.CylinderGeometry(.5, .56, .24, 36); s.pk = [...Array(56)].map(() => { const g = new T.Group(), b = new T.Mesh(cg, new T.MeshStandardMaterial({ roughness: .5, transparent: true, envMapIntensity: .16 })), l = new T.Mesh(pg, lmat('P')); l.rotation.x = -Math.PI / 2; l.position.y = .125; g.add(b, l); g.b = b; g.l = l; g.visible = false; s.add(g); return g });
    s.fx = [...Array(12)].map(() => { const m = new T.Mesh(new T.TorusGeometry(.55, .06, 8, 36), new T.MeshBasicMaterial({ transparent: true, toneMapped: false })); m.rotation.x = Math.PI / 2; m.visible = false; m.age = 9; s.add(m); return m }); s.fi = 0; return s
  }

  /* ---- motor ---- */
  function init() {
    if (R) return; box = document.createElement('div'); box.className = 'g3'; R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); R.toneMapping = T.LinearToneMapping; R.toneMappingExposure = .8; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; cv = R.domElement; box.append(cv); box.g3 = true; mats(); ENV = env();
    let down = false, li = null; const lane = e => { const r = cv.getBoundingClientRect(), p = new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(p, cam); const h = V(0, 0, 0), ok = ray.ray.intersectPlane(mode === 'road' ? new T.Plane(V(0, 1, 0), 0) : new T.Plane(V(0, 0, 1), -.2), h); if (!ok) return null; let i = Math.round(h.x / (mode === 'road' ? LS : 1) + 2.5); if (i < 0 || i > 5) return null; return O.lefty ? 5 - i : i };
    cv.addEventListener('pointerdown', e => { ptr.tx = 0; if (mode === 'hero') { O.tap && O.tap(); return } down = true; li = lane(e); if (O.hit) O.hit(li); try { cv.setPointerCapture(e.pointerId) } catch { } });
    cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); if (e.pointerType === 'mouse' || down) { ptr.tx = (e.clientX - r.left) / r.width * 2 - 1; ptr.ty = (e.clientY - r.top) / r.height * 2 - 1; go(300) } if (!down || mode !== 'neck') return; const i = lane(e); if (i == null || i === li) return; if (li == null) O.hit && O.hit(i); else for (let k = li; k !== i;) { k += Math.sign(i - k); O.hit && O.hit(k) } li = i });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(t, () => { down = false; ptr.tx = ptr.ty = 0; go(400) });
    new ResizeObserver(size).observe(box); new IntersectionObserver(e => { seen = e[0].isIntersecting; go(100) }).observe(box); document.addEventListener('visibilitychange', () => go(100));
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); api.dead = true; box.remove(); host = null; window.g3Lost && window.g3Lost() })
  }
  function size() { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; W = w; H = h; R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); R.setSize(w, h, false); cam.aspect = w / h; go(200) }
  function go(ms) { wake = Math.max(wake, performance.now() + ms); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick) } }
  function tick(now) {
    raf = 0; if (!host || !box.isConnected || !seen || document.hidden || !box.offsetParent) return; const dt = Math.min(.05, (now - last) / 1000), k = still ? 1 : 1 - Math.exp(-dt * 11); last = now; const s = scenes[mode], tn = now / 1000; let busy = mode === 'hero' ? !still : mode === 'road'; ptr.x = lerp(ptr.x, ptr.tx, k * .5); ptr.y = lerp(ptr.y, ptr.ty, k * .5);
    for (const t of s.st) { const a = t.u.a; if (a.value > .002) { a.value *= Math.exp(-dt * 3.4); t.u.t.value = tn; busy = true } else a.value = 0 }
    if (mode === 'hero') {
      const a = still ? 0 : Math.sin(tn * .45); s.g.rotation.set(-.32 + ptr.y * .1 + Math.cos(tn * .37) * .03, .34 * a + ptr.x * .3, O.z ?? 1.02); s.dust.rotation.z = tn * .02; const e = s.st.reduce((m, t) => Math.max(m, t.u.a.value), 0); s.glow.material.color.set(NEON).multiplyScalar(.75 + e * 9 + .15 * Math.sin(tn * 1.7)); cam.fov = 26; const f = O.fit || 27; cam.position.set(0, 0, f / (2 * Math.tan(13 * Math.PI / 180)) / Math.min(1.25, cam.aspect)); s.g.position.set(O.x || 0, O.y || 0, 0); cam.lookAt(0, 0, 0)
    } else if (mode === 'neck') {
      for (const d of s.dot) { const p = d.position, q = d.to, z = d.scale.x; p.x = lerp(p.x, q.x, k); p.y = lerp(p.y, q.y, k); const mv = Math.abs(p.y - q.y) + Math.abs(p.x - q.x); p.z = .3 + Math.min(.9, mv * .5); d.scale.setScalar(Math.max(.001, lerp(z, q.s, k))); if (mv > .01 || Math.abs(z - q.s) > .01) busy = true; d.visible = z > .02 }
      const b = s.bar, q = b.to; b.position.x = lerp(b.position.x, q.x, k); b.position.y = lerp(b.position.y, q.y, k); const on = q.w ? 1 : 0; b.scale.x = lerp(b.scale.x, on || .001, k); b.scale.z = lerp(b.scale.z, on ? .6 : .001, k); b.scale.y = lerp(b.scale.y, q.w ? (q.w + .74) / 1.74 : .001, k); b.visible = b.scale.x > .03; if (Math.abs(b.position.y - q.y) > .01 && on) busy = true;
      for (const g of s.gh) { g.material.opacity = lerp(g.material.opacity, g.tg || 0, k * .6); g.visible = g.material.opacity > .02 }
      s.cy = lerp(s.cy, s.ty, k * .7); const nh = s.th, tg = Math.tan(14 * Math.PI / 180) * 2, D = Math.max(nh * 1.06 / tg, 8.1 / (tg * cam.aspect)); s.cd = lerp(s.cd, D, k * .7); if (Math.abs(s.cy - s.ty) > .01 || Math.abs(s.cd - D) > .02 || Math.abs(ptr.x - ptr.tx) > .01) busy = true;
      cam.fov = 28; const ax = ptr.x * .16, ay = -.24 - ptr.y * .07; cam.position.set(Math.sin(ax) * s.cd - .22, s.cy + Math.sin(ay) * s.cd, Math.cos(ay) * Math.cos(ax) * s.cd); cam.lookAt(-.22, s.cy, 0)
    } else {
      const P = O.pos(), g = O.gap, a = Math.max(0, Math.floor(P)); let n = 0, bi = 0; for (const p of s.pk) p.visible = false; for (const b of s.beat) b.visible = false;
      for (let i = a; i < P + 30 / g && n < 54; i++) { const z = -(i - P) * g; if (z > 1.2) continue; if (i % O.per === 0 && bi < 16) { const b = s.beat[bi++]; b.visible = true; b.position.set(0, .005, z); b.material.opacity = i % O.bar === 0 ? .7 : .2 }
        for (const [st, f] of O.note(i)) { if (n >= 56) break; const p = s.pk[n++], c = FCOL[f.toLowerCase()], fade = z > 0 ? Math.max(0, 1 - z * 1.4) : 1, near = i === O.cur?.(); p.visible = fade > .02; p.position.set((O.lefty ? 2.5 - st : st - 2.5) * LS, .16, z); p.scale.setScalar(near ? 1.18 + .06 * Math.sin(tn * 7) : 1); p.b.material.color.set(c); p.b.material.emissive.set(c); p.b.material.emissiveIntensity = near ? .62 : .3; p.b.material.opacity = fade; p.l.material.map = label(f.toUpperCase()); p.l.material.opacity = fade } }
      for (const m of s.fx) { if (m.age > 1) { m.visible = false; continue } m.age += dt * 2.4; m.visible = true; m.scale.setScalar(1 + m.age * 1.6); m.material.opacity = 1 - m.age }
      const e = s.st.reduce((m, t) => Math.max(m, t.u.a.value), 0); s.ring.material.color.set(NEON).multiplyScalar(.6 + e * 5); const wd = 8.8, fv = cam.aspect < 1.1 ? 44 : 38; cam.fov = fv; const d = Math.max(12.4, wd / (2 * Math.tan(fv * Math.PI / 360) * cam.aspect) + 2.4); cam.position.set(ptr.x * .8, d * .66, d * .62); cam.lookAt(0, 0, -d * .3); if (still && !O.live?.()) busy = false
    }
    cam.updateProjectionMatrix(); R.render(s, cam); if (busy || now < wake) raf = requestAnimationFrame(tick)
  }
  function mount(el, m, o, h) { init(); if (host !== el || box.parentNode !== el) { el.textContent = ''; el.append(box); host = el } if (!scenes[m]) scenes[m] = { hero: buildHero, neck: buildNeck, road: buildRoad }[m](); const ch = mode !== m; mode = m; O = o; box.style.height = h; box.dataset.m = m; box.setAttribute('role', 'img'); box.setAttribute('aria-label', o.alt || 'Guitarra'); cv.style.touchAction = 'pan-y'; if (m === 'neck') { setNeck(); if (ch) { const s = scenes.neck; s.cy = s.ty } } size(); go(900) }
  const api = {
    dead: false, has: el => !!host && box.parentNode === el, hero: (el, o, h) => mount(el, 'hero', o, h), neck: (el, o, h) => mount(el, 'neck', o, h), road: (el, o, h) => { mount(el, 'road', o, h); const s = scenes.road; s.st.forEach((t, i) => t.position.x = (o.lefty ? 2.5 - i : i - 2.5) * LS) },
    pluck(i, v = 1) { const s = scenes[mode]; if (!s || !s.st[i]) return; s.st[i].u.a.value = (mode === 'neck' ? .13 : mode === 'road' ? .2 : .07) * v; go(200) },
    hit(i, f) { const s = scenes.road; if (!s) return; const m = s.fx[s.fi++ % 12]; m.age = 0; m.material.color.set(FCOL[f.toLowerCase()]); m.position.set((O.lefty ? 2.5 - i : i - 2.5) * LS, .2, 0); api.pluck(i) }, poke: () => go(400), box: () => box
  }; return api
})();
window.g3Ready && window.g3Ready();
