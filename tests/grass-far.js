'use strict';
/* the grass far from the eye (cf-grama): it grew only within 60 m of the eye (90 m on Alta), ended there in a hard line, the ground past
   it of another colour, and was gone whenever the eye was more than 27 m over the ground (a helicopter, a tank's high camera). Now two bands:
   near, the full clumps (a cheaper clump from Q.lod m on) handing over to far, tufts on a coarser grid out to Q.far m; every clump sized
   by its own distance (VGRASS), so no chunk pops; the distance made longer by the eye's height, so the grass draws back as the eye climbs;
   and the ground past it painted as the field's canopy (gpCanopy), on every quality. The functions live in the view part of the page, so
   they are cut out of it and run with stubs: no DOM, no three.js, no browser. The shaders' GLSL (VGRASS, GRP_GLSL()) is the page's emitted
   output for the video card: it is run here by a small GLSL evaluator, so what is checked is what the card would draw */
const fs = require('fs'), vm = require('vm'), { PAGE, ok, done } = require('./harness');
const html = fs.readFileSync(PAGE, 'utf8');
const cut = name => { const i = html.indexOf('function ' + name + '('); return i < 0 ? '' : html.slice(i, html.indexOf('\n}\n', i) + 3); };
const grab = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); return i < 0 || j < 0 ? '' : html.slice(i, j); };

/* a GLSL evaluator, enough for the grass's shaders: float, vec2-4 and mat2 values; declarations, assignments (to swizzles too), functions
   and return; the builtins they call. A name it does not know, or a token out of place, throws: the text must parse as GLSL does.
   ints: every integer literal met outside a constructor's arguments (WebGL 1 does not turn an int into a float: mix(c, d, 1) does not
   compile, vec3(0.8, 1, 0.9) does) */
