'use strict';
/* the bursts' look and the ground's tremor (cf-explosoes 2). The shake of a burst was set at once (r/60, falling off to 3.5 km whatever the size)
   and drawn as a random jump of the eye's place, never on foot from the eye; the smoke was round blobs with a hard line on the ground. Now:
   the shake comes with the shock (d / SND.c s after the burst, with its boom), strong by the size and weak by the distance, drawn as a smooth
   tremor in every view and scaled by the player's comfort (OPT.shake; nothing at 0); the smoke is a flipbook of puffs (xAtlas) that fades into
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
  const ctx = vm.createContext({ Math, console, S: { t: 0, shake: 0, ear: { x: 0, y: 2, z: 0 } }, SND: { c: 343 }, camera: cam, reduced: !!o.reduced, OPT: { shake: o.shake === undefined ? 1 : o.shake },
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v), XFX: { sty: o.sty || 'real' }, VU: { uWind: { value: 1 } } });
  const src = line('const XSTY = {') ? html.slice(html.indexOf('const XSTY = {'), html.indexOf('const XST = ')) : '';
  vm.runInContext('const xMix = (a, b, k) => a + (b - a) * k;\n' + src + fn('function xShakeAdd(') + fn('function xShakeFrame(') + fn('function xShakeCam(') +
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
  ok(b.a <= 1.4 + 1e-9, 'never past XSH.max');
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

console.log('-- the eye: a smooth tremor, scaled by the comfort --');
{
  const cam = (o, seat) => { const F = felt(60, 50, o); F.T.S.t += .05; F.T.$('xShakeCam')({}, seat); const p = F.T.cam.position, r = F.T.rot; return { mv: Math.hypot(p.x, p.y, p.z), rot: Math.abs(r.x) + Math.abs(r.y) + Math.abs(r.z) }; };
  const full = cam({}), none = cam({ shake: 0 }), calm = cam({ reduced: true }), seat = cam({}, true), leve = cam({ sty: 'leve' });
  ok(full.mv > 0 && full.rot > 0, 'it moves and turns the eye (' + full.mv.toFixed(3) + ' m, ' + full.rot.toFixed(4) + ' rad)');
  ok(none.mv === 0 && none.rot === 0, 'with "Tremor da tela" at 0 nothing moves');
  ok(calm.rot < full.rot * .5, 'with "reduzir movimento" much less (' + calm.rot.toFixed(4) + ')');
  ok(seat.mv < full.mv && seat.rot > 0, 'in a seat the head is held (moves less) but the view still shakes');
  ok(leve.rot < full.rot, 'the light look shakes less');
  const T = tremor(); T.S.t = 1; T.S.shake = .8; T.$('xShakeCam')({}, null); ok(T.rot.x !== 0, 'what the rest leave in S.shake (a crash, a hit) shakes the same way');
  /* smooth: two frames 1/60 s apart turn the eye by close amounts, where the old random jump did not */
  const s = tremor(); s.$('XSH').tr = 1; const at = t => { s.rot.x = 0; s.S.t = t; s.$('xShakeCam')({}, null); return s.rot.x; };
  let jump = 0, amp = 0; for (let i = 0; i < 120; i++) { const a = at(i / 60), b = at((i + 1) / 60); jump = Math.max(jump, Math.abs(b - a)); amp = Math.max(amp, Math.abs(a)); }
  ok(jump < amp * .9, 'smooth from frame to frame (largest step ' + jump.toFixed(4) + ' against ' + amp.toFixed(4) + ' at most)');
}

console.log('-- the wiring: one shake, delayed; every view; the comfort option kept --');
{
  const bf = html.slice(html.indexOf('blastFx = (g => (x, y, z, r) =>'), html.indexOf('\n', html.indexOf('blastFx = (g => (x, y, z, r) =>')));
  ok(/S\.shake = s0; xShakeAdd\(x, y, z, r\);/.test(bf), 'the burst\'s immediate S.shake is taken back and queued for its arrival');
  ok(/own = fx\.blast === XFX\.fb/.test(bf) && /fx\.blast = XFX\.fb = /.test(html), 'only for a burst the view draws: the nuke hushes fx.blast for its rings and shakes by its own front');
  const uc = fn('function updateCamera(dt) {');
  ok(/xShakeCam\(p, seat\);\n  camera\.updateProjectionMatrix\(\)/.test(uc), 'every view shakes, after the eye is placed (on foot from the eye as well)');
  ok((uc.match(/XSH\.on \? 0 : S\.shake/g) || []).length === 3, 'the old random jumps by S.shake are off (third person, a seat, a cockpit)');
  ok(/shake: OPT\.shake/.test(fn('function optSave()')) && /id="optShake"/.test(html) && /Tremor da tela/.test(html), 'Opções has "Tremor da tela", kept in the browser');
}

