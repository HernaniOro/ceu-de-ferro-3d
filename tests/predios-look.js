'use strict';
/* buildings coming down (cf-predios): what the eye sees of it lives in the 3D part of the page (BFX: the pieces that fall and settle, the
   rubble, the dust), which the harness does not load, so its pieces are run here in the harness's own context, beside the simulation they
   read. The simulation only marks what a late client is given (S.cbq), so that the view draws those walls with nothing falling; citySync
   tells the effects what changed from the state it last drew; a piece settles on the slab still standing under it, or on the rubble. */
const fs = require('fs'), vm = require('vm'), H = require('./harness'), { ok, done } = H;
const html = fs.readFileSync(H.PAGE, 'utf8');
console.log('page: ' + H.PAGE);
if (html.indexOf('function bfxFloor(') < 0) { console.log('no building effects: a page before them'); process.exit(0); }
const fn = head => { const a = html.indexOf(head); if (a < 0) throw new Error('not found: ' + head); const b = html.indexOf('\n}\n', a); return html.slice(a, b + 3); };
const obj = head => { const a = html.indexOf(head); if (a < 0) throw new Error('not found: ' + head); return html.slice(a, html.indexOf('\n};\n', a) + 4); };
const C = H.load({ seed: 3 }), $ = C.$;
const S = C.sandbox('ww2'), T = S.T, CITY = $('CITY');
const bldDown = $('bldDown'), bSet = $('bSet'), setObj = $('setObj');
const sl = (B, L, j, i) => B.oS + ((L - 1) * B.nz + j) * B.nx + i;
const near = t => T.houses.filter(o => o.B.t === t && o.B.nl >= 2).sort((a, b) => Math.hypot(a.x - T.towns[0].x, a.z - T.towns[0].z) - Math.hypot(b.x - T.towns[0].x, b.z - T.towns[0].z));

console.log('-- the simulation marks what a late client is given, and only that --');
{
  const [a, b] = near('row');
  ok(!!S.cbq && typeof S.cbq.has === 'function' && S.cbq.size === 0, 'a fresh match: nothing marked');
  bSet(a, 0, 2, null); ok(S.cbq.size === 0, 'a wall holed in the battle is not marked');
  bSet(a, 1, 2, null, true); ok(S.cbq.has(a.B.off + 1), 'a wall holed in the state a late client is given is (its element)');
  bldDown(a); ok(!S.cbq.has(-1 - (a.id - T.bid)), 'a building that comes down in the battle is not marked');
  bldDown(b, true); ok(S.cbq.has(-1 - (b.id - T.bid)) && S.cbq.has('o' + b.id), 'one that came down before the client joined is (the building, and its stage)');
  ok(S.os[a.id] === 2 && S.os[b.id] === 2 && a.B.down && b.B.down, 'and both are down all the same: the marks change nothing in the simulation');
}

