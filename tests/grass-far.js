'use strict';
/* the grass far from the eye (cf-grama): it grew only within 60 m of the eye (90 m on Alta), ended there in a hard line, the ground past
   it of another colour, and was gone whenever the eye was more than 27 m over the ground (a helicopter, a tank's high camera). Now two bands:
   near, the full clumps (a cheaper clump from Q.lod m on) handing over to far, tufts on a coarser grid out to Q.far m; every clump sized
   by its own distance (VGRASS), so no chunk pops; the distance made longer by the eye's height, so the grass draws back as the eye climbs;
   and the ground past it painted as the field's canopy (gpCanopy), on every quality. The functions live in the view part of the page, so
   they are cut out of it and run with stubs: no DOM, no three.js, no browser */
const fs = require('fs'), vm = require('vm'), { PAGE, ok, done } = require('./harness');
const html = fs.readFileSync(PAGE, 'utf8');
const cut = name => { const i = html.indexOf('function ' + name + '('); return i < 0 ? '' : html.slice(i, html.indexOf('\n}\n', i) + 3); };
const grab = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); return i < 0 || j < 0 ? '' : html.slice(i, j); };

/* a few stubs of three.js: enough for the clumps' geometry and the bands' uniforms */
class V2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
class V4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } copy(v) { Object.assign(this, v); return this; } set(x, y, z, w) { Object.assign(this, { x, y, z, w }); return this; } }
class Attr { constructor(a, n) { this.array = a; this.itemSize = n; this.count = a.length / n; } }
class Geo { constructor() { this.attributes = {}; this.index = null; } setAttribute(k, a) { this.attributes[k] = a; } getAttribute(k) { return this.attributes[k]; } setIndex(i) { this.index = i; } dispose() {} }
const THREE = { Vector2: V2, Vector4: V4, BufferGeometry: Geo, InstancedBufferGeometry: Geo, Float32BufferAttribute: Attr, InstancedBufferAttribute: Attr };

const veg = grab('const VEG = {', 'const VS = {');
ok(veg.length > 0, 'the page has VEG');
const ctx = vm.createContext({ THREE, Math, clamp: (v, a, b) => Math.max(a, Math.min(b, v)) });
vm.runInContext(veg + cut('vegClump') + cut('vegLayer') + grab('const vegLayers', '\n') + cut('vegClumpOf') + cut('vegGrass') + cut('holeGrass') +
  grab('const VGRASS', 'function vegGrassMat') + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'grass-far.js' });
const $ = ctx.$, VEG = $('VEG');

console.log('-- the levels: how far each band reaches --');
{
  const Q = VEG.Q;
  ok(Q.mid.grass >= 60 && Q.mid.far >= 200 && Q.high.far >= 400, 'Média: blades to ' + Q.mid.grass + ' m and tufts to ' + Q.mid.far + ' m; Alta to ' + Q.high.grass + ' and ' + Q.high.far + ' m (was 60 and 90 m in all)');
  ok(Q.mid.lod > 0 && Q.mid.lod < Q.mid.grass && Q.high.lod < Q.high.grass, 'the cheaper near clump from Q.lod m on, inside the near band');
  ok(!Q.low.grass && !Q.low.far, 'Baixa (the weak video cards) draws no blades: the painted ground carries the field there');
}

console.log('-- the clumps: fewer triangles where a bend is a pixel --');
{
  const tris = g => g.index.length / 3, blades = n => n;
  const g0 = $('vegClump')(6), g1 = $('vegClump')(6, 1), g2 = $('vegClump')(VEG.fblades, 2);
  ok(tris(g0) === blades(6) * 5 && tris(g1) === blades(6) * 3 && tris(g2) === VEG.fblades, 'a near clump 5 triangles a blade (' + tris(g0) + '), the cheaper one 3 (' + tris(g1) + '), a far tuft 1 (' + tris(g2) + ')');
  /* the far tuft: fewer blades (a helicopter at 40 m paid 3.6 ms a frame for 6), as much ground covered: the width of 6 shared among them */
  const wsum = g => { const p = g.attributes.position.array, n = g.index.length / 3; let w = 0; for (let b = 0; b < n; b++) w += Math.hypot(p[b * 9] - p[b * 9 + 3], p[b * 9 + 2] - p[b * 9 + 5]); return w; };
  const w4 = wsum(g2), w6 = wsum($('vegClump')(6, 2));
  ok(VEG.fblades <= 4 && Math.abs(w4 / w6 - 1) < .25, 'a far tuft of ' + VEG.fblades + ' blades as wide in all as one of 6 (' + w4.toFixed(2) + ' m against ' + w6.toFixed(2) + ' m)');
  const P0 = g0.attributes.position.array, P1 = g1.attributes.position.array, H1 = g1.attributes.gh.array;
  ok(P0[0] === P1[0] && P0[2] === P1[2], 'the cheaper clump has its blades in the same places');
  ok(Math.max(...g1.index) < g1.attributes.position.count && Math.max(...g2.index) < g2.attributes.position.count && Math.max(...H1) === 1, 'every index is a vertex of its clump, the tips at gh 1');
  const w = g => { const p = g.attributes.position.array; return Math.hypot(p[0] - p[3], p[2] - p[5]); };
  ok(w(g2) > w(g0) * 2, 'a far tuft\'s blades are wider (' + w(g2).toFixed(2) + ' m at the root, near ' + w(g0).toFixed(2) + ')');
}

