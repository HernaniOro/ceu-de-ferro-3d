'use strict';
/* the textures as the scene draws them (cf-texturas): the marks on the ground lie on what is walked on (deckY: a road's deck, a town's street,
   the drawn ground), the tree atlas's clear texels carry the foliage's colour (a canvas kept them black and the mipmaps darkened every card's
   edge), the road classes are a depth step apart where they cross and the marks on them over every one, the look (option C: the richer
   ground off on Baixa, the tone curve against the published ACES fit), and a lost WebGL context. The blocks live
   in the 3D part of the page, which the harness does not load, so they run here on their own with the few names they use stubbed */
const fs = require('fs'), vm = require('vm'), H = require('./harness'), { ok, done } = H;
const html = fs.readFileSync(H.PAGE, 'utf8');
console.log('page: ' + H.PAGE);
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); return i < 0 || j < 0 ? null : html.slice(i, j); };
if (html.indexOf('function deckY(') < 0) { console.log('no deckY: a page before cf-texturas'); process.exit(0); }

console.log('-- the marks on the ground lie on what is walked on (deckY) --');
{
  const src = cut('const DECK = {', '\nfunction holeInit');
  /* a flat ground at 50, a road along z = 0 (its ribbon 8 m half-wide and its shoulder to 9.2 m), a street along x = 500 in a town */
  const ctx = vm.createContext({ Math, Map, ROADH: .35, CITY: { plan: { street: 16 } }, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    segDist(ax, az, bx, bz, x, z) { const ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - ax - ex * t, z - az - ez * t); },
    gndY: () => 50, hgt: () => 49.8, roadG: () => 50, roadEdge: () => { throw new Error('deckY asked roadEdge'); }, RN: { w: [8] }, RNE: 1.15,
    S: { T: { routes: [[{ x: -1000, z: 0 }, { x: 1000, z: 0 }]], lanes: [[{ x: 500, z: 100 }, { x: 500, z: 400 }]] } } });   // map version 1: the road one of its routes
  vm.runInContext(src + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'deck.js' });
  const deckY = ctx.$('deckY');
  ok(Math.abs(deckY(100, 0) - 50.35) < 1e-9, 'on a road: its deck, ROADH over the ground (' + deckY(100, 0).toFixed(2) + ')');
  ok(Math.abs(deckY(100, 3.9) - 50.35) < 1e-9, 'the deck flat to half the width (4 m of 8), as roadRibbon lays it');
  ok(Math.abs(deckY(100, -7.2) - (50.35 - .4 * 3.2 / 5.2)) < 1e-9 && deckY(100, -6) > 50 && deckY(100, -6) < 50.35, 'on its shoulder: down from the deck toward the sunk edge (7.2 m out: ' + (deckY(100, -7.2) - 50).toFixed(2) + ' over the ground, not .35)');
  ok(deckY(100, 8.6) === 50, 'where the ribbon has sunk under the ground: the ground');
  ok(deckY(100, 30) === 50, 'in the grass beside it: the drawn ground');
  ok(Math.abs(deckY(503, 250) - 50.3) < 1e-9 && deckY(510, 250) === 50, 'on a town\'s street: .3 over the ground; past its edge, the ground');
}

