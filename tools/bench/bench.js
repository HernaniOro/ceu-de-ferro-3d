#!/usr/bin/env node
/* The frame-rate bench (cf-desempenho): opens the page in a headless Chrome over the DevTools protocol, sets up one scene at a time (an open
   field from a tank, a town from a tank, flying at altitude, and an AI × AI battle well under way), lets it settle and then measures the frames:
   the average FPS and the 1% lows, the frame time, the JavaScript time of each frame and how it splits (the simulation, the scene, the render
   calls, the HUD), and the draw calls and triangles of every render the frame made.

     node tools/bench/bench.js [--url http://127.0.0.1:8080/] [--scenes field,town,air,battle] [--gfx 0|1|2] [--secs 15] [--warm 6]
                               [--chrome /usr/bin/google-chrome] [--gpu] [--headed] [--chrome-args "<flags>"] [--size 1280x720]
                               [--json out.json] [--shots <prefix>] [--nodraw]       BREAKDOWN=1 prints the draw calls by group

   It needs the server running (npm start). Without --gpu Chrome draws in software (SwiftShader): the GPU side is then much slower than on a
   real card (and a software GPU is heavy on a shared machine: bench where there is a card), so read the FPS as a comparison between two versions on the same machine, and the draw calls, the triangles and the JavaScript
   time as they are. --nodraw drops every draw call, so the frames measure the CPU side alone (what the page and three.js do to send a
   frame) at full speed even in software. --gpu asks Chrome for the machine's video card. The page is the one the server sends, so a bench of another version is a
   server started from that version's folder. */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const URL0 = arg('url', 'http://127.0.0.1:8080/'), SCENES = String(arg('scenes', 'field,town,air,battle')).split(','), GFXL = +arg('gfx', 1);
const SECS = +arg('secs', 15), WARM = +arg('warm', 6), CHROME = arg('chrome', '/usr/bin/google-chrome'), GPU = !!arg('gpu', false);
const [W, H] = String(arg('size', '1280x720')).split('x').map(Number), OUT = arg('json', ''), NODRAW = !!arg('nodraw', false), HEADED = !!arg('headed', false);
const XARGS = String(arg('chrome-args', process.env.BENCH_CHROME_ARGS || '')).split(/\s+/).filter(Boolean), SHOT = arg('shots', process.env.SHOT || '');
const PORT = 9300 + Math.floor(Math.random() * 500);