function glsl(src) {
  const T = src.match(/\d+[eE][-+]?\d+|\d*\.\d+(?:[eE][-+]?\d+)?|\d+\.\d*(?:[eE][-+]?\d+)?|\d+|[A-Za-z_]\w*|[*+\-/]=|[=!<>]=|&&|\|\||\S/g) || [];
  const TYPES = new Set(['float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'mat2']), SW = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 }, ints = [], funcs = {}, calls = [], CTOR = new Set(['float', 'int', 'vec2', 'vec3', 'vec4', 'mat2']);
  let i = 0;
  const peek = (k = 0) => T[i + k], eat = t => { if (i >= T.length || (t !== undefined && T[i] !== t)) throw new Error('GLSL: wanted ' + t + ' at "' + T.slice(i, i + 8).join(' ') + '"'); return T[i++]; };
  const cw = f => (...a) => { const n = Math.max(0, ...a.map(v => (Array.isArray(v) ? v.length : 0))); return n ? Array.from({ length: n }, (_, k) => f(...a.map(v => (Array.isArray(v) ? v[k] : v)))) : f(...a); };
  const op = { '+': cw((a, b) => a + b), '-': cw((a, b) => a - b), '/': cw((a, b) => a / b), '*': (a, b) => (a && a.m ? [a.m[0] * b[0] + a.m[2] * b[1], a.m[1] * b[0] + a.m[3] * b[1]] : cw((x, y) => x * y)(a, b)) };
  const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0), len = a => Math.sqrt(dot(a, a)), vec = n => (...a) => { const f = a.flat(); return f.length === 1 ? Array(n).fill(f[0]) : f.slice(0, n); };
  const smooth = cw((a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); });
  const B = { sqrt: cw(Math.sqrt), inversesqrt: cw(x => 1 / Math.sqrt(x)), fract: cw(x => x - Math.floor(x)), cos: cw(Math.cos), sin: cw(Math.sin), abs: cw(Math.abs), pow: cw(Math.pow),
    min: cw(Math.min), max: cw(Math.max), clamp: cw((x, a, b) => Math.min(Math.max(x, a), b)), step: cw((e, x) => (x < e ? 0 : 1)), mix: cw((a, b, t) => a + (b - a) * t), smoothstep: smooth,
    dot, length: len, distance: (a, b) => len(op['-'](a, b)), normalize: a => op['/'](a, len(a)), float: x => x, vec2: vec(2), vec3: vec(3), vec4: vec(4), mat2: (...a) => ({ m: a.flat() }) };
  const swz = (v, s) => (s.length === 1 ? v[SW[s]] : [...s].map(c => v[SW[c]]));
  const read = (e, n) => { if (!(n in e)) throw new Error('GLSL: ' + n + ' undeclared'); return e[n]; };
  const copy = v => (Array.isArray(v) ? v.slice() : v);
  function primary() {
    const t = eat();
    if (/^[\d.]/.test(t)) { if (/^\d+$/.test(t) && !CTOR.has(calls[calls.length - 1])) ints.push(t); const v = +t; return () => v; }
    if (t === '(') { calls.push('('); const e = expr(); eat(')'); calls.pop(); return e; }
    if (!/^[A-Za-z_]/.test(t)) throw new Error('GLSL: unexpected ' + t);
    if (peek() === '(') {
      eat('('); calls.push(t); const a = []; if (peek() !== ')') { a.push(expr()); while (peek() === ',') { eat(','); a.push(expr()); } } eat(')'); calls.pop();
      return e => { const f = funcs[t] || B[t]; if (!f) throw new Error('GLSL: no function ' + t); return f(...a.map(x => x(e))); };
    }
    return e => read(e, t);
  }
  function postfix() { let p = primary(); while (peek() === '.') { eat('.'); const s = eat(), q = p; p = e => swz(q(e), s); } return p; }
  function unary() { if (peek() === '-') { eat(); const u = unary(); return e => op['*'](u(e), -1); } if (peek() === '!') { eat(); const u = unary(); return e => !u(e); } if (peek() === '+') eat(); return postfix(); }
  const bin = (next, ops, f) => () => { let l = next(); while (ops.includes(peek())) { const o = eat(), a = l, b = next(); l = e => f(o, a(e), b(e)); } return l; };
  const mul = bin(unary, ['*', '/'], (o, a, b) => op[o](a, b)), add = bin(mul, ['+', '-'], (o, a, b) => op[o](a, b));
  const rel = bin(add, ['<', '>', '<=', '>='], (o, a, b) => (o === '<' ? a < b : o === '>' ? a > b : o === '<=' ? a <= b : a >= b)), eq = bin(rel, ['==', '!='], (o, a, b) => (o === '==' ? a === b : a !== b));
  const and = bin(eq, ['&&'], (o, a, b) => a && b), or = bin(and, ['||'], (o, a, b) => a || b);
  function expr() { const c = or(); if (peek() !== '?') return c; eat('?'); const a = expr(); eat(':'); const b = expr(); return e => (c(e) ? a(e) : b(e)); }
  function statement() {
    if (peek() === 'return') { eat(); const x = expr(); eat(';'); return e => ({ r: x(e) }); }
    if (peek() === 'uniform' || peek() === 'attribute' || peek() === 'varying') {
      eat(); if (!TYPES.has(eat())) throw new Error('GLSL: a type wanted'); do { eat(); } while (peek() === ',' && eat(',')); eat(';'); return () => {};
    }
    if (TYPES.has(peek())) {
      eat(); const ds = [];
      for (;;) { const n = eat(), x = peek() === '=' ? (eat('='), expr()) : null; ds.push([n, x]); if (peek() !== ',') break; eat(','); }
      eat(';'); return e => { for (const [n, x] of ds) e[n] = x ? copy(x(e)) : 0; };
    }
    const n = eat(), s = peek() === '.' ? (eat('.'), eat()) : null, o = eat();
    if (!['=', '*=', '+=', '-=', '/='].includes(o)) throw new Error('GLSL: an assignment wanted, not ' + o);
    const x = expr(); eat(';');
    return e => {
      const old = s ? swz(read(e, n), s) : read(e, n), v = o === '=' ? x(e) : op[o[0]](old, x(e));
      if (!s) e[n] = copy(v); else if (s.length === 1) e[n][SW[s]] = v; else [...s].forEach((c, k) => { e[n][SW[c]] = v[k]; });
    };
  }
  const body = [];
  while (i < T.length) {
    if (TYPES.has(peek()) && peek(2) === '(') {
      eat(); const name = eat(), ps = []; eat('(');
      while (peek() !== ')') { eat(); ps.push(eat()); if (peek() === ',') eat(','); }
      eat(')'); eat('{'); const st = []; while (peek() !== '}') st.push(statement()); eat('}');
      funcs[name] = (...a) => { const e = {}; ps.forEach((p, k) => { e[p] = copy(a[k]); }); for (const s of st) { const r = s(e); if (r) return r.r; } };
    } else body.push(statement());
  }
  return { ints, funcs, run: e => { for (const s of body) s(e); return e; } };
}

