'use strict';
/* the bursts' look and the ground's tremor (cf-explosoes 2). The shake of a burst was set at once (r/60, falling off to 3.5 km whatever the size)
   and drawn as a random jump of the eye's place, never on foot from the eye; the smoke was round blobs with a hard line on the ground. Now:
   the shake comes with the shock (d / SND.c s after the burst, with its boom), strong by the size and weak by the distance, drawn as a smooth
   tremor in every view (a quarter with "reduzir movimento"); the smoke is a flipbook of puffs (xAtlas) that fades into
   the ground; chunks, sparks and a dust ring fly; and the bullet that hits the ground throws earth. The block lives in the 3D part of the page,
   which the harness does not load: its pieces run here */
const fs = require('fs'), vm = require('vm'), H = require('./harness'), { ok, done } = H;
const html = fs.readFileSync(H.PAGE, 'utf8');
console.log('page: ' + H.PAGE);
if (html.indexOf('var XSH = {') < 0) { console.log('no tremor: a page before it'); process.exit(0); }
const fn = s => { const a = html.indexOf(s); return a < 0 ? '' : html.slice(a, html.indexOf('\n}\n', a) + 2); };
const line = s => { const a = html.indexOf(s); return a < 0 ? '' : html.slice(a, html.indexOf('\n', a)); };

/* the tremor's functions in a context of their own: an ear, the battle's clock, a camera that records what is done to it */
const tremor = (o = {}) => {
  const rot = { x: 0, y: 0, z: 0 }, cam = { position: { x: 0, y: 0, z: 0 }, rotateX: a => { rot.x += a; }, rotateY: a => { rot.y += a; }, rotateZ: a => { rot.z += a; } };
  const ctx = vm.createContext({ XOFF: new Set(), Math, console, S: { t: 0, shake: 0, ear: { x: 0, y: 2, z: 0 } }, SND: { c: 343 }, camera: cam, reduced: !!o.reduced,
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v), VU: { uWind: { value: 1 } } });
  vm.runInContext('const xMix = (a, b, k) => a + (b - a) * k;\n' + line('const XSTY = {') + '\n' + fn('function xShakeAdd(') + fn('function xShakeFrame(') + fn('function xShakeCam(') +
    html.slice(html.indexOf('var XSH = {'), html.indexOf('\n', html.indexOf('  q: [], tr: 0', html.indexOf('var XSH = {'))) + 1) + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'xsh.js' });
  return { $: ctx.$, S: ctx.S, cam, rot, VU: ctx.VU };
};
/* the strength that reaches the ear of a burst of radius r at d m, and when */
const felt = (r, d, o) => {
  const T = tremor(o); T.$('xShakeAdd')(d, 2, 0, r);
  let t = 0, first = -1;
  for (; t < 30 && first < 0; t += 1 / 60) { T.S.t = t; T.$('xShakeFrame')(1 / 60); if (T.$('XSH').tr > 0) first = t; }
  return { a: T.$('XSH').tr, at: first, T };
};

console.log('-- the shake comes with the shock, by the size and the distance --');
{
  const g = felt(6, 20), b = felt(100, 20), far = felt(6, 600), bomb = felt(100, 1500);
  ok(g.a > 0 && b.a > g.a * 2, 'a bomb shakes more than a grenade at the same distance (' + b.a.toFixed(2) + ' against ' + g.a.toFixed(2) + ')');
  ok(far.a < g.a * .1, 'a grenade 600 m off is barely felt (' + far.a.toFixed(3) + ')');
  ok(bomb.a > .1, 'a heavy bomb is still felt 1.5 km off (' + bomb.a.toFixed(2) + ')');
  ok(Math.abs(bomb.at - 1500 / 343) < .05, 'it arrives with the boom, ' + (1500 / 343).toFixed(2) + ' s after the burst (' + bomb.at.toFixed(2) + ')');
  ok(g.at < .1, 'close by at once');
  { const T = tremor(); T.$('xShakeAdd')(5, 2, 0, 400); ok(T.$('XSH').q[0].a <= 1.4 + 1e-9, 'what a burst queues is never past XSH.max, 1.4 (' + T.$('XSH').q[0].a.toFixed(2) + ')'); }
  ok(b.T.S.shake > 0 && b.T.S.shake <= 1, 'the pad\'s rumble (S.shake) gets it when it arrives');
  const w = b.T.VU.uWind.value; ok(w > 1, 'the grass bows with the blast\'s gust (wind x' + w.toFixed(2) + ')');
  const T = tremor(); T.$('xShakeAdd')(10000, 2, 0, 4); ok(T.$('XSH').q.length === 0, 'a grenade 10 km off is not queued at all');
}