/* the page's side: one scene set up, settled and measured; everything it touches is the page's own globals */
const PAGE = String.raw`
window.__bench = async (scene, gfx, secs, warm, nodraw) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 600 && !ready; i++) await sleep(100);
  if (!ready) return { err: 'page not ready' };
  if (GFX.lv !== gfx) { GFX.lv = gfx; GFX.saved = true; }
  try { genOpen(false); } catch (e) {}
  const pick = (ok) => { let best = null; for (let i = 0; i < 4000; i++) { const x = Math.random() * S.W, z = (Math.random() * 2 - 1) * S.HW * .8; const s = ok(x, z); if (s > (best ? best.s : -1)) best = { x, z, s }; } return best; };
  const far = (x, z) => { let d = 1e9; for (const w of S.T.towns) d = Math.min(d, Math.hypot(w.x - x, w.z - z)); for (const b of S.T.bases || []) d = Math.min(d, Math.hypot(b.x - x, b.z - z)); return d; };
  const put = (P, x, z, up) => { P.x = x; P.z = z; P.y = hgt(x, z) + (up || 0); if (P.vx !== undefined) { P.vx = P.vy = P.vz = 0; } };
  Math.random = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);   // the same scene every run
  if (scene === 'battle') {
    startWatch();
    for (let i = 0; i < 30 * 150; i++) step(1 / 30);   // two and a half minutes of battle first
    genOpen(false);
  } else {
    const cls = scene === 'air' ? 'plane' : 'tank', id = sel.modern[cls];
    newState('modern', id, { cls, len: matchLen, sky: skyPre, wx: wxPre, N: 2 });
    for (let i = 0; i < 30 * 60; i++) step(1 / 30);   // a minute of battle around
    buildWorld(); playMode = 'play'; paused = false; overShown = false; hangar.hidden = true;
    const P = S.my;
    if (scene === 'field') { const p = pick((x, z) => hgt(x, z) > (S.T.WL || 0) + 4 ? Math.min(far(x, z), 2500) : -1); put(P, p.x, p.z); }
    if (scene === 'town') { const w = S.T.towns[0]; put(P, w.x + 12, w.z + 12); }
    if (scene === 'air') { const p = pick((x, z) => Math.min(far(x, z), 1500)); put(P, p.x, p.z, 1500); }
    if (P.f && scene !== 'air') { P.f.x = 1; P.f.y = 0; P.f.z = 0; }
  }
  if (nodraw) {   // the CPU side only: every draw call is dropped (the state, the uniforms and the buffers still go to the driver), so frames do not wait for a software GPU
    const gl = renderer.getContext(), nop = () => {};
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) if (gl[k]) gl[k] = nop;
    const ext = gl.getExtension && gl.getExtension('ANGLE_instanced_arrays'); if (ext) { ext.drawArraysInstancedANGLE = nop; ext.drawElementsInstancedANGLE = nop; }
  }
  await sleep(warm * 1000);
  /* the measuring: each frame's wall time (from requestAnimationFrame), its JavaScript time, and what each render drew */
  const R = renderer, info = R.info, rec = [], parts = { step: 0, sync: 0, render: 0, hud: 0 }, cur = { calls: 0, tris: 0, step: 0, sync: 0, render: 0, hud: 0, ns: 0 };
  info.autoReset = false;
  const o = { frame, step, syncScene, render3d, drawHud };
  const tm = (f, k) => function () { const t = performance.now(); if (k === 'step') cur.ns++; try { return f.apply(this, arguments); } finally { cur[k] += performance.now() - t; } };
  step = tm(o.step, 'step'); syncScene = tm(o.syncScene, 'sync'); render3d = tm(o.render3d, 'render'); drawHud = tm(o.drawHud, 'hud');
  let last = 0;
  frame = function (now) {
    info.reset(); cur.step = cur.sync = cur.render = cur.hud = cur.ns = 0;
    const t = performance.now(); o.frame(now); const js = performance.now() - t;
    if (last) rec.push({ dt: now - last, js, calls: info.render.calls, tris: info.render.triangles, step: cur.step, ns: cur.ns, sync: cur.sync, render: cur.render, hud: cur.hud });
    last = now;
  };
  /* the page's frame asked for the next one with the old function: let it run once more, then ours is the one asked for */
  await sleep(secs * 1000);
  frame = o.frame; step = o.step; syncScene = o.syncScene; render3d = o.render3d; drawHud = o.drawHud; info.autoReset = true;
  const n = rec.length; if (!n) return { err: 'no frames' };
  /* what one frame draws, by the scene's top-level groups (named after the page's globals when one holds the group): draw calls and triangles,
     the shadow pass apart */
  const names = new Map(), cand = ['gUnits', 'gPlanes', 'gWrecks', 'gDr', 'gMen', 'gSup', 'gEco', 'gDebris', 'gBombs', 'gMissiles', 'gFlares', 'gGhost', 'gCity', 'gHelis', 'gForts', 'tracers', 'sparks', 'skyDome', 'gPara', 'gCiv', 'gVeg'];
  for (const k of cand) { try { const v = eval(k); if (v && v.isObject3D) names.set(v, k); } catch (e) {} }
  try { for (const k in wo) { const v = wo[k]; if (v && v.isObject3D) names.set(v, 'wo.' + k); else if (Array.isArray(v)) v.forEach((x, i) => { if (x && x.isObject3D && !names.has(x)) names.set(x, 'wo.' + k + '[' + i + ']'); }); } } catch (e) {}
  try { for (const k in ENV) { const v = ENV[k]; if (v && v.isObject3D) names.set(v, 'ENV.' + k); } } catch (e) {}
  const top = o => { let q = o; while (q) { if (names.has(q)) return names.get(q); if (!q.parent || q.parent === scene) break; q = q.parent; } const m = o.material || {}; return (q === o ? '' : (q.type || '?') + '>') + o.type + ':' + (m.type || '') + (o.geometry && o.geometry.type ? ':' + o.geometry.type : '') + (o.name ? ':' + o.name : ''); };
  const bd = new Map(), rbd = R.renderBufferDirect;
  R.renderBufferDirect = function (camera, sc, g, mt, ob, grp) {
    const k = (mt && (mt.isMeshDepthMaterial || mt.isMeshDistanceMaterial) ? 'shadow:' : '') + top(ob), e = bd.get(k) || { calls: 0, tris: 0, inst: 0 };
    const cnt = grp ? grp.count : g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0, ic = ob.isInstancedMesh ? ob.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
    e.calls++; e.tris += (ob.isMesh ? cnt / 3 : 0) * (ic === Infinity ? 1 : ic); e.inst += ic === Infinity ? 1 : ic; bd.set(k, e);
    return rbd.apply(this, arguments);
  };
  await sleep(300); R.renderBufferDirect = rbd;
  /* the scene graph: how many objects, how many three.js recomposes each frame (matrixAutoUpdate), and what updateMatrixWorld costs alone */
  const sg = { objs: 0, meshes: 0, visMeshes: 0, auto: 0, inst: 0 };
  scene.traverse(o => { sg.objs++; if (o.matrixAutoUpdate) sg.auto++; if (o.isMesh || o.isPoints || o.isLine) { sg.meshes++; let v = true, q = o; while (q) { if (!q.visible) { v = false; break; } q = q.parent; } if (v) sg.visMeshes++; } if (o.isInstancedMesh) sg.inst++; });
  { const t = performance.now(); for (let i = 0; i < 10; i++) scene.updateMatrixWorld(); sg.umwMs = +((performance.now() - t) / 10).toFixed(2); }
  /* the GPU's time a frame (EXT_disjoint_timer_query_webgl2, on a real card), and what each of the heaviest groups costs it: hidden for a while */
  const gl = R.getContext(), tq = gl.getExtension && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let gpu = null, gpuBy = null;
  if (tq && gl.createQuery) {
    const gpuFor = async ms => { const qs = [], o3 = render3d; let busy = false;
      render3d = function () { if (busy) return o3.apply(this, arguments); const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); busy = true; try { return o3.apply(this, arguments); } finally { busy = false; gl.endQuery(tq.TIME_ELAPSED_EXT); qs.push(q); } };
      await sleep(ms); render3d = o3; await sleep(300);
      const v = []; for (const q of qs) { if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(tq.GPU_DISJOINT_EXT)) v.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
      v.sort((a, b) => a - b); return v.length ? { ms: v.reduce((a, b) => a + b, 0) / v.length, p99: v[Math.floor(v.length * .99)], n: v.length } : null; };
    gpu = await gpuFor(3000);
    if (gpu) {
      gpuBy = [];
      const heavy = [...bd].filter(([k]) => !k.startsWith('shadow:')).sort((a, b) => b[1].tris - a[1].tris).slice(0, 10).map(([k]) => k);
      const objs = new Map(); for (const c of scene.children) { const k = top(c.isMesh || c.isPoints || c.isLine ? c : (c.children[0] || c)); if (heavy.includes(names.get(c) || k)) objs.set(c, names.get(c) || k); }
      for (const [c, k] of objs) { const v = c.visible; c.visible = false; const g2 = await gpuFor(1200); c.visible = v; if (g2) gpuBy.push([k, +(gpu.ms - g2.ms).toFixed(2)]); }
    }
  }
  const dts = rec.map(r => r.dt).sort((a, b) => a - b), tot = dts.reduce((a, b) => a + b, 0), worst = dts.slice(Math.floor(n * .99));
  const avg = k => rec.reduce((a, r) => a + r[k], 0) / n, p = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
  const js = rec.map(r => r.js).sort((a, b) => a - b);
  return { scene, gfx, frames: n, fps: 1000 * n / tot, low1: 1000 / (worst.reduce((a, b) => a + b, 0) / worst.length), ft: tot / n, ftP99: p(dts, .99),
    js: avg('js'), jsP99: p(js, .99), step: avg('step'), steps: avg('ns'), perStep: rec.reduce((a, r) => a + r.step, 0) / Math.max(1, rec.reduce((a, r) => a + r.ns, 0)), sync: avg('sync'), render: avg('render'), hud: avg('hud'), calls: avg('calls'), tris: avg('tris'),
    units: S.units ? S.units.length : 0, men: S.men ? S.men.length : 0, geos: info.memory.geometries, texs: info.memory.textures, progs: (info.programs || []).length,
    heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0, gpu, gpuBy, sg,
    groups: [...bd].sort((a, b) => b[1].calls - a[1].calls).map(([k, e]) => [k, e.calls, Math.round(e.tris), e.inst]) };
};`;