/* the shader's share of a band's clumps kept at a distance, as VGRASS has it (checked against its text below) */
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const kept = (L, d, h) => { const gq = L.gq.value, b = L.band, ge = Math.hypot(d, h * gq.w), sh = 1 - (1 - gq.z) * ss(gq.x, gq.y, ge), gi = b.x < 0 ? 1 : ss(b.x, b.y, ge), go = 1 - ss(b.z, b.w, ge); return { sh, k: Math.min(sh, gi, go), wc: Math.min(1 / Math.sqrt(Math.max(sh, .05)), L.gx.value.x) * (1 + L.gx.value.y * ge) }; };
const VG = $('VGRASS');
ok(/ge = sqrt\(gd \* gd \+ gy \* gy\)/.test(VG) && /gy = \(uEye\.y - gp\.y\) \* uGQ\.w/.test(VG), 'VGRASS: the distance on the ground made longer by the eye\'s height');
ok(/gsh = 1\.0 - \(1\.0 - uGQ\.z\) \* smoothstep\(uGQ\.x, uGQ\.y, ge\)/.test(VG) && /min\(gsh, min\(gin, gout\)\) \* 1\.08 - fract\(gp\.w\)/.test(VG), 'VGRASS: each clump kept by its own rank against the share at its own distance');
ok(/inversesqrt\(max\(gsh, 0\.05\)\), uGX\.x\) \* \(1\.0 \+ uGX\.y \* ge\)/.test(VG), 'VGRASS: the kept clumps wider as the share thins');
ok(/step\(0\.001, gk\)/.test(VG), 'VGRASS: a clump that is gone is a point (no flat blades left on the ground)');

