'use strict';
/* the textures as the scene draws them (cf-texturas): the marks on the ground lie on what is walked on (deckY: a road's deck, a town's street,
   the drawn ground), the tree atlas's clear texels carry the foliage's colour (a canvas kept them black and the mipmaps darkened every card's
   edge), the views drawn into a target have 24-bit depth and a stencil, the road classes are a depth step apart where they cross, the
   runway's markings are offset, every grazing texture follows the level's anisotropy, the look (LOOKV) and its tone curve. The blocks live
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
  const sc = html.slice(html.indexOf('/* ---------- 3D scene'));
  ok(/y0 = Math\.max\(deckY\(x, z\), \(yf \+ yb\) \/ 2/.test(sc), 'the contact shadows under vehicles and soldiers lie on it');
  ok(/G = deckY, y0 = G\(x, z\)/.test(sc), 'the scorches of the explosions too');
  ok(/y0 = deckY\(c\.x, c\.z\)/.test(sc) && /P\.setY\(i, deckY\(c\.x \+ P\.getX\(i\)/.test(sc), 'and the strategic strike\'s craters, point by point');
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
  const sc = cut('function deckY(', '\nfunction holeInit');
  ok(!/roadEdge\(/.test(sc) && /deckEdge\(T, x, z\)/.test(sc), 'deckY reads the grid, not roadEdge');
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
  const v = (html.match(/const VUV = \{ frond: \[0, 1 - (\d+) \/ 512, \.5, 1\], leaf: \[\.5, 1 - \d+ \/ 512, 1, 1\], bark: \[0, 0, \.5, (\d+) \/ 512\]/) || []).slice(1).map(Number);
  ok(v.length === 2 && v[0] <= 440 && v[1] <= 60, 'the cards\' regions stand off the edge between the foliage and the bark strip (at 448): ' + v.join(', '));
  ok(/return \(VS\.atlas = aniso\(vegBleed\(g\.getImageData/.test(html), 'and the atlas the trees and their impostors read is that one');
}

console.log('-- depth: the target views, the roads where they cross, the runway --');
{
  const rts = [...html.matchAll(/(TH\.rt|WCAM\.rt) = new THREE\.WebGLRenderTarget\([^;]*\{([^}]*)\}/g)];
  ok(rts.length === 2 && rts.every(m => /depthBuffer: true, stencilBuffer: true/.test(m[2])), 'the thermal and the weapon camera\'s targets ask for a stencil, so 24-bit depth (three.js r128 gives a depth-only one 16 bits) and the trenches\' lid works there');
  ok(/if \(vnvMode\(\) !== 2\) \{ if \(TH\.rt && TH\.rt\.width > 1\) TH\.rt\.setSize\(1, 1\)/.test(html), 'out of thermal its picture is let go');
  const off = (html.match(/off: \[(-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\],/) || []).slice(1).map(Number);
  ok(off.length === 4 && off.every((o, i) => !i || off[i - 1] <= o - 1), 'each road class a whole depth step over the next where they cross: ' + off.join(', '));
  ok(/add\(vkGeo\(L\), mat\(AFL\.mark, \{ polygonOffset: true/.test(html), 'the runway\'s markings are offset over it');
}

console.log('-- anisotropy follows the level --');
{
  ok(!/anisotropy = 4/.test(html), 'no texture is fixed at 4');
  ok(/for \(const t of \[tex, ENV\.nrm, \.\.\.ANI\]\) if \(t\.anisotropy !== an\)/.test(html), 'the level sets it on the ground\'s colour and relief and every aniso() texture, sent again only when it changed');
  for (const [what, re] of [['the planes\' textures', /t\.flipY = false; t\.wrapS = t\.wrapT = THREE\.RepeatWrapping; aniso\(t\)/], ['the city atlas', /const t = aniso\(new THREE\.CanvasTexture\(cv\)\); t\.generateMipmaps = true/], ['the bushes', /t\.repeat\.set\(2, 2\); aniso\(t\)/]])
    ok(re.test(html), what + ' are registered');
}

console.log('-- the look (LOOKV) and its tone curve --');
{
  const a = html.indexOf('/* the look over every level (cf-texturas)'), b = html.indexOf('const ENVL = {');
  for (const [q, want] of [['', 2], ['?visual=0', 0], ['?visual=1', 1], ['?visual=2', 2], ['?visual=7', 2]]) {   // no ?visual=: the chosen look, C (2)
    const ctx = vm.createContext({ clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)), location: { search: q }, localStorage: { getItem: () => null } });
    vm.runInContext(html.slice(a, html.indexOf('\n', html.indexOf('try { const m = typeof location', a))) + '\n;globalThis.$ = s => eval(s);', ctx, { filename: 'look.js' });
    ok(ctx.$('LOOKV.k') === want, (q || 'no ?visual=') + ': look ' + want);
  }
  ok(a > 0 && a < b, 'the look sits in the graphics block');
  ok(/const rich = LOOKV\.k > 1 && GFX\.lv > 0;/.test(html) && /if \(rich\) head \+= 'float tpG\(/.test(html) && /if \(rich\) sh\.fragmentShader = sh\.fragmentShader/.test(html), 'the richer ground (6 more reads a pixel) not on Baixa, the level for weak cards; its program apart by level (env-terrain-<lv>)');
  ok(/new THREE\.MeshBasicMaterial\(\{ map: WCAM\.rt\.texture, depthTest: false, depthWrite: false, toneMapped: false \}\)/.test(html), 'the gun camera\'s inset is not toned twice (r128 tones a scene drawn into a target too)');
  ok(/vec3 CustomToneMapping\( vec3 color \) \{\n\tvec3 l = pow\( max\( color, 0\.0 \), vec3\( 2\.2 \) \) \* toneMappingExposure;/.test(html), 'the tone curve replaces three.js\'s empty CustomToneMapping');
  /* the curve in JS: black stays black, it rises everywhere, white rolls off below 1, the midtones open */
  const tm = c => { let l = Math.pow(c, 2.2); l = Math.min(1, (l * (2.51 * l + .03)) / (l * (2.43 * l + .59) + .14)); return Math.pow(l, 1 / 2.2); };
  let up = true; for (let c = .01; c <= 1.5; c += .01) if (tm(c) < tm(c - .01)) up = false;
  ok(tm(0) < .01 && up && tm(1) < 1 && tm(1.5) < 1 && tm(.5) > .5 && tm(.15) < .15, 'it rises from black, rolls off below 1 (1 to ' + tm(1).toFixed(2) + ', 1.5 to ' + tm(1.5).toFixed(2) + '), opens the midtones (.5 to ' + tm(.5).toFixed(2) + ') and deepens the shadows (.15 to ' + tm(.15).toFixed(2) + ')');
  ok(/renderer\.toneMapping = LOOKV\.k \? THREE\.CustomToneMapping : THREE\.NoToneMapping/.test(html), 'the renderer takes it with the look, before the first frame (envApply)');
  ok(/#include <tonemapping_fragment>\n\t#include <fog_fragment>/.test(cut('const ENV_WATER_F = `', '`;') || ''), 'the water is toned as the ground it meets');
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
      document: { body: { append: e => shown.push(e) }, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: () => { const e = { dataset: {}, style: {}, setAttribute() {}, append() {}, remove() { e.gone = true; }, addEventListener: (k, f) => tabs.push({ e, f }) }; return e; } },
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
  ok(/function camTex\(look\) \{\n  const N = 256, cv = document\.createElement\('canvas'\); cv\.width = cv\.height = N;\n  const g = cv\.getContext\('2d', \{ willReadFrequently: true \}\)/.test(html), 'the camouflage\'s canvas (256 x 256) kept off the video card: it does not come back blank after the fall');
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
  /* a program that does not compile while the context lives: the next world safer, the player told */
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'media']]), false); r3.ctx.S.banner = null;
  r3.ctx.console.error('THREE.WebGLProgram: shader error: 0 35715 false gl.getProgramInfoLog ERROR: 0:12: syntax error');
  let T2 = r3.timers.find(x => x.ms === 1500); ok(T2 && r3.ctx.$('GFX.lv') === 1, 'a shader error: looked at 1.5 s later (a dying context is gfxLost\'s)');
  T2.f(); ok(r3.ctx.$('GFX.lv') === 0 && /Gráficos reduzidos/.test(r3.ctx.$('S.banner.text')), 'it lived: the next world a level down, the player told: "' + r3.ctx.$('S.banner.sub') + '"');
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'media']]), false);
  r3.ctx.console.error('THREE.WebGLProgram: shader error: 0 35715 false gl.getProgramInfoLog'); r3.ctx.renderer.dead = true; r3.ev.webglcontextlost({ preventDefault() {} });
  T2 = r3.timers.find(x => x.ms === 1500); T2.f(); ok(r3.ctx.$('GFX.lv') === 0, 'it came with the context\'s loss: one drop only (gfxLost\'s), not two');
  /* a context the browser never gives back: a notice and a button, never a blank page */
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'media']]), false); r3.ev.webglcontextlost({ preventDefault() {} });
  const T = r3.timers[r3.timers.length - 1]; ok(T && T.ms === 4000 && !T.off && r3.shown.length === 0, 'lost: 4 s for the browser to give it back');
  T.f(); ok(r3.shown.length === 1 && r3.shown[0].id === 'gfxDead', 'not given back: a notice over the page with a button to load it again');
  r3.ev.webglcontextrestored(); ok(r3.shown[0].gone === true, 'given back after all: the notice goes');
  r3 = mk(new Map([['ceu-de-ferro-3d-graficos', 'media']]), false); r3.ev.webglcontextlost({ preventDefault() {} }); r3.ev.webglcontextrestored();
  ok(r3.timers[r3.timers.length - 1].off === true && r3.shown.length === 0, 'given back in time: no notice');
  const sh = cut('if (ENV.sh) {   // the shadow\'s box follows the camera', '\n    ENV.sh.target');
  ok(sh && /r = ENV\.shR, st = r \* 2 \/ 2048/.test(sh), 'the shadow\'s box follows the eye by the radius its world was built with, not the level picked for the next');
  ok(/if \(typeof boot === 'function'\) boot = \(g => \(\) => \{ g\(\); if \(renderer\) gfxLost\(renderer\.domElement\); \}\)\(boot\);/.test(html), 'the page\'s canvas is watched from boot');
  /* the page that cannot draw says why */
  const fb = cut('function buildHangarFallback(why) {', '\n}\n') + '\n}';
  const el = { classList: { add() {} }, textContent: '', disabled: false }, fctx = vm.createContext({ $: () => el });
  vm.runInContext(fb + '\n;globalThis.f = buildHangarFallback;', fctx);
  fctx.f('webgl'); const tw = el.textContent; fctx.f('three'); const tt = el.textContent;
  ok(/recusou o WebGL/.test(tw) && /brave:\/\/restart/.test(tw) && /chrome:\/\/gpu/.test(tw) && /three\.js\) não carregou/.test(tt), 'WebGL refused: restart the browser (brave://restart), look at brave://gpu; three.js not loaded: the internet or a blocker');
  ok(/buildHangarFallback\(typeof THREE === 'undefined' \? 'three' : 'webgl'\)/.test(html), 'boot tells the two apart');
}
done();