console.log('-- it fades, slower for the big ones --');
{
  const g = felt(6, 10), b = felt(100, 200);
  const run = (F, s) => { for (let i = 0; i < s * 60; i++) { F.T.S.t += 1 / 60; F.T.$('xShakeFrame')(1 / 60); } return F.T.$('XSH').tr; };
  const ga = run(g, .6) / g.a, ba = run(b, .6) / b.a;
  ok(ga < .35 && ba > ga, 'after .6 s a grenade\'s jolt is gone (' + ga.toFixed(2) + ' left) and a bomb still rolls (' + ba.toFixed(2) + ' left)');
  ok(run(b, 6) === 0, 'and all of it ends');
  ok(g.T.$('XSH').f > b.T.$('XSH').f, 'a small burst shakes quick, a big one slow (' + g.T.$('XSH').f.toFixed(1) + ' against ' + b.T.$('XSH').f.toFixed(1) + ' Hz)');
}

console.log('-- the eye: a smooth tremor --');
{
  const cam = (o, seat) => { const F = felt(60, 50, o); F.T.S.t += .05; F.T.$('xShakeCam')({}, seat); const p = F.T.cam.position, r = F.T.rot; return { mv: Math.hypot(p.x, p.y, p.z), rot: Math.abs(r.x) + Math.abs(r.y) + Math.abs(r.z) }; };
  const full = cam({}), calm = cam({ reduced: true }), seat = cam({}, true);
  ok(full.mv > 0 && full.rot > 0, 'it moves and turns the eye (' + full.mv.toFixed(3) + ' m, ' + full.rot.toFixed(4) + ' rad)');
  ok(calm.rot < full.rot * .5, 'with "reduzir movimento" much less (' + calm.rot.toFixed(4) + ')');
  ok(seat.mv < full.mv && seat.rot > 0, 'in a seat the head is held (moves less) but the view still shakes');
  const T = tremor(); T.S.t = 1; T.S.shake = .8; T.$('xShakeCam')({}, null); ok(T.rot.x !== 0, 'what the rest leave in S.shake (a crash, a hit) shakes the same way');
  /* smooth: two frames 1/60 s apart turn the eye by close amounts, where the old random jump did not */
  const s = tremor(); s.$('XSH').tr = 1; const at = t => { s.rot.x = 0; s.S.t = t; s.$('xShakeCam')({}, null); return s.rot.x; };
  const seq = []; for (let i = 0; i <= 120; i++) seq.push(at(i / 60));
  let jump = 0, amp = 0; for (let i = 0; i < 120; i++) { jump = Math.max(jump, Math.abs(seq[i + 1] - seq[i])); amp = Math.max(amp, Math.abs(seq[i])); }
  ok(jump < amp * .9, 'smooth from frame to frame (largest step ' + jump.toFixed(4) + ' against ' + amp.toFixed(4) + ' at most)');
}

console.log('-- a lost context: nothing grows without end --');
{
  /* a scene whose grass does not set its wind again each frame (vegFrame returns at once without its vegetation): the gust is a bounded
     multiple of the wind that is there (XSH.gust, 3: at most 4 x), whatever the frames, paused or not, and it goes back to it after */
  const T = tremor(); T.$('xShakeAdd')(0, 2, 5, 150);
  let top = 0;
  for (let i = 0; i < 600; i++) { if (i < 300) T.S.t += 1 / 60; T.$('xShakeFrame')(i < 300 ? 1 / 60 : 0); top = Math.max(top, T.VU.uWind.value); }   // the last 300: paused
  ok(Number.isFinite(top) && top > 1 && top <= 1 + T.$('XSH').gust + 1e-9, 'with nobody setting the wind again it stays bounded, paused too (at most x' + top.toFixed(2) + ')');
  for (let i = 0; i < 300; i++) { T.S.t += 1 / 60; T.$('xShakeFrame')(1 / 60); }
  ok(Math.abs(T.VU.uWind.value - 1) < 1e-9, 'and comes back to the wind it had once the gust has passed (' + T.VU.uWind.value.toFixed(3) + ')');
  /* the grass's own wind changes (vegFrame each frame): the gust follows the new one */
  const G = tremor(); G.$('xShakeAdd')(0, 2, 5, 150); G.S.t = .1; G.$('xShakeFrame')(1 / 60);
  G.VU.uWind.value = 2; G.S.t += 1 / 60; G.$('xShakeFrame')(1 / 60); const w2 = G.VU.uWind.value;
  ok(w2 > 2 && w2 <= 2 * (1 + G.$('XSH').gust), 'over a wind the grass set again it gusts from that one (' + w2.toFixed(2) + ')');
  /* paused: the battle's clock stands, and the chase camera adds to its last place (cp += ...): the tremor must not be added again and again */
  const P = tremor(); P.$('XSH').tr = 1; P.S.t = 3;
  P.$('xShakeCam')({}, null); const once = { ...P.cam.position };
  for (let i = 0; i < 100; i++) P.$('xShakeCam')({}, null);
  ok(P.cam.position.x === once.x && P.cam.position.y === once.y && P.cam.position.z === once.z, 'paused, the eye is shaken once, not once a frame (' + once.x.toFixed(3) + ' m)');
}