/* a few stubs of three.js: enough for the clumps' geometry and the bands' uniforms */
class V2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
class V4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } copy(v) { Object.assign(this, v); return this; } set(x, y, z, w) { Object.assign(this, { x, y, z, w }); return this; } }
class Col { constructor(h = 0) { this.r = (h >> 16 & 255) / 255; this.g = (h >> 8 & 255) / 255; this.b = (h & 255) / 255; } setRGB(r, g, b) { Object.assign(this, { r, g, b }); return this; } }
class Attr { constructor(a, n) { this.array = a; this.itemSize = n; this.count = a.length / n; } }
class Geo { constructor() { this.attributes = {}; this.index = null; } setAttribute(k, a) { this.attributes[k] = a; } getAttribute(k) { return this.attributes[k]; } setIndex(i) { this.index = i; } dispose() {} }
const THREE = { Vector2: V2, Vector4: V4, Color: Col, BufferGeometry: Geo, InstancedBufferGeometry: Geo, Float32BufferAttribute: Attr, InstancedBufferAttribute: Attr };

const veg = grab('const VEG = {', 'const VS = {');
ok(veg.length > 0, 'the page has VEG');
/* vegGrassInit's world: a small flat field of grass (S.T), the ground's colour and tone, and a material that only keeps its band */
const field = { T: { N: 2, x0: 0, z0: 0, cx: 10, cz: 10, h: Array(9).fill(20), kind: Array(9).fill(0), WL: 0 } };
const ctx = vm.createContext({ THREE, Math, S: field, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), groundColor: (k, x, z, c) => c.setRGB(.3, .5, .2), vegTone: () => ({ sat: 1, tone: 1 }), vegGrassMat: L => ({ band: L.band }) });
vm.runInContext(veg + cut('vegClump') + cut('vegLayer') + cut('vegGrassInit') + grab('const vegLayers', '\n') + cut('vegClumpOf') + cut('vegGrass') + cut('holeGrass') +
  grab('const VGRASS', 'function vegGrassMat') + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'grass-far.js' });
const $ = ctx.$, VEG = $('VEG');
const bands = lv => { ctx.S = field; const V = { Q: VEG.Q[lv], St: VEG.styles.mista }; $('vegGrassInit')(V); return V; };