console.log('-- the smoke\'s flipbook --');
{
  const ctx = vm.createContext({ Math, XFX: {}, clamp: (v, a, b) => (v < a ? a : v > b ? b : v), sstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); } });
  vm.runInContext(fn('function xAtlas(N) {') + '\n;globalThis.$ = s => eval(s);', ctx);
  const N = 128, C = N / 4, D = ctx.$('xAtlas')(N), A = (x, y) => D[(y * N + x) * 4 + 3];
  ok(D.length === N * N * 4, 'a square of 4 x 4 puffs, ' + N + ' px');
  const mass = (r, s) => { let m = 0; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) m += A(s * C + x, r * C + y); return m / (C * C * 255); };
  const st = [0, 1, 2, 3].map(s => [0, 1, 2, 3].reduce((a, r) => a + mass(r, s), 0) / 4);
  ok(st[0] > .15 && st[0] > st[3], 'each puff thins as it ages (' + st.map(v => v.toFixed(2)).join(' → ') + ')');
  let edge = 0; for (let r = 0; r < 4; r++) for (let s = 0; s < 4; s++) for (let i = 0; i < C; i++) edge = Math.max(edge, A(s * C + i, r * C), A(s * C, r * C + i), A(s * C + i, r * C + C - 1), A(s * C + C - 1, r * C + i));
  ok(edge < 8, 'nothing at the edge of a cell, so no puff bleeds into the next (' + edge + ')');
  const rows = [0, 1, 2, 3].map(r => A(r === 0 ? 10 : 10, r * C + 10));
  ok(new Set([0, 1, 2, 3].map(r => Math.round(mass(r, 0) * 100))).size > 1, 'four shapes, not one');
  void rows;
  const xf = html.slice(html.indexOf('const XF = add =>'), html.indexOf('function xAtlas('));
  ok(/float soft = clamp\(\(vWy/.test(xf) && /\* soft/.test(xf), 'every sprite fades into the ground (the soft edge) and as the eye enters it');
  ok(/vec4 xbook\(vec2 uv, float age\)/.test(xf) && /mix\(texture2D\(atlas/.test(xf), 'the age crossfades the flipbook\'s stages');
  const xv = html.match(/const XV = [^\n]*\n[^\n]*/)[0];
  ok(/attribute float ag; attribute float gh;/.test(xv) && /uniform float uT;/.test(xv), 'each particle gives its age and its ground; the clock turns the puffs');
  ok(/'ag', 'gh'\]/.test(line('const XATT = ')), 'and the points carry them');
}

console.log('-- what flies --');
{
  const b2 = fn('function xBlast2(');
  ok(/xSpk\(/.test(b2) && /xDeb\(/.test(b2) && /F\.R\[0\]/.test(b2), 'a burst throws sparks and chunks and sends a dust ring over the ground');
  ok(/xBlast2\(x, y, z, r, c, d, gnd, wet, gy, q\);\n  return true;/.test(fn('function xBlast(')), 'every burst the view draws');
  const f2 = fn('function xFrame2(');
  ok(/P\[j \+ 4\] \*= -\.32/.test(f2) && /P\[j \+ 13\] < 1/.test(f2), 'a chunk bounces once and settles');
  ok(/puff = \(g => \(x, y, z, k, s, vx, vy, vz, e\) => \{ g\(x, y, z, k, s, vx, vy, vz, e\);/.test(html), 'a round\'s hit keeps its puff and throws earth or sparks besides (xHit)');
  ok(/sty: 'cine'/.test(html) && /cine: \{/.test(html), 'the look the captain chose, Cinema, is the default');
  const sh = line('const XSHL = ');
  ok(/a: \.22/.test(sh) && /pow\(1\.0 - c, 6\.0\)/.test(html) && !/pow\(1\.0 - abs\(dot\(normalize\(vN\), normalize\(vV\)\)\), 2\.5\)/.test(html), 'the shock shell is a faint thin rim, not the glass dome it stood as');
  ok(/XFX\.debN\[lv\]|F\.debN\[lv\]/.test(fn('function xInit2(')) && /debN: \[40, 120, 220\]/.test(html), 'the pools are sized by the quality, Baixa the least');
}
done();