console.log('-- the wiring: every burst the view draws queues its tremor, once --');
{
  /* blastFx as it was: an instant jolt by r/60 falling off to 3.5 km, raised only when it beats what S.shake holds */
  const q = [], S = { shake: 0, ear: { x: 0, y: 0, z: 0 } }, fb = () => true;
  const ctx = vm.createContext({ XOFF: new Set(), Math, S, XSH: { on: 1 }, XFX: { fb }, fx: { blast: fb }, xShakeAdd: (x, y, z, r) => q.push(r),
    blastFx: (x, y, z, r) => { const d = Math.hypot(x, y, z); if (d < 3500) S.shake = Math.max(S.shake, r / 60 * (1 - d / 3500)); } });
  vm.runInContext(line('blastFx = (g => (x, y, z, r) =>') + '\n;globalThis.$ = s => eval(s);', ctx);
  const bf = ctx.$('blastFx');
  bf(100, 0, 0, 30);
  ok(q.length === 1 && S.shake === 0, 'a burst is queued for its arrival and its instant jolt taken back');
  S.shake = .8; bf(100, 0, 0, 30);
  ok(q.length === 2 && S.shake === .8, 'a shell under the roll of an earlier bomb (S.shake .8 above its own .49) still brings its own tremor');
  S.shake = 0; bf(5000, 0, 0, 400);
  ok(q.length === 3, 'a big one past 3.5 km is queued too: its own fall-off decides');
  ctx.fx.blast = () => false; S.shake = 0; bf(100, 0, 0, 30);
  ok(q.length === 3 && S.shake > 0, 'not a burst inside the nuke, which hushes fx.blast and shakes by its own front');
  const hits = [], seen = [];
  const pc = vm.createContext({ XOFF: new Set(), Math, console, XFX: { err: 0 }, xHit: (x, y, z, k, s) => hits.push(k), puff: (x, y, z, k) => seen.push(k) });
  vm.runInContext(line('puff = (g => (x, y, z, k, s, vx, vy, vz, e) =>') + '\n;globalThis.$ = s => eval(s);', pc);
  const pf = pc.$('puff'); pf(0, 0, 0, 'dust', .5); pf(0, 0, 0, 'spark', 1); pf(0, 0, 0, 'fire', .5); pf(0, 0, 0, 'dust', 3);
  ok(seen.join() === 'dust,spark,fire,dust' && hits.join() === 'dust,spark', 'a round\'s hit keeps its puff and throws earth or sparks besides (xHit); a big puff or a fire does not');
}

console.log('-- the smoke\'s flipbook --');
{
  const ctx = vm.createContext({ XOFF: new Set(), Math, XFX: {}, clamp: (v, a, b) => (v < a ? a : v > b ? b : v), sstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); } });
  vm.runInContext(fn('function xAtlas(N) {') + '\n;globalThis.$ = s => eval(s);', ctx);
  const N = 128, C = N / 4, D = ctx.$('xAtlas')(N), A = (x, y) => D[(y * N + x) * 4 + 3];
  ok(D.length === N * N * 4, 'a square of 4 x 4 puffs, ' + N + ' px');
  const mass = (r, s) => { let m = 0; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) m += A(s * C + x, r * C + y); return m / (C * C * 255); };
  const st = [0, 1, 2, 3].map(s => [0, 1, 2, 3].reduce((a, r) => a + mass(r, s), 0) / 4);
  ok(st[0] > .15 && st[0] > st[3], 'each puff thins as it ages (' + st.map(v => v.toFixed(2)).join(' → ') + ')');
  let edge = 0; for (let r = 0; r < 4; r++) for (let s = 0; s < 4; s++) for (let i = 0; i < C; i++) edge = Math.max(edge, A(s * C + i, r * C), A(s * C, r * C + i), A(s * C + i, r * C + C - 1), A(s * C + C - 1, r * C + i));
  ok(edge < 8, 'nothing at the edge of a cell, so no puff bleeds into the next (' + edge + ')');
  ok(new Set([0, 1, 2, 3].map(r => Math.round(mass(r, 0) * 100))).size > 1, 'four shapes, not one');
}