console.log('-- the levels: how far each band reaches --');
{
  const Q = VEG.Q;
  ok(Q.mid.grass >= 60 && Q.mid.far >= 200 && Q.high.far >= 400, 'Média: blades to ' + Q.mid.grass + ' m and tufts to ' + Q.mid.far + ' m; Alta to ' + Q.high.grass + ' and ' + Q.high.far + ' m (was 60 and 90 m in all)');
  ok(Q.mid.lod > 0 && Q.mid.lod < Q.mid.grass && Q.high.lod < Q.high.grass, 'the cheaper near clump from Q.lod m on, inside the near band');
  ok(!bands('low').g, 'Baixa (the weak video cards) makes no blades: the painted ground carries the field there');
  const M = bands('mid').g;
  ok(M && M.far && M.R === Q.mid.grass && M.far.R === Q.mid.far && M.lo && M.base && M.far.base, 'Média makes both bands: the near one to ' + M.R + ' m, the far one to ' + M.far.R + ' m');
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

/* VGRASS run for one clump of a band L, of rank r, d m from the eye on the ground, the eye h m over it: its size (gk), how much wider
   than its clump it is drawn (w: the length of a unit blade's root once turned and sized) and how tall (y) */
const VG = glsl($('VGRASS'));
const shade = (L, d, h, r) => {
  const q = L.gq.value, b = L.band;
  const e = VG.run({ gp: [d, 0, 0, r], gc: [.3, .5, .2, 1], position: [1, 1, 0], uEye: [0, h, 0], uGQ: [q.x, q.y, q.z, q.w], uGX: [L.gx.value.x, L.gx.value.y], uBand: [b.x, b.y, b.z, b.w] });
  return { k: e.gk, w: Math.hypot(e.p[0], e.p[2]), y: e.p[1] };
};
const RANKS = Array.from({ length: 200 }, (_, k) => (k + .5) / 200);
/* of a band's clumps at a distance: the share drawn at all, and the ground their blades cover (each one's width, a mean over the ranks) */
const drawn = (L, d, h) => RANKS.filter(r => shade(L, d, h, r).w > 0).length / RANKS.length;
const cover = (L, d, h) => RANKS.reduce((s, r) => s + shade(L, d, h, r).w, 0) / RANKS.length;

console.log('-- the shader: each clump by its own distance --');
{
  const N = bands('mid').g;
  ok(VG.ints.length === 0, 'VGRASS has no integer literal (WebGL 1 compiles it)' + (VG.ints.length ? ': ' + VG.ints.join(' ') : ''));
  const s0 = shade(N, 1, 0, .5), sg = shade(N, N.R + 1, 0, .1);
  ok(s0.k === 1 && s0.y === 1 && Math.abs(s0.w - 1) < .01, 'a clump at the eye\'s feet drawn whole (size ' + s0.k + ', ' + s0.w.toFixed(2) + ' of its width)');
  ok(sg.k === 0 && sg.w === 0 && sg.y === 0, 'a clump that is gone is a point (no flat blades left on the ground)');
  const d = (N.gq.value.x + N.gq.value.y) / 2, lo = shade(N, d, 0, .02), hi = shade(N, d, 0, .98);
  ok(lo.k === 1 && hi.k === 0 && lo.w > 1, 'where the share thins (' + d.toFixed(0) + ' m), the low ranks kept and wider (' + lo.w.toFixed(2) + '), the high ones gone');
  ok(shade(N, 10, 30, .5).k < shade(N, 10, 0, .5).k || drawn(N, 10, 30) < drawn(N, 10, 0), 'the eye\'s height counts as distance: fewer clumps kept below a high eye');
}

console.log('-- the bands: one field from the eye out, no ring --');
for (const lv of ['mid', 'high']) {
  const V = bands(lv), Q = V.Q, N = V.g, F = N.far, R = Q.grass, x0 = N.band.z, x1 = N.band.w;
  ok(F.band.x === x0 && F.band.y === x1, lv + ': the far band comes in (' + F.band.x + ' to ' + F.band.y + ' m) as the near one goes out');
  /* how much of the ground the blades cover at a distance (blades a m² × their width), near plus far; the oracle the near band's own cover
     just inside the hand-over, where it alone draws the field */
  const n0 = $('vegClump')(6), f0 = $('vegClump')(VEG.fblades, 2), bw = g => { const p = g.attributes.position.array; return Math.hypot(p[0] - p[3], p[2] - p[5]); };
  const cov = d => cover(N, d, 0) * 6 * bw(n0) / (N.sp * N.sp) + cover(F, d, 0) * VEG.fblades * bw(f0) / (F.sp * F.sp);
  const c0 = cov(x0 - 1);
  ok(cover(F, x0 - 1, 0) === 0 && c0 > 0, lv + ': just inside the hand-over the near band alone covers the ground');
  let worst = 1;
  for (let d = x0 - 6; d <= x1 + 6; d += 1) worst = Math.min(worst, cov(d) / c0);
  ok(worst > .65, lv + ': across the hand-over (' + x0 + ' to ' + x1 + ' m) the field keeps ' + Math.round(worst * 100) + '% of its cover at least (a ring of bare ground would show under 65%)');
  let drop = 0, last = cov(x1 + 1);
  for (let d = x1 + 1; d < Q.far * .8; d += 2) { const c = cov(d); drop = Math.max(drop, (last - c) / c0); last = c; }
  ok(drop < .06, lv + ': past it the tufts thin out smoothly to ' + Q.far + ' m (at most ' + (drop * 100).toFixed(1) + '% of the field\'s cover less every 2 m)');
  /* the far band's own edge: from a helicopter a short fade (from .85 of its reach) showed as a line, the tufts darker than the ground past them */
  const edge = fo => { const was = VEG.fout; VEG.fout = fo; const E = bands(lv).g.far; VEG.fout = was;
    let st = 0; for (let d = x1 + 1, l = cover(E, d, 0); d <= Q.far + 2; d += 2) { const c = cover(E, d, 0); st = Math.max(st, (l - c) / c0); l = c; } return st; };
  const sNow = edge(VEG.fout), sOld = edge(.85);
  ok(VEG.fout <= .6 && sNow < sOld * .6, lv + ': the far band fades out from ' + VEG.fout + ' of its reach: its cover falls at most ' + (sNow * 100).toFixed(1) + '% of the field\'s every 2 m (from .85 it fell ' + (sOld * 100).toFixed(1) + '%, an edge seen from the air)');
  ok(drawn(F, Q.far + 1, 0) === 0 && drawn(N, R + 1, 0) === 0, lv + ': nothing drawn past each band\'s reach');
  ok(drawn(F, x0 - 1, 0) === 0, lv + ': no far tuft inside the near band, where its blades are whole');
  /* from the air: the near band gone at a helicopter's height, the far band still there, all gone high up */
  const hn = Math.ceil(R / VEG.hk) + 1;
  ok(drawn(N, 0, hn) === 0 && drawn(F, 60, hn) > .5 && drawn(F, 60, 40) > .5, lv + ': ' + hn + ' m over the ground the near blades are gone and the field below still has its tufts (' + drawn(F, 60, hn).toFixed(2) + ' drawn 60 m out, ' + drawn(F, 60, 40).toFixed(2) + ' at 40 m); before, nothing over ' + Math.round(R * .45) + ' m');
  ok(drawn(F, 0, Q.far / VEG.hk + 1) === 0, lv + ': higher than ' + Math.round(Q.far / VEG.hk) + ' m the tufts are gone too (the painted ground carries the field)');

  /* vegGrass: which chunks are made and drawn, with a stub vegChunk */
  const made = [], G = N;
  const mkCh = (i, j, L) => { made.push([i, j, L === F ? 1 : 0]); const ranks = RANKS.slice(); return { x: (i + .5) * L.CS, z: (j + .5) * L.CS, m: ranks.length, ranks, lo: false, me: { visible: true }, geo: { instanceCount: ranks.length, attributes: {}, setAttribute() {} } }; };
  const cam = { x: 5000, y: 0, z: 5000 };
  Object.assign(ctx, { camera: { position: cam }, hgt: () => 0, vegChunk: (V, i, j, L) => mkCh(i, j, L || G) });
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
  /* the CPU and the shader keep the same ranks: a chunk draws every clump VGRASS shows at the chunk's nearest point, and (once the band is
     fully in) none it has shrunk to nothing; where the far band is still coming in, the shader may shrink some more of them */
  const agree = L => [...L.chunks.values()].filter(c => c.me.visible).every(c => { const dn = Math.max(0, dist(L, c) - L.CS * .71), s = c.ranks.map(r => shade(L, dn, cam.y, r));
    const shown = s.filter(x => x.w > 0).length, sized = s.filter(x => x.k > 0).length, n = c.geo.instanceCount;
    return n >= shown && (dn < L.band.y && L.band.x >= 0 || n <= sized); });
  ok(agree(N) && agree(F), lv + ': every chunk draws the ranks VGRASS keeps at its nearest point, in both bands');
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
  const ctx2 = vm.createContext({ ENVU: { sun: {} }, VU: {} });
  vm.runInContext(grab('const GRP = {', '/* the painted blade (GRP)') + '\n;globalThis.$ = s => eval(s);', ctx2);
  const P = glsl(ctx2.$('GRP_GLSL()'));
  ok(P.ints.length === 0, 'GRP\'s GLSL has no integer where a float is wanted (an int in mix() does not compile on WebGL 1)' + (P.ints.length ? ': ' + P.ints.join(' ') : ''));
  ok(typeof P.funcs.gpCanopy === 'function' && typeof P.funcs.gpVeg === 'function', 'GRP\'s GLSL defines gpVeg and gpCanopy');
  /* as dark as the far tufts over the ground: on a helicopter capture the ground under them was 16 % darker in red and blue, 9 % in green */
  const c = [.5, .52, .33], v = P.funcs.gpVeg(c), out = P.funcs.gpCanopy(c, v, 1), q = out.map((x, k) => x / c[k]);
  ok(v > .99, 'a field\'s green ground is a plant\'s (' + v.toFixed(2) + ')');
  ok(q[0] < .9 && q[2] < .9 && q[1] < .95 && q[1] > q[0] && q.every(x => x > .75), 'a field\'s ground painted as dark as its tufts (' + q.map(x => x.toFixed(2)).join(', ') + ' of it)');
  const soil = [.5, .38, .3], qs = P.funcs.gpCanopy(soil, P.funcs.gpVeg(soil), 1);
  ok(qs.every((x, k) => Math.abs(x - soil[k]) < 1e-9), 'bare soil keeps its colour');
}

done();