console.log('-- deckY on a real map: the road\'s edge from its own grid, as roadEdge says it, at a fraction of the cost --');
{
  /* deckY is asked every frame for each contact shadow (up to CSHAD.max, 640): through roadEdge, which scans a cell of RN.cell m of the
     network, it cost 20-odd us a call where the units gather (on the roads), and the frame rate fell from 50-odd to 10 (bartolomeu, Média) */
  for (const mapv of [1, 11]) {
    const C = H.load({ mapv, seed: 5 }), S = C.watch('ww2'); C.run(20);
    C.$(cut('function meshH(', '\n') + '\nglobalThis.gndY = (x, z) => Math.max(S.T.WL, meshH(x, z));');
    C.$(cut('const DECK = {', '\nfunction holeInit').replace('const DECK', 'globalThis.DECK').replace(/\nfunction (deckIdx|deckEdge|deckY)\(/g, ';\nglobalThis.$1 = function('));
    const T = S.T, roadEdge = C.$('roadEdge'), deckEdge = C.$('deckEdge'), deckY = C.$('deckY'); deckY(T.x0, T.z0);
    const P = []; let sd = 7; const r = () => (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 3000; i++) P.push([T.x0 + r() * T.cx * T.N, T.z0 + r() * T.cz * T.N]);
    for (const E of C.$('roadsOf')(T)) for (const q of E.p) for (let k = 0; k < 3; k++) P.push([q.x + (r() - .5) * 30, q.z + (r() - .5) * 30]);
    let bad = 0, on = 0;
    for (const [x, z] of P) { const a = roadEdge(T, x, z), b = deckEdge(T, x, z); if (a < 0) on++; if ((a < 0) !== (b < 0) || (a < 0 && Math.abs(a - b) > 1e-6)) bad++; }
    ok(on > 50 && bad === 0, 'map version ' + mapv + ': on ' + P.length + ' points (' + on + ' on a ribbon) the grid gives roadEdge\'s answer (' + bad + ' differ)');
    const Q = S.units.map(u => [u.x, u.z]).concat(S.men.map(m => [m.x, m.z])).concat(P.slice(-300)).slice(0, 640);
    const t = f => { for (const [x, z] of Q) f(T, x, z); const t0 = process.hrtime.bigint(); for (let k = 0; k < 20; k++) for (const [x, z] of Q) f(T, x, z); return Number(process.hrtime.bigint() - t0); };
    const ta = t(roadEdge), tb = t(deckEdge);
    ok(tb * 3 < ta, 'map version ' + mapv + ': where the units are, a third of roadEdge\'s time or less (' + (ta / tb).toFixed(1) + 'x faster)');
  }
}

console.log('-- the tree atlas: clear texels carry the foliage\'s colour --');
{
  const src = cut('function vegBleed(im) {', '\n}\n') + '\n}';
  class DataTexture { constructor(d, w, h) { this.image = { data: d, width: w, height: h }; } }
  const ctx = vm.createContext({ Math, Uint8Array, THREE: { DataTexture, RGBAFormat: 1023, LinearFilter: 1006, LinearMipmapLinearFilter: 1008 } });
  vm.runInContext(src + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'bleed.js' });
  /* 4 x 2: the left half a frond (one green texel, one clear), the right half leaves (one olive texel, one clear); the bottom row opaque bark */
  const W = 4, Hh = 2, d = new Uint8Array(W * Hh * 4), set = (x, y, c) => d.set(c, (y * W + x) * 4);
  set(0, 0, [20, 90, 30, 255]); set(1, 0, [0, 0, 0, 0]); set(2, 0, [80, 90, 20, 255]); set(3, 0, [0, 0, 0, 0]);
  for (let x = 0; x < 4; x++) set(x, 1, [60, 40, 20, 255]);
  const t = ctx.$('vegBleed')({ width: W, height: Hh, data: d }), o = t.image.data, at = (x, y) => [...o.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
  ok(at(1, 1)[3] === 0 && at(1, 1)[1] > 40, 'a clear texel of the frond keeps alpha 0 and takes the half\'s mean colour (' + at(1, 1).join(',') + '), not black');
  ok(at(3, 1)[3] === 0 && at(3, 1)[0] > 40, 'and one of the leaves the leaves\' half\'s');
  ok(at(0, 1).join() === '20,90,30,255' && at(0, 0).join() === '60,40,20,255', 'the rows turned as a canvas texture is (the canvas\'s top at the texture\'s top)');
  ok(t.minFilter === 1008 && t.generateMipmaps === true && t.magFilter === 1006, 'filtered and mipmapped as the canvas texture was');
  const vc = vm.createContext({}); vm.runInContext(cut('const VUV = {', '\n') + '\n;globalThis.VUV = VUV;', vc, { filename: 'vuv.js' });
  const U = vc.VUV, edge = 1 - 448 / 512;   // the atlas: the foliage above row 448, the bark and the dark foliage's opaque strip below it
  ok(U.frond[1] > edge && U.leaf[1] > edge && U.bark[3] < 64 / 512 && U.dark[3] < 64 / 512, 'the cards\' regions stand off the edge between the foliage and the bark strip (at 448): foliage from ' + ((1 - U.frond[1]) * 512).toFixed(0) + ', bark to ' + (U.bark[3] * 512).toFixed(0));
}

console.log('-- depth: the road classes where they cross, and the marks on them --');
{
  const RN = H.load({ mapv: 1, seed: 5 }).$('RN'), off = RN.off, dec = RN.dec;
  ok(off.length === 4 && off.every((o, i) => !i || off[i - 1] <= o - 1), 'each road class a whole depth step over the next where they cross: ' + off.join(', '));
  ok(typeof dec === 'number' && off.every(o => dec < o), 'the marks laid on a deck (contact shadows, scorches, craters, the trees\' shade) pulled harder than every road (' + dec + ' over ' + Math.min(...off) + '): at a grazing look the road\'s offset is worth metres, the marks\' lift only centimetres');
  /* a decal built as the page builds it (nkScorch, the strategic strike's scorch), on a stub THREE that keeps the material's options */
  const mats = [], P3 = n => ({ count: n, getX: () => 0, getZ: () => 0, setY() {} });
  const tc = vm.createContext({ Math, RN, NKV: { tex: {} }, S: { T: { WL: 0 } }, hgt: () => 10, THREE: {
    PlaneGeometry: class { constructor() { this.attributes = { position: P3(4) }; } rotateX() {} },
    MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); mats.push(this); } },
    Mesh: class { constructor(g, m) { this.material = m; this.position = { set() {} }; } } } });
  vm.runInContext(cut('function nkScorch(x, z, R) {', '\n}\n') + '\n}\n;globalThis.f = nkScorch;', tc, { filename: 'scorch.js' });
  const sm = tc.f(0, 0, 50).material;
  ok(sm.polygonOffset === true && sm.polygonOffsetFactor <= Math.min(...off) - 1 && sm.polygonOffsetUnits <= Math.min(...off) - 1, 'and a scorch built by the page takes it (offset ' + sm.polygonOffsetFactor + ', the main road ' + Math.min(...off) + ')');
}