console.log('-- what flies --');
{
  /* a chunk's pool on flat ground at 0, the meshes recording nothing */
  const nop = () => {}, at = () => ({ updateRange: {} }), nV = 3, D = { p: null, n: 4, i: 0, nV, bp: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), bn: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    dP: new Float32Array(4 * nV * 3), dN: new Float32Array(4 * nV * 3), dC: new Float32Array(4 * nV * 3),
    m: { visible: false, geometry: { drawn: 0, setDrawRange(a, b) { this.drawn = b; }, attributes: { position: at(), normal: at(), color: at() } } },
    o: { position: { set(x, y, z) { this.v = [x, y, z]; } }, quaternion: { copy: nop }, scale: { set(x) { this.s = x; } }, updateMatrix() { const p = this.position.v || [0, 0, 0], s = this.scale.s || 1; this.matrix.elements = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, p[0], p[1], p[2], 1]; }, matrix: { elements: [] } } };
  const ctx = vm.createContext({ XOFF: new Set(), Math, GR: 9.81, rand: (a, b) => a + Math.random() * (b - a), hgt: () => 0, clamp: (v, a, b) => (v < a ? a : v > b ? b : v), xMix: (a, b, k) => a + (b - a) * k,
    xp: nop, xShakeFrame: nop, XQ: { v: { set: nop }, q: { setFromAxisAngle: nop } },
    XFX: { D, SP: { p: new Float32Array(0), n: 0, pos: [], col: [], m: { geometry: { setDrawRange: nop, attributes: {} } } }, R: [], L: [], u: { amb: { value: 1 } } } });
  vm.runInContext(line('const XDS = ') + '\n' + fn('function xDeb(') + fn('function xDebPut(') + fn('function xFrame2(') + '\n;globalThis.$ = s => eval(s);', ctx);
  D.p = new Float32Array(D.n * ctx.$('XDS'));
  ctx.$('xDeb')(0, 20, 0, 3, 0, 0, .4, false, false);
  let ups = 0, prev = 0, low = 1e9, rest = -1;
  for (let t = 0; t < 12; t += 1 / 60) {
    ctx.$('xFrame2')(1 / 60);
    const y = D.p[1], vy = D.p[4];
    if (D.p[7] <= 0) break;
    low = Math.min(low, y); if (prev < 0 && vy > 0) ups++; prev = vy;
    if (rest < 0 && vy === 0 && D.p[3] === 0) rest = t;
  }
  ok(ups === 1, 'a chunk dropped from 20 m bounces once (' + ups + ')');
  ok(rest > 0 && low >= 0, 'then rests on the ground, never under it (lowest ' + low.toFixed(2) + ' m)');
  ok(D.p[7] <= 0, 'and goes away after');
  ok(!D.m.visible && D.m.geometry.drawn === 0, 'with no chunk left nothing is drawn (the debris mesh is hidden, its draw range 0)');
  /* while a chunk flies, the plain buffer holds its corners where it is: the base chunk scaled and moved by its matrix */
  {
    D.i = 0; ctx.$('xDeb')(10, 50, -4, 0, 0, 0, .5, false, true); ctx.$('xFrame2')(1 / 60);
    const y = D.p[1], cx = [D.dP[0], D.dP[1], D.dP[2]];
    ok(D.m.visible && D.m.geometry.drawn === nV, 'a flying chunk is drawn: ' + nV + ' corners');
    /* a chunk whose place went NaN (off the map) is left out of the buffer, never written to the card */
    { const keep = D.dP.slice(); ok(ctx.$('xDebPut')(D, 1, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, NaN, 0, 0, 1], 1, 1, 1) === false && ctx.$('xDebPut')(D, 1, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 1, 1, 1) === false && D.dP.every((v, i) => v === keep[i]), 'a chunk with a NaN place or no size is not written'); }
    ok(Math.abs(cx[0] - (10 + .5)) < 1e-6 && Math.abs(cx[1] - y) < 1e-6 && Math.abs(cx[2] + 4) < 1e-6, 'its first corner sits at the chunk plus the base corner times its size (' + cx.map(v => v.toFixed(2)).join(' ') + ')');
  }

  /* a burst's sparks, chunks and dust ring over land and over water */
  const ring = () => ({ userData: { t: 1, T: 1 }, position: { set(x, y, z) { this.y = y; } }, material: { uniforms: { c: { value: { setRGB(r, g, b) { this.rgb = [r, g, b]; } } } } } });
  const blast = (wet, lv = 1, off = []) => {
    const spk = [], deb = [], R = ring(), g = vm.createContext({ XOFF: new Set(off), Math, camera: null, S: { T: { WL: 2 } }, xDir: () => [0, 1, 0], rand: (a, b) => (a + b) / 2, reduced: false,
      xSpk: () => spk.push(1), xDeb: () => deb.push(1),
      XFX: { lv, spk: [8, 14, 22, 30, 40], deb: [3, 7, 12, 18, 26], debS: [.12, .22, .38, .55, .75], trail: [0, 0, 2, 3, 4], up: [.6, .8, 1, 1.15, 1.3], gr: [0, .6, 1, 1.25, 1.5], grT: [0, .45, .6, .8, 1], R: [R] } });
    vm.runInContext('const GR = 9.81;\n' + line('const XSTY = {') + '\n' + line('const XSTB = ') + '\n' + line('const xSt = ') + '\n' + fn('function xBlast2(') + '\n;globalThis.$ = s => eval(s);', g);
    g.$('xBlast2')(0, wet ? 2 : 0, 0, 30, 2, 100, true, wet, 0, 1);
    return { spk: spk.length, deb: deb.length, R };
  };
  const land = blast(false), sea = blast(true);
  ok(land.spk > 0 && land.deb > 0 && land.R.userData.t === 0, 'a burst on the ground throws sparks and chunks and sends a dust ring');
  const [lr, , lb] = land.R.material.uniforms.c.value.rgb || [0, 0, 1], [sr, sg, sb] = sea.R.material.uniforms.c.value.rgb || [0, 0, 0];
  ok(lr > lb, 'on land the ring is earth, warmer than it is blue (' + (land.R.material.uniforms.c.value.rgb || []).join(' ') + ')');
  ok(Math.min(sr, sg, sb) > .8 && sb >= sr, 'on water it is white spray (' + (sea.R.material.uniforms.c.value.rgb || []).join(' ') + ')');
  ok(sea.deb === 0 && sea.R.position.y > 2, 'water throws no chunks, and its ring sits on the water');
  /* Baixa is the quality a weak or integrated card starts on (GFX.lv 0): there Cinema must not add chunks or sparks over the plain counts
     (XFX.deb and XFX.spk of the class, the counts before any look), since each one is drawn */
  /* the address's switches (?xfx=) take a piece out: a ground burst with sem-anel sends no ring, and the rest still flies */
  const noRing = blast(false, 1, ['sem-anel']);
  ok(noRing.R.userData.t === 1 && noRing.spk > 0 && noRing.deb > 0, 'with ?xfx=sem-anel a burst sends no dust ring and still throws sparks and chunks');
  const weak = blast(false, 0);
  ok(weak.deb <= 12 && weak.spk <= 22 && weak.deb < land.deb && weak.spk < land.spk, 'on Baixa a burst throws no more chunks and sparks than the plain counts (' + weak.deb + ' of 12, ' + weak.spk + ' of 22), fewer than on Média');
}