function cdp(ws) {
  let id = 0; const pend = new Map(), ev = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const { res, rej } = pend.get(d.id); pend.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); } else ev.push(d); };
  return { send: (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); }), ev };
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-bench-'));
  const flags = [...(HEADED ? [] : ['--headless=new']), '--remote-debugging-port=' + PORT, '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--window-size=' + W + ',' + H, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--enable-precise-memory-info', ...(XARGS.length ? XARGS : GPU ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=default'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'];
  const ch = spawn(CHROME, flags, { stdio: 'ignore' });
  const done = c => { try { ch.kill('SIGKILL'); } catch (e) {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} process.exit(c); };
  let tgt = null;
  for (let i = 0; i < 100 && !tgt; i++) { await new Promise(r => setTimeout(r, 200)); try { const l = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); tgt = l.find(t => t.type === 'page'); } catch (e) {} }
  if (!tgt) { console.error('chrome did not start'); done(1); }
  const ws = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  const c = cdp(ws);
  await c.send('Runtime.enable'); await c.send('Page.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'localStorage.setItem("ceu-de-ferro-3d-graficos", ' + JSON.stringify(['baixa', 'media', 'alta'][GFXL]) + ');' });
  const out = [];
  for (const sc of SCENES) {
    await c.send('Page.navigate', { url: URL0 });
    await new Promise(r => setTimeout(r, 3000));
    await c.send('Runtime.evaluate', { expression: PAGE });
    const r = await c.send('Runtime.evaluate', { expression: '__bench(' + JSON.stringify(sc) + ',' + GFXL + ',' + SECS + ',' + WARM + ',' + NODRAW + ')', awaitPromise: true, returnByValue: true, timeout: 600000 });
    const v = r.result.value || { scene: sc, err: (r.exceptionDetails && (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)) || 'no result' };
    if (SHOT) { const s = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(SHOT + '-' + sc + '.png', Buffer.from(s.data, 'base64')); }
    out.push(v);
    const f = (x, d = 1) => x === undefined ? '-' : (+x).toFixed(d);
    console.log(v.err ? sc + ' ERROR ' + v.err : [sc.padEnd(7), 'fps ' + f(v.fps), '1%low ' + f(v.low1), 'ft ' + f(v.ft) + 'ms', 'js ' + f(v.js) + 'ms (step ' + f(v.step) + ' = ' + f(v.steps, 2) + 'x' + f(v.perStep) + ' sync ' + f(v.sync) + ' render ' + f(v.render) + ' hud ' + f(v.hud) + ')',
      'calls ' + f(v.calls, 0), 'tris ' + f(v.tris / 1000, 0) + 'k', 'gpu ' + (v.gpu ? f(v.gpu.ms, 2) + 'ms (p99 ' + f(v.gpu.p99, 1) + ')' : '-'), 'units ' + v.units, 'men ' + v.men, 'heap ' + v.heap + 'MB'].join('  '));
    if (!v.err && process.env.BREAKDOWN) { console.log('    scene graph: ' + JSON.stringify(v.sg)); for (const g of v.groups.slice(0, 25)) console.log('    ' + String(g[1]).padStart(4) + ' calls ' + String(Math.round(g[2] / 1000)).padStart(6) + 'k tris  ' + g[0]); if (v.gpuBy) console.log('    gpu ms by group: ' + v.gpuBy.map(([k, d]) => k + ' ' + d).join(', ')); }
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  done(0);
})().catch(e => { console.error(e); process.exit(1); });
