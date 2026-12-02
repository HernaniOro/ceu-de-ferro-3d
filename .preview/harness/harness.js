#!/usr/bin/env node
'use strict';
/* Céu de Ferro 3D: screenshots and FPS of explosions in a live solo match, through chrome-devtools-axi.
   node harness.js <worktree> <outdir> [scene ...]     scenes: field town shots battle (default: all, in that order; battle last, its smoke would show in the shots)
   env: PORT (default: a free one in 18950-18999), GFX (baixa|media|alta, default media), VW/VH (1280x720), FPS_SECS (8),
        ERA (modern), MODEL (blueRifle), SEED (1), BOOM (explode|blastFx), TIMES (0.05,0.3,1,3,6), RADII (4,10,20,40,90),
        BENCH_N (12 synthetic frames a scene), BENCH_ADV (0.5 game s between them), RAF=0 skips the requestAnimationFrame window,
        KEEP=1 leaves the browser session open, STY (cine|real|leve: the explosions' look, XSTY), CHROME_DEVTOOLS_AXI_SESSION (cfexpl) / CHROME_DEVTOOLS_AXI_PORT (9311) */
const fs = require('fs'), path = require('path'), net = require('net'), http = require('http'), { spawn, execFileSync } = require('child_process');

const [wt, outArg, ...sceneArgs] = process.argv.slice(2);
if (!wt || !outArg) { console.error('usage: harness.js <worktree> <outdir> [field|town|battle|shots ...]'); process.exit(2); }
const WT = path.resolve(wt), OUT = path.resolve(outArg), PAGE = path.join(WT, 'Céu de Ferro 3D.html');
if (!fs.existsSync(PAGE) || !fs.existsSync(path.join(WT, 'server.js'))) { console.error('no page or server.js in ' + WT); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const SCENES = sceneArgs.length ? sceneArgs : ['field', 'town', 'shots', 'battle'];   // battle last: its mushrooms (r 90, ~130 s) would stand behind the shots
const E = process.env, VW = +E.VW || 1280, VH = +E.VH || 720, FPS_SECS = +E.FPS_SECS || 8, GFX = E.GFX || 'media', SEED = +E.SEED || 1;
const TIMES = (E.TIMES || '0.05,0.3,1,3,6').split(',').map(Number), RADII = (E.RADII || '4,10,20,40,90').split(',').map(Number);
const BENCH_N = +E.BENCH_N || 12, BENCH_ADV = +E.BENCH_ADV || .5, RAF = E.RAF !== '0';
const BOOM = E.BOOM || 'explode', ERA = E.ERA || 'modern', MODEL = E.MODEL || 'blueRifle';
/* the fixed camera per radius: m from the burst, m over the ground, and the height looked at */
const CAMD = { 4: 60, 10: 80, 20: 110, 40: 150, 90: 350 };
const camFor = r => ({ d: CAMD[r] || Math.max(60, r * 4), h: 6, ty: Math.min(r * .5, 45) });

const AXENV = Object.assign({}, E, {
  CHROME_DEVTOOLS_AXI_SESSION: E.CHROME_DEVTOOLS_AXI_SESSION || 'cfexpl',
  CHROME_DEVTOOLS_AXI_PORT: E.CHROME_DEVTOOLS_AXI_PORT || '9311',
  CHROME_DEVTOOLS_AXI_CHROME_ARGS: E.CHROME_DEVTOOLS_AXI_CHROME_ARGS || '--ignore-gpu-blocklist --enable-gpu',   // a real GPU (bartolomeu); never on saomiguel
  CHROME_DEVTOOLS_AXI_BRIDGE_TIMEOUT_MS: E.CHROME_DEVTOOLS_AXI_BRIDGE_TIMEOUT_MS || '60000'
});
const log = (...a) => console.error('[' + new Date().toISOString().slice(11, 19) + ']', ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function axi(...args) {
  try { return execFileSync('chrome-devtools-axi', args, { env: AXENV, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { throw new Error('chrome-devtools-axi ' + args[0] + ' ' + String(args[1] || '').slice(0, 80) + ' failed: ' + String(e.stdout || '').slice(0, 600) + ' ' + String(e.stderr || '').slice(0, 600)); }
}
/* eval in the page; the CLI prints `result: "<json string>"`; the function's value comes back JSON-decoded */
function ev(js) {
  const o = axi('eval', js), m = o.match(/^result: (.*)$/m);
  if (!m) throw new Error('eval: ' + o.slice(0, 400));
  let v = JSON.parse(m[1]);
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) {} }
  return v;
}
const evq = js => { try { return ev(js); } catch (e) { return undefined; } };
function shot(name) { const f = path.join(OUT, name); axi('screenshot', f); return f; }

async function freePort() {
  if (E.PORT) return +E.PORT;
  for (let p = 18950; p <= 18999; p++) {
    const ok = await new Promise(res => { const s = net.createServer(); s.once('error', () => res(false)); s.listen(p, '127.0.0.1', () => s.close(() => res(true))); });
    if (ok) return p;
  }
  throw new Error('no free port in 18950-18999');
}
const get = url => new Promise(res => { const q = http.get(url, r => { r.resume(); res(r.statusCode); }); q.on('error', () => res(0)); q.setTimeout(3000, () => { q.destroy(); res(0); }); });

async function waitReady(label, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await sleep(1500);
    const r = evq("() => (typeof ready !== 'undefined' && ready && typeof S !== 'undefined' && S && typeof frame === 'function') ? 'ready' : document.readyState + ' ' + location.href");
    if (r === 'ready') { log(label + ': page ready in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); return (Date.now() - t0) / 1000; }
  }
  throw new Error(label + ': page not ready after ' + ms / 1000 + ' s');
}

(async () => {
  const port = await freePort(), url = 'http://127.0.0.1:' + port + '/';
  log('worktree ' + WT + ' -> ' + OUT + ', port ' + port + ', scenes ' + SCENES.join(' '));
  const srv = spawn(process.execPath, [path.join(WT, 'server.js')], { env: Object.assign({}, E, { PORT: String(port), HOST: '127.0.0.1' }), stdio: ['ignore', fs.openSync(path.join(OUT, 'server.log'), 'w'), fs.openSync(path.join(OUT, 'server.log'), 'a')] });
  let stopped = false;
  const cleanup = () => {
    if (stopped) return; stopped = true;
    try { srv.kill(); } catch (e) {}
    if (!E.KEEP) { try { axi('stop'); } catch (e) {} }
  };
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  const res = { worktree: WT, git: null, url, viewport: [VW, VH], gfx: GFX, boom: BOOM, era: ERA, model: MODEL, seed: SEED, when: new Date().toISOString(), scenes: {}, shots: [] };
  try { res.git = execFileSync('git', ['-C', WT, 'log', '-1', '--format=%h %s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) {}
  try { res.gitDirty = execFileSync('git', ['-C', WT, 'status', '--short'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || false; } catch (e) {}
  res.pageMd5 = require('crypto').createHash('md5').update(fs.readFileSync(PAGE)).digest('hex');
  try {
    for (let i = 0; i < 40 && (await get(url)) !== 200; i++) await sleep(250);
    if ((await get(url)) !== 200) throw new Error('server did not answer on ' + url);
    /* the browser: a blank page first (a direct open of the 9 MB page passes the CLI's 10 s navigation timeout), the viewport, then the game */
    try { axi('open', 'about:blank'); } catch (e) { log('open about:blank: ' + e.message.split('\n')[0]); }
    axi('resize', String(VW), String(VH));
    ev("() => { location.href = " + JSON.stringify(url) + "; return 1 }");
    res.loadSecs = await waitReady('first load', 120000);
    /* the graphics quality is read from localStorage at load: set it and load again (SwiftShader would pick Baixa by itself) */
    ev("() => { localStorage.setItem('ceu-de-ferro-3d-graficos', " + JSON.stringify(GFX) + "); localStorage.setItem('ceu-de-ferro-3d-som', '0'); location.reload(); return 1 }");
    res.reloadSecs = await waitReady('reload', 120000);
    log('inject: ' + ev(fs.readFileSync(path.join(__dirname, 'inject.js'), 'utf8')));
    if (E.STY) log('look: ' + ev("() => { if (typeof XFX === 'undefined' || typeof XSTY === 'undefined' || !XSTY[" + JSON.stringify(E.STY) + "]) return 'no XSTY (a page before cf-explosoes 2)'; XFX.sty = " + JSON.stringify(E.STY) + "; return XFX.sty }"));
    res.sty = E.STY || null;
    const st = ev('() => __H.start(' + [ERA, MODEL, 'inf'].map(s => JSON.stringify(s)).join(',') + ', ' + SEED + ')');
    res.startMatch = st; log('match started in ' + st.ms + ' ms, player at ' + Math.round(st.my.x) + ',' + Math.round(st.my.z) + ', GFX.lv ' + st.gfx);
    res.info = ev('() => __H.info()');
    ev("() => { __H.boomMode = " + JSON.stringify(BOOM) + "; return 1 }");
    /* the places: open ground near the player's base, and the town nearest to it */
    const P = st.my;
    const field = ev('() => __H.spots(' + P.x + ',' + P.z + ', 1500, 1, { sep: 0 })')[0];
    const shotSpots = ev('() => __H.spots(' + P.x + ',' + P.z + ', 3000, ' + RADII.length + ', { sep: 700, away: [' + JSON.stringify({ x: field.x, z: field.z }) + '] })');
    const town = ev("() => { const L = (S.T.burgs || []).filter(b => b.k === 'town'), b = (L.length ? L : S.T.towns).slice().sort((a, c) => Math.hypot(a.x - S.my.x, a.z - S.my.z) - Math.hypot(c.x - S.my.x, c.z - S.my.z))[0];" +
      " const bl = S.T.objs.filter(q => q.k === 'bld' && Math.hypot(q.x - b.x, q.z - b.z) < 400); let best = null;" +
      " for (let a = 0; a < 16; a++) for (const d of [60, 90, 120, 150]) { const x = b.x + Math.cos(a * Math.PI / 8) * d, z = b.z + Math.sin(a * Math.PI / 8) * d; const m = Math.min(...bl.map(q => Math.hypot(q.x - x, q.z - z) - Math.max(q.hw || 4, q.hd || 4))); if (m > 6 && m < 25 && (!best || d < best.d)) best = { x, z, d, m }; }" +
      " const tb = bl.slice().sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];" +
      " return { cx: b.x, cz: b.z, n: bl.length, eye: best, bld: tb && { x: tb.x, z: tb.z, hw: tb.hw, hd: tb.hd, h: tb.h } } }");
    res.places = { field, shotSpots, town };
    log('field spot ' + Math.round(field.x) + ',' + Math.round(field.z) + '; town ' + Math.round(town.cx) + ',' + Math.round(town.cz) + ' (' + town.n + ' buildings)');
    const fieldLook = () => ev('() => { __H.teleport(' + (field.x - 8) + ',' + field.z + '); const y = __H.ground(' + (field.x + 300) + ',' + field.z + '); __H.look(' + (field.x - 3) + ',' + field.z + ', 2.2, ' + (field.x + 300) + ', y + 8, ' + field.z + '); return 1 }');

    /* the synthetic frames: paused, frame() drawing nothing, each sample advances BENCH_ADV s and renders once, waited for */
    const bench = (n, adv) => {
      ev('() => { paused = true; __H.hold = true; return 1 }');
      const L = [];
      for (let i = 0; i < n; i++) {
        let st = 0, sy = 0, k = 0;
        for (let left = adv; left > 1e-6; left -= .25) { const a = ev('() => __H.benchAdv(' + Math.min(.25, left) + ')'); st += a.step; sy += a.sync; k += a.n; }
        const o = ev('() => __H.benchRender()'); o.step = st / k; o.sync = sy / k; L.push(o);
      }
      ev('() => { __H.hold = false; return 1 }');
      const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return +b[Math.min(b.length - 1, Math.floor(p * b.length))].toFixed(1); }, mean = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
      const R = L.map(o => o.render), Y = L.map(o => o.sync), T = L.map(o => o.step), F = L.map(o => o.render + o.sync + o.step);
      return { samples: n, advSecs: adv, renderMs: { median: q(R, .5), p90: q(R, .9), max: q(R, 1) }, syncMs: { median: q(Y, .5), max: q(Y, 1) }, stepMs: { median: q(T, .5), max: q(T, 1) },
        frameMs: { mean: mean(F), median: q(F, .5), max: q(F, 1) }, estFps: +(1000 / q(F, .5)).toFixed(3), estLowFps: +(1000 / q(F, 1)).toFixed(3),
        calls: L[L.length - 1].calls, triangles: L[L.length - 1].tris, points: Math.max(...L.map(o => o.points)), bursts: L[L.length - 1].nb, raw: L.map(o => [+o.render.toFixed(1), +o.sync.toFixed(2), +o.step.toFixed(2), o.points]) };
    };
    const cleanShot = name => { ev('() => { __H.clean(true); return 1 }'); evq('() => __H.frames(1)'); const f = shot(name); ev('() => { __H.clean(false); return 1 }'); return f; };
    const raf = (secs) => RAF ? ev('() => { paused = false; return __H.fps(' + secs + ') }') : null;

    for (const sc of SCENES) {
      if (sc === 'field') {
        ev('() => { paused = false; __H.clean(false); return 1 }'); fieldLook();
        await sleep(2500);
        res.scenes.field = { raf: raf(FPS_SECS) }; res.shots.push(cleanShot('field.png'));
        res.scenes.field.bench = bench(BENCH_N, BENCH_ADV);
        log('field: ' + JSON.stringify(res.scenes.field.raf) + ' bench ' + JSON.stringify(res.scenes.field.bench.frameMs));
      } else if (sc === 'town') {
        if (!town.eye) { log('town: no street spot found'); continue; }
        ev('() => { paused = false; __H.clean(false); __H.teleport(' + town.eye.x + ',' + town.eye.z + '); __H.look(' + town.eye.x + ',' + town.eye.z + ', 2.2, ' + town.cx + ', __H.ground(' + town.cx + ',' + town.cz + ') + 15, ' + town.cz + '); return 1 }');
        await sleep(2500);
        res.scenes.town = { raf: raf(FPS_SECS) }; res.shots.push(cleanShot('town.png'));
        res.scenes.town.bench = bench(BENCH_N, BENCH_ADV);
        log('town: ' + JSON.stringify(res.scenes.town.raf) + ' bench ' + JSON.stringify(res.scenes.town.bench.frameMs));
        /* a burst against the nearest building, the camera clean, from 70 m */
        if (town.bld) {
          const b = town.bld, a = Math.atan2(town.eye.z - b.z, town.eye.x - b.x), off = Math.max(b.hw || 5, b.hd || 5) + 5;
          const bx = b.x + Math.cos(a) * off, bz = b.z + Math.sin(a) * off, cx = b.x + Math.cos(a) * (off + 70), cz = b.z + Math.sin(a) * (off + 70);
          ev('() => { __H.clean(true); __H.teleport(' + cx + ',' + cz + '); __H.look(' + cx + ',' + cz + ', 6, ' + bx + ', __H.ground(' + bx + ',' + bz + ') + 10, ' + bz + '); __H.shotStart(' + bx + ',' + bz + ', 20, 2020); return 1 }');
          for (const t of TIMES) { ev('() => __H.at(' + t + ')'); evq('() => __H.frames(1)'); res.shots.push(shot('town-r20-t' + t.toFixed(2) + '.png')); }
          ev('() => { __H.clean(false); paused = false; return 1 }');
        }
      } else if (sc === 'battle') {
        ev('() => { paused = false; __H.clean(false); return 1 }'); fieldLook();
        await sleep(1500);
        const B = res.scenes.battle = {};
        if (RAF) { ev('() => { paused = false; return __H.battle({ rate: 10, seed: 99 }) }'); B.raf = raf(FPS_SECS); B.raf.bursts = evq('() => __H.nb'); ev('() => { __H.battleStop(); return 1 }'); }
        /* the synthetic frames with the bursts on the game clock: 10 a second, radii 4 10 20 40 90 in turn, in front of the eye */
        ev('() => { paused = true; return __H.battle({ rate: 10, seed: 99, raf: false }) }');
        B.bench = bench(Math.max(BENCH_N, Math.round(8 / BENCH_ADV)), BENCH_ADV);
        ev('() => { __H.battleStop(); return 1 }');
        res.shots.push(cleanShot('battle.png'));
        log('battle: ' + JSON.stringify(B.raf || null) + ' bench ' + JSON.stringify(B.bench.frameMs) + ' bursts ' + B.bench.bursts);
        /* and after the bursts stop (the smoke and the fires that linger) */
        res.scenes.battleAfter = { bench: bench(Math.max(4, BENCH_N / 2), BENCH_ADV) }; log('battle after: ' + JSON.stringify(res.scenes.battleAfter.bench.frameMs));
      } else if (sc === 'shots') {
        ev('() => { __H.clean(true); return 1 }');
        for (let i = 0; i < RADII.length; i++) {
          const r = RADII[i], s = shotSpots[i % shotSpots.length], c = camFor(r);
          /* the camera: the first of 8 bearings (south-west first) with dry, open ground under it */
          const cam = ev('() => { const x = ' + s.x + ', z = ' + s.z + ', d = ' + c.d + '; for (let k = 0; k < 8; k++) { const a = Math.PI * 1.25 + k * Math.PI / 4, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;' +
            ' if (__H.ground(cx, cz) < S.T.WL + 2) continue; if (S.T.objs.some(q => (q.k === "tree" || q.k === "bld") && Math.hypot(q.x - cx, q.z - cz) < 12)) continue; return { cx, cz, k }; } return { cx: x - d * .7, cz: z - d * .7, k: -1 } }');
          ev('() => { __H.look(' + cam.cx + ',' + cam.cz + ', ' + c.h + ', ' + s.x + ', __H.ground(' + s.x + ',' + s.z + ') + ' + c.ty + ', ' + s.z + '); paused = true; return 1 }');
          evq('() => __H.frames(1)');
          res.shots.push(shot('r' + r + '-pre.png'));
          ev('() => __H.shotStart(' + s.x + ',' + s.z + ', ' + r + ', ' + (1000 + r) + ')');
          for (const t of TIMES) { ev('() => __H.at(' + t + ')'); evq('() => __H.frames(1)'); res.shots.push(shot('r' + r + '-t' + t.toFixed(2) + '.png')); }
          log('shots r' + r + ' at ' + Math.round(s.x) + ',' + Math.round(s.z) + ' from ' + c.d + ' m');
        }
        ev('() => { __H.clean(false); paused = false; return 1 }');
        /* a contact sheet per radius (ffmpeg, if there is one) */
        for (const r of RADII) {
          const fr = TIMES.map(t => path.join(OUT, 'r' + r + '-t' + t.toFixed(2) + '.png')).filter(f => fs.existsSync(f));
          if (fr.length < 2) continue;
          try {
            execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...fr.flatMap(f => ['-i', f]), '-filter_complex', fr.map((_, k) => '[' + k + ':v]scale=480:-1[v' + k + ']').join(';') + ';' + fr.map((_, k) => '[v' + k + ']').join('') + 'hstack=inputs=' + fr.length, path.join(OUT, 'sheet-r' + r + '.png')]);
          } catch (e) { log('sheet r' + r + ': ' + e.message.split('\n')[0]); }
        }
      } else log('unknown scene ' + sc);
    }
    res.infoEnd = evq('() => __H.info()');
    try { fs.writeFileSync(path.join(OUT, 'console.txt'), axi('console')); } catch (e) {}
    try { fs.writeFileSync(path.join(OUT, 'console-errors.txt'), axi('console', '--type', 'error')); } catch (e) {}
  } catch (e) {
    res.error = String(e && e.stack || e); log('ERROR ' + res.error);
    try { shot('error.png'); } catch (e2) {}
  } finally {
    fs.writeFileSync(path.join(OUT, 'fps.json'), JSON.stringify(res, null, 2));
    cleanup();
  }
  const summary = { worktree: WT, git: res.git, gfx: GFX, error: res.error };
  for (const [k, v] of Object.entries(res.scenes)) summary[k] = { raf: v.raf ? { avgFps: v.raf.avgFps, low1Fps: v.raf.low1Fps, low1Ms: v.raf.low1Ms, frames: v.raf.frames } : null,
    bench: v.bench ? { renderMs: v.bench.renderMs.median, syncMs: v.bench.syncMs.median, stepMs: v.bench.stepMs.median, frameMs: v.bench.frameMs.median, worstFrameMs: v.bench.frameMs.max, estFps: v.bench.estFps, estLowFps: v.bench.estLowFps, points: v.bench.points, bursts: v.bench.bursts } : null };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(res.error ? 1 : 0);
})();