console.log('-- what the card is given for the chunks and sparks --');
{
  /* the debris took the owner's WebGL down (Brave on Linux, ANGLE's OpenGL, an RTX 3050: ?xfx=sem-estilhacos alone kept it up) while it was an
     InstancedMesh with instanceColor, drawn from the first frame with no instance. Built here with a three.js that records what is made: no
     instanced mesh nor instance attribute, and nothing handed to the card until a chunk or a spark flies */
  const made = [];
  class Attr { constructor(a, n) { this.array = a; this.itemSize = n; this.count = a.length / n; this.updateRange = {}; } setUsage() { return this; } getX(i) { return this.array[i * 3]; } getY(i) { return this.array[i * 3 + 1]; } getZ(i) { return this.array[i * 3 + 2]; } setXYZ(i, x, y, z) { this.array.set([x, y, z], i * 3); } }
  class Geo { constructor() { this.attributes = {}; made.push(this.constructor.name); } setAttribute(k, a) { this.attributes[k] = a; return this; } setDrawRange(a, b) { this.drawn = b; } computeVertexNormals() { this.attributes.normal = new Attr(new Float32Array(this.attributes.position.array.length), 3); } dispose() {} rotateX() { return this; } }
  class Ico extends Geo { constructor() { super(); this.setAttribute('position', new Attr(new Float32Array(60 * 3).map((_, i) => ((i * 7) % 5) / 5 - .4), 3)); } }
  class Obj { constructor(g, m) { this.geometry = g; this.material = m; this.visible = true; this.userData = {}; made.push(this.constructor.name); } }
  const THREE = { BufferGeometry: Geo, IcosahedronGeometry: Ico, RingGeometry: class extends Geo {}, BufferAttribute: Attr, InstancedBufferAttribute: class extends Attr { constructor(a, n) { super(a, n); made.push('InstancedBufferAttribute'); } },
    Mesh: class Mesh extends Obj {}, InstancedMesh: class InstancedMesh extends Obj { constructor(g, m, n) { super(g, m); this.count = n; this.instanceMatrix = new Attr(new Float32Array(n * 16), 16); } setColorAt(i) { if (!this.instanceColor) this.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * this.count), 3); } } /* three r128's own rule: the colour buffer is sized by count when first set */, LineSegments: class LineSegments extends Obj {}, Points: class Points extends Obj {},
    MeshLambertMaterial: class { constructor(o) { Object.assign(this, o); } }, LineBasicMaterial: class { constructor(o) { Object.assign(this, o); made.push('LineBasicMaterial'); } }, ShaderMaterial: class { constructor(o) { Object.assign(this, o); } },
    Object3D: class { constructor() { this.matrix = { elements: [] }; } }, Color: class { constructor(r, g, b) { this.r = r; this.g = g; this.b = b; } }, DynamicDrawUsage: 1, AdditiveBlending: 2 };
  const ctx = vm.createContext({ XOFF: new Set(), Math, THREE, Float32Array, hash2: () => .5, XFX: { debN: [40, 120, 220], spkN: [60, 160, 300], grN: 6 } });
  vm.runInContext(line('const XDS = ') + '\n' + fn('function xInit2(') + '\n;globalThis.$ = s => eval(s);', ctx);
  ctx.$('xInit2')({ add() {} }, 1);
  const F = ctx.$('XFX');
  ok(!made.includes('InstancedMesh') && !made.includes('InstancedBufferAttribute'), 'the chunks are no instanced mesh, with no instance attribute (made: ' + [...new Set(made)].join(', ') + ')');
  ok(!made.includes('LineBasicMaterial'), 'the sparks use a material of their own, not three.js\'s line program');
  /* the cause, as ANGLE on OpenGL with an NVIDIA card reported it on bartolomeu (--use-angle=gl): "glDrawArraysInstanced: Vertex buffer is
     not big enough for the draw call", every frame. The old debris set count 0 before its first setColorAt, so its instance colours got a
     buffer of 0 floats. Every buffer the chunks are drawn from must hold what a draw of every chunk reads */
  {
    const m = F.D.m, nD = 120, short = [];
    if (m.instanceMatrix) { if (!(m.instanceMatrix.array.length >= nD * 16)) short.push('instanceMatrix'); if (m.instanceColor && !(m.instanceColor.array.length >= nD * 3)) short.push('instanceColor ' + m.instanceColor.array.length + ' floats for ' + nD + ' chunks'); }
    else for (const [k, a] of Object.entries(m.geometry.attributes)) if (!(a.array.length >= nD * F.D.nV * a.itemSize)) short.push(k);
    ok(short.length === 0, 'every buffer the chunks are drawn from holds all ' + nD + ' of them' + (short.length ? ' (short: ' + short.join(', ') + ')' : ''));
  }
  ok(F.D.m.visible === false && F.SP.m.visible === false, 'before any burst neither is drawn');
  ok(F.D.dP.length === 120 * F.D.nV * 3 && F.D.nV === 60, 'the debris buffer holds every chunk of Média, ' + F.D.nV + ' corners each');
}