console.log('-- the bands: one field from the eye out, no ring --');
for (const lv of ['mid', 'high']) {
  const Q = VEG.Q[lv], V = { Q, St: { dens: 1, tall: 1 } };
  /* the bands as vegGrassInit makes them (its numbers, without the ground's arrays) */
  const R = Q.grass, x0 = VEG.xf[0] * R, x1 = VEG.xf[1] * R, mk = $('vegLayer');
  const N = mk({ R, CS: VEG.chunk, sp: VEG.grid, thin: VEG.thin, band: new V4(-2, -1, x0, x1) }), F = mk({ R: Q.far, CS: VEG.fchunk, sp: Q.fgrid, thin: VEG.fthin, grow: VEG.grow, band: new V4(x0, x1, Q.far * VEG.fout, Q.far), far: true });
  ok(new RegExp('band: new THREE\\.Vector4\\(-2, -1, Q\\.far \\? x0 : R \\* \\.55, Q\\.far \\? x1 : R\\)').test(cut('vegGrassInit')) && /band: new THREE\.Vector4\(x0, x1, Q\.far \* VEG\.fout, Q\.far\)/.test(cut('vegGrassInit')), lv + ': the bands here are vegGrassInit\'s');
  /* how much of the ground the blades cover at a distance (blades a m² × their width × their height), near plus far */
  const n0 = $('vegClump')(6), f0 = $('vegClump')(VEG.fblades, 2), bw = g => { const p = g.attributes.position.array; return Math.hypot(p[0] - p[3], p[2] - p[5]); };
  const cov = d => { const a = kept(N, d, 0), b = kept(F, d, 0); return a.k * 6 * bw(n0) * a.wc / (VEG.grid * VEG.grid) + b.k * VEG.fblades * bw(f0) * b.wc / (Q.fgrid * Q.fgrid); };
  let worst = 1; const c0 = cov(x0 - 1);
  for (let d = x0 - 6; d <= x1 + 6; d += 1) worst = Math.min(worst, cov(d) / c0);
  ok(worst > .65, lv + ': across the hand-over (' + x0 + ' to ' + x1 + ' m) the field keeps ' + Math.round(worst * 100) + '% of its cover at least (a ring of bare ground would show under 65%)');
  let drop = 0, last = cov(x1 + 1);
  for (let d = x1 + 1; d < Q.far * .8; d += 2) { const c = cov(d); drop = Math.max(drop, (last - c) / last); last = c; }
  ok(drop < .06, lv + ': past it the tufts thin out smoothly to ' + Q.far + ' m (at most ' + (drop * 100).toFixed(1) + '% less every 2 m)');
  /* the far band's own edge: from a helicopter a short fade (from .85 of its reach) showed as a line, the tufts darker than the ground past them */
  const edge = fo => { const E = mk({ R: Q.far, CS: VEG.fchunk, sp: Q.fgrid, thin: VEG.fthin, grow: VEG.grow, band: new V4(x0, x1, Q.far * fo, Q.far), far: true }), cE = d => kept(E, d, 0).k * kept(E, d, 0).wc;
    let st = 0; const c1 = cE(x1 + 1); for (let d = x1 + 1, l = c1; d <= Q.far + 2; d += 2) { const c = cE(d); st = Math.max(st, (l - c) / c1); l = c; } return st; };
  const sNow = edge(VEG.fout), sOld = edge(.85);
  ok(VEG.fout <= .6 && sNow < sOld * .6, lv + ': the far band fades out from ' + VEG.fout + ' of its reach: its cover falls at most ' + (sNow * 100).toFixed(1) + '% of the hand-over\'s every 2 m (from .85 it fell ' + (sOld * 100).toFixed(1) + '%, an edge seen from the air)');
  ok(kept(F, Q.far + 1, 0).k === 0 && kept(N, R + 1, 0).k === 0, lv + ': nothing drawn past each band\'s reach');
  ok(kept(F, x0 - 1, 0).k === 0, lv + ': no far tuft inside the near band, where its blades are whole');
  /* from the air: the near band gone at a helicopter's height, the far band still there, all gone high up */
  const hn = Math.ceil(R / VEG.hk) + 1;
  ok(kept(N, 0, hn).k === 0 && kept(F, 60, hn).k > .5 && kept(F, 60, 40).k > .5, lv + ': ' + hn + ' m over the ground the near blades are gone and the field below still has its tufts (' + kept(F, 60, hn).k.toFixed(2) + ' kept 60 m out, ' + kept(F, 60, 40).k.toFixed(2) + ' at 40 m); before, nothing over ' + Math.round(R * .45) + ' m');
  ok(kept(F, 0, Q.far / VEG.hk + 1).k === 0, lv + ': higher than ' + Math.round(Q.far / VEG.hk) + ' m the tufts are gone too (the painted ground carries the field)');

  /* vegGrass: which chunks are made and drawn, with a stub vegChunk */
  const made = [], G = Object.assign(N, { far: F, lo: { index: [0], getAttribute: () => null }, base: { index: [1], getAttribute: () => null }, lod: Q.lod });
  F.base = G.base;
  const mkCh = (i, j, L) => { made.push([i, j, L === F ? 1 : 0]); const ranks = Array.from({ length: 100 }, (_, k) => k / 100); return { x: (i + .5) * L.CS, z: (j + .5) * L.CS, m: 100, ranks, lo: false, me: { visible: true }, geo: { instanceCount: 100, attributes: {}, setAttribute() {} } }; };
  const cam = { x: 5000, y: 0, z: 5000 };
  Object.assign(ctx, { camera: { position: cam }, hgt: () => 0, vegChunk: (V, i, j, L) => mkCh(i, j, L || G) });
  V.g = G;
  const at = h => { cam.y = h; made.length = 0; $('vegGrass')(V, true); $('vegGrass')(V); };
  at(1.7);
  const nearN = made.filter(m => !m[2]).length, farN = made.filter(m => m[2]).length;
  const dist = (L, c) => Math.hypot(c.x - cam.x, c.z - cam.z);
  ok(nearN > 0 && farN > 0, lv + ' on foot: ' + nearN + ' near chunks and ' + farN + ' far chunks made at once');
  ok([...F.chunks.values()].every(c => dist(F, c) - F.CS * .71 < Q.far) && [...F.chunks.values()].some(c => dist(F, c) > Q.far * .7), lv + ': far chunks out to the band\'s reach');
  ok([...F.chunks.values()].every(c => dist(F, c) + F.CS * .71 >= x0), lv + ': no far chunk wholly inside the near band');
  const vis = L => [...L.chunks.values()].filter(c => c.me.visible);
  ok(vis(N).length > 0 && vis(F).length > 0, lv + ': both bands drawn on foot');
  ok(vis(N).every(c => c.geo.instanceCount <= c.m) && vis(F).some(c => c.geo.instanceCount < c.m), lv + ': a far chunk draws only the ranks it can keep');
  ok([...N.chunks.values()].some(c => c.lo) && [...N.chunks.values()].some(c => !c.lo), lv + ': near chunks past Q.lod draw the cheaper clump, the closer ones the full one');
  at(hn);
  ok(vis(N).length === 0 && vis(F).length > 0, lv + ' at ' + hn + ' m: the near band hidden, the far band drawn (' + vis(F).length + ' chunks)');
  at(Q.far / VEG.hk + 5);
  ok(vis(N).length === 0 && vis(F).length === 0 && made.length === 0, lv + ' high up: nothing drawn and nothing made');
  ok(N.chunks.size > 0 && F.chunks.size > 0, lv + ': the chunks are kept while hidden, so none is missing as the eye comes down');
  at(1.7);
  ok(made.length === 0 && vis(N).length > 0, lv + ': back on the ground, the same chunks drawn again, none made again');
  cam.x += 2000; at(1.7);
  ok([...F.chunks.values()].every(c => dist(F, c) <= F.R + F.CS), lv + ': chunks left behind are let go (' + F.free.length + ' far ones kept for reuse)');

  /* a trench dug: holeGrass makes again the chunks of both bands it touches */
  const gHole = {}, S = { forts: [] };
  Object.assign(ctx, { S, gHole, FORT: { trench: { depth: 1.6 } }, VS: { built: V } });
  $('holeGrass')();
  const fc = [...F.chunks.values()][0], nc = [...N.chunks.values()][0];
  S.forts.push({ id: 1, k: 1, x: fc.x, z: fc.z, a: 0, prog: 1, o: { hw: 7, hd: 1.3 } }, { id: 2, k: 1, x: nc.x, z: nc.z, a: 0, prog: 1, o: { hw: 7, hd: 1.3 } });
  made.length = 0; $('holeGrass')();
  ok(made.some(m => m[2]) && made.some(m => !m[2]), lv + ': a trench dug makes again the near and the far chunks it touches');
}