console.log('-- citySync: what changed, from what the view last drew --');
{
  const calls = [], C2 = H.load({ seed: 3 }), S2 = C2.sandbox('ww2'), T2 = S2.T, [o] = T2.houses.filter(o => o.B.t === 'row' && o.B.nl >= 2);
  vm.runInContext('let gCity = null, camera = { position: { x: 0, y: 0, z: 0 } }; const CLOOK = { lod: 650 }; const cityRedo = () => {}, cityFlush = () => {}, bfxFrame = () => {};\n' +
    'const bfxEl = (o, g, was, now) => globalThis.$calls.push(["el", o.id, g, was, now]), bfxDown = (o, up) => globalThis.$calls.push(["down", o.id, up.length / 2, up.filter((e, i) => !(i & 1))]);\n' + fn('function citySync() {'), C2);
  C2.$calls = calls;
  vm.runInContext('gCity = { list: [], seen: S.cblog.length, st: S.cbs.slice() };', C2);
  const sync = C2.$('citySync'), B = o.B, bS = C2.$('bSet'), bD = C2.$('bldDown');
  bS(o, 0, 1, null); sync();
  ok(calls.length === 1 && calls[0][0] === 'el' && calls[0][3] === 0 && calls[0][4] === 1, 'a wall cracked: told once, from whole to cracked (' + JSON.stringify(calls) + ')');
  calls.length = 0; bS(o, 0, 3, null); bS(o, 2, 1, null, true); sync();
  ok(calls.length === 1 && calls[0][3] === 1 && calls[0][4] === 3, 'then gone: from cracked; a wall a late client is given changes with nothing told');
  calls.length = 0; bD(o); sync();
  const up = calls.length === 1 && calls[0][0] === 'down' ? calls[0][3] : [];
  ok(calls.length === 1 && calls[0][0] === 'down' && !up.includes(0) && up.includes(2), 'the building comes down: told once, without the wall already gone, with the one a late client was given cracked (' + JSON.stringify(up.slice(0, 6)) + ')');
  const [p] = T2.houses.filter(q => q !== o && q.B.t === 'house'); calls.length = 0; bD(p, true); sync();
  ok(!calls.length && C2.$('gCity').st[p.B.off] === 3, 'one a late client is given comes down with nothing told, and the view keeps its state');
}