console.log('-- the nuclear mushroom: its own pool of sprites is given what their shaders read --');
{
  /* the nuclear view (NKV) draws its cloud with XFX's sprites in a pool of its own (nkPool). Its uniforms lacked what cf-explosoes added to
     the shaders (the flipbook atlas, the clock uT, the widest puff pMax): three.js leaves a uniform it is not given at 0, so the smoke read no
     texture and every puff was drawn at clamp(size, 1.5, 0) px: the owner saw a nuke without its mushroom. The uniforms the shaders declare
     (their source is what reads them) must all be in each pool's material, pMax above 0 and the atlas a texture */
  const mats = [];
  const THREE = { BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(k, a) { this.attributes[k] = a; } }, BufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; } setUsage() { return this; } },
    Points: class { constructor(g, m) { this.geometry = g; this.material = m; } }, ShaderMaterial: class { constructor(o) { Object.assign(this, o); mats.push(this); } }, Group: class { add() {} },
    Color: class {}, Vector3: class {}, DataTexture: class { constructor() { this.isTexture = true; } }, LinearFilter: 1, LinearMipmapLinearFilter: 2, RGBAFormat: 3, DynamicDrawUsage: 4, AdditiveBlending: 5, NormalBlending: 6 };
  const sparks = { material: { uniforms: { scale: { value: 500 }, sunW: { value: {} }, sunK: { value: 1 } } } };
  const XFXsrc = html.slice(html.indexOf('const XFX = {'), html.indexOf('\n};\n', html.indexOf('const XFX = {')) + 3);
  const ctx = vm.createContext({ Math, console, THREE, sparks, fx: {}, S: null, scene: { add() {} }, GFX: { lv: 1 }, kill: () => {}, Uint8Array, Float32Array, location: { search: '' }, URLSearchParams,
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v), sstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); } });
  const obj = k => { const a = html.indexOf(k); let d = 0, i = html.indexOf('{', a); for (; ; i++) { if (html[i] === '{') d++; else if (html[i] === '}' && --d === 0) break; } return html.slice(a, i + 1) + ';'; };
  const nkv = obj('const NKV = {');
  vm.runInContext(XFXsrc + '\n' + html.slice(html.indexOf('const XOFF = '), html.indexOf('\n', html.indexOf('const XOFF = '))) + '\n' + fn('function xAtlas(N) {') + '\n' + (line('const XUT = ') || '') + '\n' +
    (html.indexOf('const xSpr = ') >= 0 ? html.slice(html.indexOf('const xSpr = '), html.indexOf('});\n', html.indexOf('const xSpr = ')) + 4) : '') + '\n' +
    line('const XATT = ') + '\n' + line('const XV = ').replace(/;$/, '') + html.slice(html.indexOf('\n', html.indexOf('const XV = ')), html.indexOf('/* the fire', html.indexOf('const XV = '))) +
    html.slice(html.indexOf('const XF = add =>'), html.indexOf('/* the flipbook', html.indexOf('const XF = add =>'))) + fn('function xPts(') + '\n' + nkv + '\n' + fn('function nkPool() {') +
    '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'nk.js' });
  ok(ctx.$('nkPool')() === true && mats.length === 2, 'the nuclear view makes its two pools (smoke and fire)');
  const decl = src => [...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map(m => m[1]).filter(k => !['modelViewMatrix', 'projectionMatrix', 'modelMatrix', 'viewMatrix', 'cameraPosition'].includes(k));
  for (const m of mats) {
    const need = [...new Set(decl(m.vertexShader).concat(decl(m.fragmentShader)))], miss = need.filter(k => !m.uniforms[k]);
    ok(miss.length === 0, (m.blending === 5 ? 'the fire' : 'the smoke') + '\'s material has every uniform its shaders declare' + (miss.length ? ' (missing: ' + miss.join(', ') + ')' : ' (' + need.length + ')'));
  }
  const u = mats[0].uniforms;
  ok(u.pMax && u.pMax.value > 64 && u.atlas && u.atlas.value && u.atlas.value.isTexture, 'its puffs may be drawn wide (pMax ' + (u.pMax && u.pMax.value) + ' px) and its smoke has the flipbook');
}

console.log('-- a weak card: the smoke and the puffs\' size --');
{
  /* a burst of class 1 high in the air (no mark, no mushroom, no shell, no fire left burning), xp counting the puffs of each kind */
  const XFXsrc = html.slice(html.indexOf('const XFX = {'), html.indexOf('\n};\n', html.indexOf('const XFX = {')) + 3);
  const burst = (lv, alive) => {
    const kinds = {}, scene = {}, S = { T: { WL: -100 } }, nop = () => {};
    const ctx = vm.createContext({ XOFF: new Set(), Math, console, scene, S, camera: { position: { x: 0, y: 200, z: 0 } }, sparks: {}, GFX: { lv }, hgt: () => 0, clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
      rand: (a, b) => (a + b) / 2, xDir: () => [0, 1, 0], xInit: nop, xMark: nop, xMush: nop, xBlast2: nop, xp: k => { kinds[k] = (kinds[k] || 0) + 1; }, GR: 9.81, TAU: 2 * Math.PI });
    vm.runInContext(XFXsrc + '\n' + line('const XSTY = {') + '\n' + line('const XSTB = ') + '\n' + line('const xSt = ') + '\n' + line('const XSHL = ') + '\n' + line('const xCls = ') + '\n' + fn('function xBlast(') +
      '\n;globalThis.$ = s => eval(s);', ctx);
    Object.assign(ctx.$('XFX'), { sc: scene, S, lv, p: [1], A: { n: 0 }, B: { n: alive }, L: [], H: [], E: [] });   // B: the smoke and dust (normal blending); A: the fire (additive)
    ctx.$('xBlast')(0, 200, 0, 20);
    return { smoke: kinds[3] || 0, fire: kinds[1] || 0, X: ctx.$('XFX') };
  };
  const calm = burst(1, 0), busy = burst(1, 5000), top = burst(2, 5000), topCalm = burst(2, 0), low = burst(0, 0);
  ok(calm.smoke > 1 && busy.smoke < calm.smoke && busy.smoke >= 1, 'on Média a burst in a sky already full of smoke throws less of it (' + busy.smoke + ' against ' + calm.smoke + '), never none');
  ok(top.smoke === topCalm.smoke, 'on Alta the smoke is never held back (' + top.smoke + ')');
  /* the plain counts of class 1 (XFX.smoke, XFX.fire, before any look) times Baixa's share q: what the weak card drew before Cinema */
  const X = low.X, base = k => Math.round(X[k][1] * X.q[0]);
  ok(low.smoke <= base('smoke') && low.fire <= base('fire'), 'on Baixa Cinema adds no smoke or fire over the plain counts (' + low.smoke + ' of ' + base('smoke') + ', ' + low.fire + ' of ' + base('fire') + ')');
  const pm = X.pMax;
  ok(pm[0] < pm[1] && pm[1] < pm[2] && pm[0] <= 256, 'a puff is drawn narrower on the lower qualities, at most 256 px on Baixa (' + pm.join(', ') + ')');
  ok(X.atlas[0] <= 128, 'Baixa makes the smallest flipbook (' + X.atlas[0] + ' px)');
  /* a full sky: xPut stops drawing smoke past the frame's net on Baixa, whatever the pool holds */
  {
    const c2 = vm.createContext({ Math });
    vm.runInContext(fn('function xPut(') + '\n;globalThis.$ = s => eval(s);', c2);
    const n = 3000, T = { pos: new Float32Array(n * 3), pc: new Float32Array(n * 4), sz: new Float32Array(n), sd: new Float32Array(n), ag: new Float32Array(n), gh: new Float32Array(n), n: 0, max: n, cap: Math.min(n, X.bCap[0]) };
    for (let i = 0; i < n; i++) c2.$('xPut')(T, 0, 0, 0, 1, 1, 1, 1, 1, 0);
    ok(T.n === X.bCap[0] && T.n < n, 'on Baixa at most ' + X.bCap[0] + ' smoke puffs are drawn in a frame (' + T.n + ' of ' + n + ' asked)');
  }
}
/* xFrame as the page runs it, with its pools as plain arrays: the real particles, the real mushrooms, the real xPut; what the card is sent is ge.setDrawRange */
const frame = (lv, o = {}) => {
  const XFXsrc = html.slice(html.indexOf('const XFX = {'), html.indexOf('\n};\n', html.indexOf('const XFX = {')) + 3), scene = { fog: null }, S = { t: 0, sky: { L: 1 } }, nop = () => {};
  const pool = n => ({ pos: new Float32Array(n * 3), pc: new Float32Array(n * 4), sz: new Float32Array(n), sd: new Float32Array(n), ag: new Float32Array(n), gh: new Float32Array(n), n: 0, max: n,
    m: { geometry: { setDrawRange: () => {}, attributes: new Proxy({}, { get: () => ({ itemSize: 1, updateRange: {} }) }) } } });
  const ctx = vm.createContext({ XOFF: new Set(), Math, console, scene, S, camera: { position: { x: 0, y: 0, z: 0 } }, sparks: {}, GFX: { lv }, xInit: nop, xBurn: nop, xFrame2: nop,
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v), sstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); },
    hash2: (i, j, s) => { const n = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); }, TAU: 2 * Math.PI });
  vm.runInContext(XFXsrc + '\n' + line('const XSHL = ') + '\n' + line('const XST = ') + '\n' + line('const XATT = ') + '\n' + line('const XUT = ') + '\n' + line('const xMix = ') + '\n' +
    fn('function xPut(') + fn('function xFrame() {') + '\n;globalThis.$ = s => eval(s);', ctx);
  const X = ctx.$('XFX'), XST = ctx.$('XST'), N = o.N || 4000;
  const A = pool(N + 64), B = pool(N + 400); B.cap = Math.min(B.max, X.bCap[lv]);
  const P = new Float32Array(N * XST), M = [0, 1, 2, 3].map(() => ({ on: false }));
  Object.assign(X, { on: 1, sc: scene, S, lv, p: P, N, A, B, M, K: [], L: [], H: [], t: 0, u: { fN: {}, fF: {}, fC: {}, amb: {} } });
  /* a particle of kind k, alive, at rest in the air: x y z, its life t of L, sizes, kind, no gravity, no drag, no wind, its floor far under, seed sd */
  const add = (i, k, sd = .3) => { const j = i * XST; P.fill(0, j, j + XST); P[j + 1] = 50; P[j + 6] = .1; P[j + 7] = 20; P[j + 8] = 2; P[j + 9] = 4; P[j + 10] = k; P[j + 14] = -1e4; P[j + 15] = sd; P[j + 16] = -1e4; };
  return { $: ctx.$, X, S, A, B, P, M, add, step: () => { S.t += 1 / 60; ctx.$('xFrame')(); } };
};