console.log('-- the look (option C): the richer ground not on Baixa, the tone curve --');
{
  const ga = html.indexOf('const GRP = {'), gb = html.indexOf('/* the painted blade (GRP)', ga);
  const th = cut('function envTerrainHook(sh) {', '/* rain wets the ground');
  const hook = lv => {
    const tctx = vm.createContext({ GFX: { lv }, GFXQ: [{ det: 0 }, { det: 1 }], ENV: { tu: {} }, VU: { uTime: { value: 0 }, uWind: { value: .5 } }, ENVU: { sun: 'sun' } });
    vm.runInContext(html.slice(ga, gb) + th + '\n;globalThis.$ = s => eval(s);', tctx, { filename: 'terrain.js' });
    const sh = { uniforms: {}, vertexShader: '#include <begin_vertex>\n', fragmentShader: 'void main() {\n#include <color_fragment>\n}' };
    tctx.$('envTerrainHook')(sh); return sh.fragmentShader;
  };
  const f0 = hook(0), f1 = hook(1);
  ok(/float tpG\(/.test(f1) && /tpG\( 1\.0 \/ 23\.0 \)/.test(f1) && /eR1 \* eUv/.test(f1) && /eR2 \* eUv/.test(f1), 'Média: the ground\'s compiled shader reads the rock three ways and turns the wide octaves');
  ok(!/tpG/.test(f0) && !/eR1/.test(f0), 'Baixa: none of it (6 more reads a pixel on the cards Baixa is for)');
  /* the tone curve the page writes into three.js r128's empty CustomToneMapping, run here on grey: it takes display values, so a linear x
     comes in as x^(1/2.2) and must leave as the ACES fit of x, back to display values. The oracle: Krzysztof Narkowicz, "ACES Filmic Tone
     Mapping Curve" (2016), whose fit takes linear 0 to 0, the middle grey .18 to .2669, .5 to .6163 and 1 to .8038, and saturates at 1 */
  const R128 = '#ifndef saturate\n#define saturate(a) clamp( a, 0.0, 1.0 )\n#endif\nuniform float toneMappingExposure;\nvec3 CustomToneMapping( vec3 color ) { return color; }';
  const cc = vm.createContext({ C: { tonemapping_pars_fragment: R128 } });
  vm.runInContext(cut('const LOOKV = {', '\n') + '\n' + cut('  C.tonemapping_pars_fragment = ', '}`);') + '}`);\nglobalThis.out = C.tonemapping_pars_fragment;', cc, { filename: 'tone.js' });
  const g = cc.out, i0 = g.indexOf('vec3 CustomToneMapping( vec3 color ) {'), body = g.slice(g.indexOf('{', i0) + 1, g.indexOf('\n}', i0));
  const tm = new Function('color', 'toneMappingExposure', 'vec3', 'pow', 'max', 'clamp', 'mix', 'dot', body.replace(/\bvec3 (\w+) =/g, 'let $1 ='));
  const T = c => tm(c, 1, (...a) => (a.length === 1 ? a[0] : a), Math.pow, Math.max, (v, lo, hi) => Math.min(hi, Math.max(lo, v)), (a, b, t) => a + (b - a) * t, (c, w) => c * (w[0] + w[1] + w[2]));
  const D = x => Math.pow(x, 1 / 2.2);
  ok(g !== R128 && i0 >= 0, 'the page writes its curve into CustomToneMapping');
  for (const [x, y] of [[0, 0], [.18, .2669], [.5, .6163], [1, .8038], [16, 1]])
    ok(Math.abs(T(D(x)) - D(y)) < 2e-3, 'linear ' + x + ' leaves as the ACES fit\'s ' + y + ' (display ' + T(D(x)).toFixed(4) + ', expected ' + D(y).toFixed(4) + ')');
}
console.log('-- a lost WebGL context: asked back; with the sun\'s shadow on, the shadow goes, else one level down --');
{
  /* bartolomeu (RTX 4060, Chrome 158, ANGLE Vulkan, NVIDIA 595.91): on Alta the GPU process dies on the first shadow pass, and a page of
     40 lines of three.js r128 with no code of the game dies the same; without the shadow the same Alta draws */
  const a = html.indexOf('/* ---------- graphics quality'), b = html.indexOf('/* the HUD: the hour, the light and the weather');
  const mk = (store, shadowOn, o = {}) => {
    const built = [], tabs = [], baked = [], timers = [], shown = [];
    const con = { log() {}, warn() {}, error() {} };
    const ctx = vm.createContext({ console: con, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
      document: { body: { append: e => shown.push(e) }, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: () => { const e = { dataset: {}, style: {}, setAttribute() {}, append: (...c) => (e.kids = c), remove() { e.gone = true; }, addEventListener: (k, f) => tabs.push({ e, f }) }; return e; } },
      location: { search: o.search || '', reload() {} }, setTimeout: (f, ms) => (timers.push({ f, ms }), timers.length), clearTimeout: id => { if (timers[id - 1]) timers[id - 1].off = true; },
      clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)), rand: (lo, hi) => lo + Math.random() * (hi - lo),
      sky3Init() {}, buildWorld: () => built.push(1), skyScene() {}, resize() {}, ready: true, playMode: 'play', startDemo() {}, S: {},
      dpr: 2, cw: 1920, ch: 1080, renderer: { pr: 2, getPixelRatio() { return this.pr; }, setPixelRatio(d) { this.pr = d; }, setSize() {}, shadowMap: { enabled: !!shadowOn }, getContext: () => ({ RENDERER: 7937, isContextLost: () => !!ctx.renderer.dead, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }), getParameter: () => o.gpu || 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)' }) },
      VS: { impRT: {}, impG: [] }, vegBakeDraw: () => baked.push(1) });
    vm.runInContext(html.slice(a, b) + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'gfx-lost.js' });
    if (shadowOn) ctx.$('ENV.sh = { castShadow: true, target: { position: { x: 900, y: 50, z: -400, set(x, y, z) { Object.assign(this, { x, y, z }); } }, updateMatrixWorld() { this.upd = 1; } } }; ENV.terrain = { receiveShadow: true }; globalThis.SUN = ENV.sh');
    const ev = {}; ctx.$('gfxLost')({ addEventListener: (k, f) => (ev[k] = f) });
    return { ctx, ev, built, tabs, baked, timers, shown, con };
  };
  const store = new Map([['ceu-de-ferro-3d-graficos', 'alta'], ['cf-gfx-sombra', '1']]);   // a player who turned the shadow on in the options
  let { ctx, ev, built, baked } = mk(store, true);
  let prevented = false; ev.webglcontextlost({ preventDefault: () => (prevented = true) }); ev.webglcontextlost({ preventDefault() {} });   // Chrome loses it twice
  ok(prevented && store.get('cf-gfx-sombra') === '0' && ctx.$('GFX.lv') === 2, 'lost while the world draws the sun\'s shadow: asked back (preventDefault), the shadow\'s end kept at once (if the context never comes back, the next visit starts without it)');
  ok(ctx.$('GFXQ[2].shadow') === 320 && ctx.$('ENV.sh') !== null, 'nothing of the world touched while the context is gone (the shadow\'s box keeps its radius: no NaN sun)');
  ev.webglcontextrestored();
  ok(ctx.$('GFX.lv') === 2 && ctx.$('GFXQ[2].shadow') === 0 && ctx.$('renderer.shadowMap.enabled') === false && ctx.$('ENV.sh') === null && ctx.$('ENV.terrain.receiveShadow') === false, 'given back: still Alta, the shadow let go where it stands (renderer, light, ground)');
  ok(ctx.$('SUN.target.position.x === 0 && SUN.target.position.y === 0 && SUN.target.position.z === 0 && SUN.target.upd === 1'), 'the sun\'s target back at 0, where the sky points it from (else the ground lit from the wrong side, dark)');
  ok(built.length === 0 && baked.length === 1, 'the world not built again (a live match keeps its meshes), the impostors drawn again into their target');
  ok(/Sombras do sol desligadas/.test(ctx.$('S.banner.text')), 'the player told: "' + ctx.$('S.banner.text') + '"');
  ev.webglcontextlost({ preventDefault() {} });
  ok(ctx.$('GFX.lv') === 1 && store.get('ceu-de-ferro-3d-graficos') === 'media', 'lost again without the shadow: one level down (Alta to Média), kept at once');
  ev.webglcontextrestored();
  ok(built.length === 0 && baked.length === 2 && /Gráficos reduzidos/.test(ctx.$('S.banner.text')) && /próxima partida/.test(ctx.$('S.banner.sub')), 'given back: the next world takes it, the player told: "' + ctx.$('S.banner.sub') + '"');
  ok(ctx.$('renderer.pr') === 1.5, 'and the lower level\'s resolution at once (Alta 2 to Média 1.5)');
  /* the next visit */
  store.set('ceu-de-ferro-3d-graficos', 'alta'); let t;
  ({ ctx, tabs: t } = mk(store, false));
  ok(ctx.$('GFX.lv') === 2 && ctx.$('GFXQ[2].shadow') === 0 && ctx.$('GFX.noSh') === true, 'the next visit: Alta without the shadow from the first world');
  const alta = t.find(x => x.e.dataset.gfx === 'alta'); alta.f();
  ok(ctx.$('GFXQ[2].shadow') === 0, 'Alta picked again does not bring the shadow back: only its switch does');
  const sw = t.find(x => x.e.id === 'gfxSombra');
  ok(sw && (sw.f(), ctx.$('GFXQ[2].shadow') === 320 && store.get('cf-gfx-sombra') === '1'), 'the options\' switch "Sombra do sol" turns it on again, kept');
  sw.f(); ok(ctx.$('GFXQ[2].shadow') === 0 && store.get('cf-gfx-sombra') === '0', 'and off');
  /* every machine: the sun's shadow off unless turned on */
  let r0 = mk(new Map([['ceu-de-ferro-3d-graficos', 'alta']]), false); r0.ctx.$('gfxAuto()');
  ok(r0.ctx.$('GFXQ[2].shadow') === 0 && r0.ctx.$('GFX.noSh') === true, 'a first visit on any card (here NVIDIA under Direct3D 11, Chrome on Windows): Alta without the sun\'s shadow, so no first frame falls');
  r0 = mk(new Map([['ceu-de-ferro-3d-graficos', 'alta'], ['cf-gfx-sombra', '1']]), false); r0.ctx.$('gfxAuto()');
  ok(r0.ctx.$('GFXQ[2].shadow') === 320, 'turned on in the options: Alta with it');
  /* a world picked Alta for the next one while this one draws Média, no shadow: a loss is not blamed on the shadow */
  const st2 = new Map([['ceu-de-ferro-3d-graficos', 'alta']]); ({ ctx, ev } = mk(st2, false));
  ev.webglcontextlost({ preventDefault() {} });
  ok(!st2.has('cf-gfx-sombra') && st2.get('ceu-de-ferro-3d-graficos') === 'media', 'lost on a world without the shadow (Alta only picked for the next): the level drops, the shadow is not blamed');
  /* never the first fall where it is known: ANGLE over Vulkan on NVIDIA starts without the sun's shadow */
  const VK = 'ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA NVIDIA GeForce RTX 4060 Laptop GPU (0x000028A0)), NVIDIA)';
  const st3 = new Map([['ceu-de-ferro-3d-graficos', 'alta'], ['cf-gfx-sombra', '1']]); let r3 = mk(st3, false, { gpu: VK }); r3.ctx.$('gfxAuto()');
  ok(r3.ctx.$('GFX.risk') === true && r3.ctx.$('GFXQ[2].shadow') === 0, 'ANGLE Vulkan on NVIDIA: off even turned on in the options, before the first world');
  r3.tabs.find(x => x.e.id === 'gfxSombra').f();
  ok(r3.ctx.$('GFXQ[2].shadow') === 0, 'there its switch does not turn it on');
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'alta']]), false, { gpu: VK, search: '?sombra=1' }); r3.ctx.$('gfxAuto()');
  ok(r3.ctx.$('GFX.risk') === false && r3.ctx.$('GFXQ[2].shadow') === 320, '?sombra=1 asks for it anyway');
  /* a context the browser never gives back: a notice and a button, never a blank page */
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'media']]), false); r3.ev.webglcontextlost({ preventDefault() {} });
  const T = r3.timers[r3.timers.length - 1]; ok(T && T.ms === 4000 && !T.off && r3.shown.length === 0, 'lost: 4 s for the browser to give it back');
  T.f(); ok(r3.shown.length === 1 && r3.shown[0].id === 'gfxDead' && /reduzida para Baixa/.test(r3.shown[0].kids[0].textContent), 'not given back: a notice over the page with a button to load it again, the level lowered: "' + r3.shown[0].kids[0].textContent + '"');
  r3.ev.webglcontextrestored(); ok(r3.shown[0].gone === true, 'given back after all: the notice goes');
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'media']]), false); r3.ev.webglcontextlost({ preventDefault() {} }); r3.ev.webglcontextrestored();
  ok(r3.timers[r3.timers.length - 1].off === true && r3.shown.length === 0, 'given back in time: no notice');
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'alta'], ['cf-gfx-sombra', '1']]), true); r3.ev.webglcontextlost({ preventDefault() {} }); r3.timers[r3.timers.length - 1].f();
  const tx = r3.shown[0].kids[0].textContent;
  ok(/sombra do sol já foi desligada/.test(tx) && !/reduzida/.test(tx), 'lost with the sun\'s shadow and not given back: the notice says the shadow went, not a lower level that was not taken: "' + tx + '"');
  /* the page that cannot draw says why */
  const fb = cut('function buildHangarFallback(why) {', '\n}\n') + '\n}';
  const el = { classList: { add() {} }, textContent: '', disabled: false }, fctx = vm.createContext({ $: () => el });
  vm.runInContext(fb + '\n;globalThis.f = buildHangarFallback;', fctx);
  fctx.f('webgl'); const tw = el.textContent; fctx.f('three'); const tt = el.textContent;
  ok(/recusou o WebGL/.test(tw) && /brave:\/\/restart/.test(tw) && /chrome:\/\/gpu/.test(tw) && /three\.js\) não carregou/.test(tt), 'WebGL refused: restart the browser (brave://restart), look at brave://gpu; three.js not loaded: the internet or a blocker');
}
done();