console.log('-- the ground: the field\'s canopy, to the horizon and on every quality --');
{
  const g = grab('const GRP = {', '/* the painted blade (GRP)'), th = cut('envTerrainHook');
  ok(/vec3 gpCanopy\(vec3 c, float v, float t\)/.test(g), 'GRP declares gpCanopy');
  ok(/diffuseColor\.rgb = gpCanopy\( diffuseColor\.rgb, gpVeg\( diffuseColor\.rgb \), uTone \);/.test(th), 'Baixa\'s ground painted as the canopy');
  ok(/eB = gpCanopy\( eB, eGv, 1\.0 \);/.test(th), 'Média\'s and Alta\'s ground painted as the canopy');
  const ctx2 = vm.createContext({ ENVU: { sun: {} }, VU: {} });
  vm.runInContext(g + '\n;globalThis.$ = s => eval(s);', ctx2);
  const C = ctx2.$('GRP').canopy;
  ok(C.k > 0 && C.k <= 1 && C.tip.length === 3 && C.ramp.every(v => v > .5 && v <= 1), 'the canopy a share of the ground (' + C.k + '), toward the blades\' tip and ramp');
  /* as dark as the far tufts over the ground: on a helicopter capture the ground under them was 16 % darker in red and blue, 9 % in green */
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), c = [.5, .52, .33], out = mix(c, mix(c, C.tip, C.mix).map((v, i) => v * C.ramp[i]), C.k), q = out.map((v, i) => v / c[i]);
  ok(q[0] < .9 && q[2] < .9 && q[1] < .95 && q[1] > q[0] && q.every(v => v > .75), 'a field\'s ground painted as dark as its tufts (' + q.map(v => v.toFixed(2)).join(', ') + ' of it)');
  ok(C.tip.concat(C.ramp, [C.mix, C.k]).every(v => String(v).includes('.')), 'its numbers are floats in GLSL (an int in mix() does not compile on WebGL 1)');
}

console.log('-- no test looks left in the game --');
ok(!/VEG\.looks|get\('grama'\)/.test(html), 'the ?grama= looks used to choose the bands are gone (option A, the levels as they are, was chosen)');
done();