console.log('-- a full sky on Baixa: the smoke net is the particles\', the big bomb\'s mushroom is always drawn --');
{
  /* the oracle: the pool B is sized N + 100 a mushroom so that its puffs always have room (xInit); a carpet of bombs fills the frame's net (bCap) with
     particles first. Wrong: the mushroom's puffs dropped once the particles reach the net (it flickered and went) */
  const R = frame(0), cap = R.X.bCap[0];
  for (let i = 0; i < cap + 200; i++) R.add(i, 3);
  R.step();
  ok(R.B.n === cap, 'the particles alone stop at the net (' + R.B.n + ' of ' + (cap + 200) + ')');
  Object.assign(R.M[0], { on: true, x: 0, y: 0, z: 0, r: 60, H: 130, H0: 130, Rc: 42, Rc0: 42, t: 2, L: 70, sd: 7 });
  R.step();
  ok(R.B.n > cap + 40, 'a live mushroom still puts its puffs over it (' + (R.B.n - cap) + ' drawn past the ' + cap + ')');
  ok(R.B.n <= R.B.max, 'never past what the pool holds (' + R.B.n + ' of ' + R.B.max + ')');
  R.M[0].on = false; R.step();
  ok(R.B.n === cap, 'the next frame the particles have the same net again (' + R.B.n + ')');
}