console.log('-- where a piece settles --');
{
  vm.runInContext('const gndY = (x, z) => hgt(x, z);\n' + obj('const BFX = {') + fn('function bfxFloor(') + fn('function bfxExt('), C);
  const bfxFloor = $('bfxFloor'), bfxExt = $('bfxExt'), [o] = near('block').filter(o => o.B.nl >= 3 && S.os[o.id] < 2), B = o.B, P = $('bWorld')(o, B.bw * 1.5, 0, B.bd * .5, {});
  const y1 = o.y + B.sh + .04, y2 = o.y + 2 * B.sh + .04;
  ok(Math.abs(bfxFloor(o, P.x, o.y + B.sh * 2.5, P.z) - y2) < 1e-6, 'over the second floor: on it');
  bSet(o, sl(B, 2, 0, 1), 3, null);
  ok(Math.abs(bfxFloor(o, P.x, o.y + B.sh * 2.5, P.z) - y1) < 1e-6, 'that slab gone: on the one under it');
  bSet(o, sl(B, 1, 0, 1), 3, null);
  const r = B.oR + 0 * B.nx + 1, fl = bfxFloor(o, P.x, o.y + B.sh * 2.5, P.z);
  ok(Math.abs(fl - (o.y + CITY.rub[S.cbs[B.off + r]] * .9)) < 1e-6, 'both gone: on its rubble, as high as the rubble drawn there (' + fl.toFixed(2) + ' m, the footing at ' + o.y.toFixed(2) + ')');
  const out = $('bWorld')(o, -6, 0, B.bd * .5, {});
  ok(Math.abs(bfxFloor(o, out.x, o.y + 3, out.z) - $('hgt')(out.x, out.z)) < 1e-6, 'out of its footprint: the ground');
  const q = { x: 0, y: 0, z: 0, w: 1 }, h = Math.SQRT1_2;
  ok(Math.abs(bfxExt(q, 2, 3, 4) - 1.5) < 1e-9 && Math.abs(bfxExt({ x: 0, y: 0, z: h, w: h }, 2, 3, 4) - 1) < 1e-9, 'a box lies on its lowest corner: half its height upright, half its width on its side');
}
console.log('-- a building that comes down: fewer pieces on Baixa, one boom however many fall --');
{
  /* the pieces made and the booms played, with the scene's objects reduced to what they record */
  const Q = 'function () { this.x = 0; this.y = 0; this.z = 0; this.w = 1; } Q.prototype.copy = Q.prototype.set = Q.prototype.setFromAxisAngle = Q.prototype.multiply = function () { return this; };';
  vm.runInContext('function Q' + Q.slice(8) + '\nconst THREE = { Quaternion: Q, Vector3: function () { this.set = () => this; } }, camera = { position: { x: 0, y: 0, z: 0 } }, CLOOK = { part: 0 }, gCity = null, XFX = { near: 0 };\n' +
    'let gBfx = null; const booms = [], bxp = () => {}; fx.boom = (r, d) => booms.push([r, d]);\n' +
    ['function bfxPiece(', 'function bfxCol(', 'function bfxChunks(', 'function bfxDown(', 'function bfxDust(', 'function bfxRedrop(', 'function bfxFrame('].map(fn).join('') +
    '\nglobalThis.$bfx = lv => { const ps = []; for (let i = 0; i < 2000; i++) ps.push({ on: 0, i, q: new Q(), qt: new Q(), w: { set() {} }, c: { set() {}, getHex: () => 0 } }); gBfx = { lv, ps, pi: 0, made: 0, nd: 0, np: 0, dusts: 0, bt: -1e9, falls: [], own: new Map(), t: S.t, Y: {}, P: { setColorAt() {}, setMatrixAt() {}, instanceColor: {}, instanceMatrix: {} }, R: { instanceMatrix: {} }, M: { compose() {} }, v: { set() {} }, s: { set() {} } }; return gBfx; };\nglobalThis.$booms = booms;', C);
  const big = near('block').filter(o => o.B.nl >= 3 && S.os[o.id] < 2).slice(-1)[0], B = big.B;
  const made = lv => { const G = C.$bfx(lv), up = [], c = $('camera').position; for (let e = 0; e < B.oR; e++) if (B.kd[e]) up.push(e, 0); c.x = big.x + 30; c.z = big.z; $('bfxDown')(big, up); return G.made; };
  const lo = made(0), hi = made(2);
  ok(lo > 20 && lo <= 120, 'Baixa: a block of flats comes down in at most 120 pieces in its frame (' + lo + ')');
  ok(hi > lo * 2, 'Alta: the same block in many more, finer pieces (' + hi + ')');
  const G = C.$bfx(2), bfxDust = $('bfxDust'), frame = $('bfxFrame'); C.$booms.length = 0;
  for (let k = 0; k < 30; k++) bfxDust(null, big.x + 40 + k * 20, big.y, big.z, 6, 12, 0, 40 + k * 20, 1000);
  S.t += .05; frame();
  ok(C.$booms.length === 1 && Math.abs(C.$booms[0][1] - 10) < 1e-6, 'thirty that land in the same frame (a town under a nuke): one boom, the nearest, 10 m from the eye (' + JSON.stringify(C.$booms) + ')');
  for (let k = 0; k < 30; k++) bfxDust(null, big.x + 40, big.y, big.z, 6, 12, 0, 40, 1000);
  S.t += .05; frame(); S.t += .05; frame();
  ok(C.$booms.length === 1, 'and the ones that land right after it are not heard over it (' + C.$booms.length + ')');
  S.t += 1; bfxDust(null, big.x, big.y, big.z, 6, 12, 0, 40, 1000); S.t += .05; frame();
  ok(C.$booms.length === 2 && G.falls.length > 0, 'one that falls a moment later is (' + C.$booms.length + ')');
  S.t += 1; S.nukes = [{ x: big.x - 1500, y: big.y, z: big.z, t: S.t - 1 }];
  bfxDust(null, big.x + 40, big.y, big.z, 6, 12, 0, 10, 1000); S.t += .05; frame();
  ok(C.$booms.length === 2, 'but none for one a nuke\'s shock front has just brought down: the burst\'s rumble is the sound (' + C.$booms.length + ')');
  S.t += 60; bfxDust(null, big.x + 40, big.y, big.z, 6, 12, 0, 10, 1000); S.t += .05; frame(); S.nukes = null;
  ok(C.$booms.length === 3, 'one that falls there a minute after the burst is heard again (' + C.$booms.length + ')');
  vm.runInContext(fn('function bfxObj('), C);
  const bfxObj = $('bfxObj'), hg = T.objs.find(o => o.K && o.K.ruin && !o.B && !o.sb && !o.es && S.os[o.id] < 2), cp = $('camera').position;
  cp.x = hg.x + 30; cp.z = hg.z;
  const G2 = C.$bfx(2); G2.dn = new WeakSet(); S.cbq.clear();
  setObj(hg, 1); setObj(hg, 2); const f0 = G2.falls.length, m0 = G2.made;
  bfxObj(hg); const m1 = G2.made; bfxObj(hg);
  ok(G2.falls.length === f0 + 1 && m1 > m0 && G2.made === m1, 'a ' + hg.k + ' hit twice before the view looks (two entries, both at stage 2): it comes down once (' + (G2.falls.length - f0) + ' falls, ' + (m1 - m0) + ' then ' + (G2.made - m1) + ' pieces)');
  setObj(hg, 0); bfxObj(hg); setObj(hg, 2); bfxObj(hg);
  ok(G2.falls.length === f0 + 2, 'repaired and brought down again: it comes down again (' + (G2.falls.length - f0) + ' falls)');
}
console.log('-- the city sheet outlives the video card dying --');
{
  /* a canvas that writes down what is drawn on it: the sheet painted again after its context came back is the same sheet, and the texture
     is sent to the card again */
  const mk = () => {
    const log = [], on = {}, grad = { addColorStop: (...a) => log.push(['stop', ...a]) };
    const g = new Proxy({}, {
      get: (t, k) => k in t ? t[k] : (/^create/.test(k) ? (...a) => (log.push([k, ...a]), grad) : (...a) => { log.push([k, ...a]); return { width: 10 }; }),
      set: (t, k, v) => { if (typeof v !== 'function') log.push(['=' + String(k), v]); t[k] = v; return true; }
    });
    const cv = { opts: null, log, on, getContext(kind, o) { this.opts = o; return g; }, addEventListener(e, f) { on[e] = f; },
      set width(v) { log.length = 0; this.w = v; }, get width() { return this.w; }, height: 0 };   // a canvas sized again is cleared
    return cv;
  };
  const cv = mk(), C3 = { document: { createElement: () => cv }, Math, THREE: { CanvasTexture: function (c) { this.image = c; this.version = 1; Object.defineProperty(this, 'needsUpdate', { set: () => this.version++ }); }, LinearMipmapLinearFilter: 1008 } };
  vm.createContext(C3);
  vm.runInContext('const CITY = ' + JSON.stringify({ gap: CITY.gap }) + ', TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));\n' + html.slice(html.indexOf('const CLOOK = {'), html.indexOf(' };\n', html.indexOf('const CLOOK = {')) + 4) + html.slice(html.indexOf('let cityTexC = null;'), html.indexOf('\n}\n', html.indexOf('function cityTex(')) + 3) + '\nglobalThis.cityTex = cityTex;', C3);
  const t = C3.cityTex(), first = JSON.stringify(cv.log);
  ok(cv.opts && cv.opts.willReadFrequently === true, 'its canvas is kept in the processor\'s memory, where the card dying cannot clear it');
  ok(cv.log.length > 500 && C3.cityTex() === t, 'painted once (' + cv.log.length + ' strokes), then the same texture every world');
  cv.log.length = 0; const v = t.version;
  ok(typeof cv.on.contextrestored === 'function', 'it listens for its canvas given back');
  cv.on.contextrestored();
  ok(JSON.stringify(cv.log) === first && t.version > v, 'given back blank, it is painted again stroke for stroke and sent to the card again');
}
console.log('-- the drawing given back in the middle of a match: the city made again --');
{
  /* a scene that keeps its children, meshes that say when they are let go, and a city that cityScene makes: what the context given back
     leaves is the new city, the street that was dressed, a sheet painted again and the maps drawn again */
  const warned = [], C4 = { console: { log: console.log, warn: (...a) => warned.push(a.map(String).join(' ')), error: (...a) => warned.push(a.map(String).join(' ')) }, Math, Set };
  vm.createContext(C4);
  vm.runInContext(`
    const log = [];
    const mesh = (name, road) => ({ name, isMesh: true, parent: null, traverse(f) { f(this); }, userData: road ? { road: -1 } : {}, geometry: { dispose() { log.push('geo ' + name); } }, material: { dispose() { log.push('mat ' + name); } } });
    const scene = { children: [], add(...m) { for (const o of m) { o.parent = scene; this.children.push(o); } }, remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; }, traverse(f) { f(this); const c = this.children; for (let i = 0, l = c.length; i < l; i++) c[i].traverse(f); } };   // as three.js r128 walks: the children read as it goes, their number taken once
    let n = 0, gCity = null, gBfx = null, mapCv = 'old map', mapBig = 'old big', made = 0, painted = 0;
    const GV = { img: 'old general' }, S = { T: { houses: [1] } }, renderer = { domElement: { on: {}, addEventListener(e, f) { this.on[e] = f; } } };
    const mapImg = w => 'map ' + w;
    let cityTexC = { image: 'sheet', version: 1, set needsUpdate(v) { this.version++; } };
    const cityTex = cv => { if (cv) painted++; return cityTexC; };
    function cityScene() {
      made++; const k = ++n, sh = mesh('shell' + k), ins = mesh('inside' + k), st = mesh('street' + k, true);
      scene.add(sh, ins, st); const P = mesh('fall' + k), R = mesh('rubble' + k); P.material = R.material = { dispose() { log.push('mat pieces' + k); } }; scene.add(P, R);
      gCity = { list: [[{ mesh: sh }, { mesh: ins }]], mat: { dispose() { log.push('mat city' + k); } } }; gBfx = { P, R };
    }
    let boot = () => log.push('booted');
  ` + html.slice(html.indexOf('function buildMap() {'), html.indexOf('\n', html.indexOf('function buildMap() {')) + 1) + html.slice(html.indexOf('function cityRestore() {'), html.indexOf("/* a particle of the bursts' pool (XFX)")) + `
    globalThis.T = { log, scene, get gCity() { return gCity; }, get made() { return made; }, get painted() { return painted; }, get maps() { return [mapCv, mapBig, GV.img]; }, sheet: () => cityTexC.version, cityRestore, boot: () => boot(), renderer };
  `, C4);
  const X = C4.T;
  ok(X.cityRestore() === false && X.made === 0, 'no city yet (the hangar before its first world): nothing made');
  X.boot();
  X.log.length = 0;
  vm.runInContext('cityScene();', C4);
  const before = X.scene.children.map(o => o.name).join(','), v = X.sheet();
  ok(typeof X.renderer.domElement.on.webglcontextrestored === 'function', 'once booted, the page listens for its drawing given back');
  X.renderer.domElement.on.webglcontextrestored();
  const now = X.scene.children.map(o => o.name).sort().join(',');
  ok(X.made === 2 && now === 'fall2,inside2,rubble2,shell2,street1', 'given back: the city made again, and the street that was dressed kept (' + before + ' -> ' + now + ')');
  ok(['geo shell1', 'geo inside1', 'geo fall1', 'geo rubble1', 'mat pieces1', 'mat city1', 'geo street2', 'mat street2'].every(s => X.log.includes(s)) && !X.log.includes('geo street1'), 'what was made before is let go, the old street\'s geometry kept (' + X.log.join(', ') + ')');
  ok(X.painted === 1 && X.sheet() > v, 'the sheet is painted again and sent to the card again');
  ok(!warned.length, 'and it all went through: nothing failed on the way (' + (warned.join('; ') || 'no warning') + ')');
  ok(X.maps[0] === 'map 220' && X.maps[1] === null && X.maps[2] === null, 'the minimap drawn again, the big map and the general\'s left to be drawn when next shown');
}
done();