console.log('-- the fire\'s particles are drawn as flames, the flash and the embers round --');
{
  /* the oracle: the fire shader draws a sprite as a flame when its seed passes 1.5 (float fl = step(1.5, vs)); a particle's own seed is 0..1.
     Wrong: a fire particle sent with its plain seed (a round blob), or a flash or an ember sent as a flame */
  const R = frame(1, { N: 3 });
  R.add(0, 0, .4); R.add(1, 1, .4); R.add(2, 2, .4);
  R.step();
  const sd = [...R.A.sd.slice(0, R.A.n)];
  ok(R.A.n === 3, 'the flash, the fire and the ember all go to the fire\'s pool (' + R.A.n + ')');
  ok(sd.filter(v => v >= 1.5).length === 1 && sd[1] >= 1.5, 'the fire (kind 1) is drawn as a flame (seed ' + sd[1].toFixed(2) + ')');
  ok(sd[0] < 1.5 && sd[2] < 1.5, 'the flash (kind 0) and the ember (kind 2) stay round (' + sd[0].toFixed(2) + ', ' + sd[2].toFixed(2) + ')');
}

console.log('-- ?xfx=sem-xfx: the old puffs and the old jolt --');
{
  /* the oracle: with the new bursts off nothing drains the tremor's queue (xFrame returns at once): the page must shake as before it, by S.shake.
     Wrong: the jolt taken back by blastFx and S.shake hushed in the view, a burst that shakes nothing */
  const xsh = off => { const c = vm.createContext({ XOFF: new Set(off), Math, S: null });
    vm.runInContext(html.slice(html.indexOf('var XSH = {'), html.indexOf('\n', html.indexOf('  q: [], tr: 0', html.indexOf('var XSH = {'))) + 1) + '\n' + line("if (typeof XOFF !== 'undefined' && (XOFF.has('sem-tremor')") + '\n;globalThis.$ = s => eval(s);', c);
    return c.$('XSH').on; };
  ok(xsh([]) === 1 && xsh(['sem-xfx']) === 0 && xsh(['sem-tremor']) === 0, 'sem-xfx turns the new tremor off with the new bursts (on ' + xsh([]) + ', sem-xfx ' + xsh(['sem-xfx']) + ')');
}
done();
