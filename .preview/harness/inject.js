() => {
  /* Céu de Ferro 3D harness helpers, installed once per page as window.__H. Everything here only reads the page's globals
     (S, step, syncScene, updateCamera, render3d, camera, skyDome, sparks, hgt, explode, blastFx, newState, buildWorld, ...). */
  if (window.__H) return 'already';
  const H = window.__H = { cam: null, boomMode: 'explode', stats: null };
  const TAU = Math.PI * 2;
  /* a seeded PRNG (mulberry32): H.seed(n) replaces Math.random so the game's own randomness repeats; H.rng is the harness's own */
  const mul = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  H.mul = mul;
  H.seed = s => { Math.random = mul(s); };
  H.ground = (x, z) => { let y = hgt(x, z); try { if (typeof gndY === 'function') y = Math.max(y, gndY(x, z)); } catch (e) {} return y; };
  /* the camera override: after the game's own camera (and every wrapper of it), put the eye where H.cam says */
  const g0 = updateCamera;
  updateCamera = dt => {
    g0(dt);
    const c = H.cam; if (!c) return;
    camera.position.set(c.x, c.y, c.z); camera.up.set(0, 1, 0); camera.lookAt(c.tx, c.ty, c.tz); camera.fov = c.fov || 60;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    try { skyDome.position.copy(camera.position); } catch (e) {}
    if (S && S.ear) { S.ear.x = c.x; S.ear.y = c.y; S.ear.z = c.z; }
    try { sparks.material.uniforms.scale.value = ch * dpr / (2 * Math.tan(camera.fov * Math.PI / 360)); } catch (e) {}
  };
  /* per-frame JS cost of the view: syncScene (the particles of XFX live here) and render3d (the draw calls' submission) */
  const T = H.T = { sync: 0, rend: 0, n: 0 };
  const s0 = syncScene; syncScene = dt => { const t = performance.now(); s0(dt); T.sync += performance.now() - t; };
  const r0 = render3d; render3d = () => { if (H.hold) return; const t = performance.now(); r0(); T.rend += performance.now() - t; T.n++; };
  /* a hidden page pauses the match (setPause on visibilitychange): headless Chrome flips it around resizes and screenshots */
  addEventListener('visibilitychange', e => e.stopImmediatePropagation(), true);
  /* wait for the GPU: a one-pixel read finishes every queued draw */
  const px = new Uint8Array(4);
  H.sync = () => { const g = renderer.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); };
  /* a synthetic frame, independent of requestAnimationFrame (which a software GPU on a loaded machine starves): benchAdv advances adv s of
     battle (step + syncScene each dt; with H.bb set, its bursts on schedule; call it in chunks, an eval must stay short), then benchRender
     renders once and waits for the GPU. ms: step and syncScene summed over n ticks, render (GPU included). Call with H.hold = true so
     frame() draws nothing in between */
  H.benchAdv = (adv, dt) => {
    dt = dt || 1 / 60; const n = Math.max(1, Math.round(adv / dt));
    let st = 0, sy = 0;
    for (let i = 0; i < n; i++) {
      if (H.bb) H.bbTick();
      let t = performance.now(); step(dt); st += performance.now() - t;
      t = performance.now(); s0(dt); sy += performance.now() - t;
    }
    return { n, step: st, sync: sy, t: S.t };
  };
  H.benchRender = () => {
    H.sync(); updateCamera(0);
    const t = performance.now(); r0(); H.sync(); const rend = performance.now() - t, ri = renderer.info;
    return { render: rend, calls: ri.render.calls, tris: ri.render.triangles, points: ri.render.points, nb: H.nb || 0, t: S.t };
  };
  H.frames = n => new Promise(res => { const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); });
  /* start a solo (offline) match on foot: what launch() does, without the room */
  H.start = (eraId, model, cls, seed) => {
    const t0 = performance.now();
    H.seed(seed || 1);
    try { closeSwap(); } catch (e) {}
    try { genOpen(false); } catch (e) {}
    era = eraId; newState(eraId, model, { cls, mouse: true, len: matchLen, N: 2 }); buildWorld();
    playMode = 'play'; paused = false; overShown = false; hangar.hidden = true; overEl.hidden = true;
    for (const id of ['#btnPause', '#btnCam', '#btnSwap', '#btnLeave']) { const e = document.querySelector(id); if (e) e.hidden = true; }
    H.guard();
    return { ms: Math.round(performance.now() - t0), my: { x: S.my.x, y: S.my.y, z: S.my.z }, gfx: GFX.lv };
  };
  /* the player never dies during a capture */
  H.guard = () => { if (H._g) return; H._g = setInterval(() => { if (S && S.my && !S.my.dead) S.my.inv = 30; }, 250); };
  H.teleport = (x, z) => { const m = S.my; m.x = x; m.z = z; m.y = H.ground(x, z); if (m.v) { m.v.x = m.v.y = m.v.z = 0; } };
  /* an eye at (x, z), h m over the ground, looking at (tx, ty, tz) */
  H.look = (x, z, h, tx, ty, tz, fov) => { H.cam = { x, y: H.ground(x, z) + h, z, tx, ty, tz, fov: fov || 60 }; return H.cam; };
  H.free = () => { H.cam = null; };
  /* open ground: a grid around (cx, cz) within R, scored by flatness, no building within bld m, few trees within tr m, dry land.
     away: spots to keep sep m from. Deterministic for a given map */
  H.spots = (cx, cz, R, n, o) => {
    o = Object.assign({ step: 60, bld: 120, tr: 45, sep: 700, away: [], minTrees: 0 }, o || {});
    const near = S.T.objs.filter(q => Math.abs(q.x - cx) < R + 200 && Math.abs(q.z - cz) < R + 200);
    const WL = S.T.WL, c = [];
    for (let x = cx - R; x <= cx + R; x += o.step) for (let z = cz - R; z <= cz + R; z += o.step) {
      if (Math.abs(x) > S.HW - 500 && S.HW) { /* keep off the map's edge */ }
      const y = H.ground(x, z); if (y < WL + 3) continue;
      let lo = y, hi = y, wet = false;
      for (let a = 0; a < 8; a++) for (const d of [60, 140]) { const h = H.ground(x + Math.cos(a * TAU / 8) * d, z + Math.sin(a * TAU / 8) * d); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < WL + 1) wet = true; }
      if (wet) continue;
      let bad = false, trees = 0;
      for (const q of near) {
        const dx = q.x - x, dz = q.z - z, d2 = dx * dx + dz * dz;
        if ((q.k === 'bld' || q.k === 'hangar' || q.k === 'ctl') && d2 < o.bld * o.bld) { bad = true; break; }
        if ((q.k === 'tree' || q.k === 'rock' || q.k === 'bush') && d2 < o.tr * o.tr) trees++;
      }
      if (bad) continue;
      c.push({ x, z, y, s: (hi - lo) + trees * 2 + Math.hypot(x - cx, z - cz) * .002 });
    }
    c.sort((a, b) => a.s - b.s);
    const out = [], keep = o.away.slice();
    for (const p of c) { if (keep.some(q => Math.hypot(q.x - p.x, q.z - p.z) < o.sep)) continue; out.push(p); keep.push(p); if (out.length >= n) break; }
    return out;
  };
  /* a burst: the full explode() with no damage and no shelling (what the view draws, the object hits, the AI's suppression), or blastFx() alone */
  H.boom = (x, z, r, mode) => {
    const y = H.ground(x, z) + .3;
    if ((mode || H.boomMode) === 'blastFx') blastFx(x, y, z, r); else explode(x, y, z, r, 0, null, -1, 0);
    return y;
  };
  /* advance the battle T seconds by hand (paused): step + syncScene each tick, as frame() does */
  H.advance = (Ts, dt) => {
    dt = dt || 1 / 60; const n = Math.max(0, Math.round(Ts / dt)), t0 = performance.now();
    for (let i = 0; i < n; i++) { step(dt); syncScene(dt); }
    return { n, ms: Math.round(performance.now() - t0), t: S.t };
  };
  /* a crisp capture: pause, burst at (x, z) with seed, then H.at(t) moves to t s after it */
  H.shotStart = (x, z, r, seed, mode) => { paused = true; H.seed(seed || 7); H.t0 = S.t; H.boom(x, z, r, mode); syncScene(0); return S.t; };
  H.at = t => { const need = t - (S.t - H.t0); return need > 1e-4 ? H.advance(need) : { n: 0, t: S.t }; };
  /* the battle: rate bursts a game second at random spots in front of the eye (within half-angle ha), radii cycling through radii */
  H.battle = (o) => {
    o = Object.assign({ rate: 10, radii: [4, 10, 20, 40, 90], ha: 80 * Math.PI / 180, seed: 99 }, o || {});
    const rng = mul(o.seed), c = H.cam; let next = S.t, i = 0; H.nb = 0;
    const yaw = Math.atan2(c.tz - c.z, c.tx - c.x);
    H.battleStop();
    H.bbTick = () => {
      while (S.t >= next) {
        const r = o.radii[i++ % o.radii.length], a = yaw + (rng() * 2 - 1) * o.ha, d = r + 15 + rng() * (r * 2 + 60);
        H.boom(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, r); H.nb++; next += 1 / o.rate;
      }
    };
    H.bb = true;
    if (o.raf !== false) { const tick = () => { if (!H._bt) return; H.bbTick(); H._bt = requestAnimationFrame(tick); }; H._bt = requestAnimationFrame(tick); }
    return true;
  };
  H.battleStop = () => { if (H._bt) cancelAnimationFrame(H._bt); H._bt = 0; H.bb = false; };
  /* frames for secs: average fps, 1% low (mean of the worst 1% frame times, and the 99th percentile), the game time it covered,
     the step's cost (CLK.c, ms a step), the view's JS cost a frame, and what three.js drew in the last frame */
  H.fps = secs => new Promise(res => {
    const d = [], st0 = S.t; let last = 0, t0 = 0; T.sync = T.rend = T.n = 0;
    const f = now => {
      if (!t0) { t0 = last = now; return requestAnimationFrame(f); }
      d.push(now - last); last = now;
      if (now - t0 < secs * 1000) return requestAnimationFrame(f);
      const s = d.slice().sort((a, b) => a - b), n = s.length, k = Math.max(1, Math.round(n * .01)), worst = s.slice(n - k);
      const q = p => s[Math.min(n - 1, Math.floor(p * n))], wall = (now - t0) / 1000, ri = renderer.info;
      res({ secs: +wall.toFixed(2), frames: n, avgFps: +(n / wall).toFixed(2), avgMs: +(wall * 1000 / n).toFixed(1), medianMs: +q(.5).toFixed(1),
        p99Ms: +q(.99).toFixed(1), low1Ms: +(worst.reduce((a, b) => a + b, 0) / k).toFixed(1), low1Fps: +(1000 / (worst.reduce((a, b) => a + b, 0) / k)).toFixed(2), maxMs: +s[n - 1].toFixed(1),
        gameSecs: +(S.t - st0).toFixed(2), stepMs: +(CLK.c || 0).toFixed(2), syncMs: +(T.sync / Math.max(1, T.n)).toFixed(2), renderJsMs: +(T.rend / Math.max(1, T.n)).toFixed(2),
        calls: ri.render.calls, triangles: ri.render.triangles, points: ri.render.points, geometries: ri.memory.geometries, textures: ri.memory.textures,
        heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null });
    };
    requestAnimationFrame(f);
  });
  /* the view alone, without HUD or page chrome, for comparable captures */
  H.clean = on => {
    const cv = document.querySelector('#cv'), hud = document.querySelector('#hud');
    if (on) { H._css = cv.style.cssText; cv.style.cssText += ';position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483646'; hud.style.visibility = 'hidden'; }
    else { cv.style.cssText = H._css || ''; hud.style.visibility = ''; }
  };
  H.info = () => { let gl = '?'; try { const c = renderer.getContext(), e = c.getExtension('WEBGL_debug_renderer_info'); gl = c.getParameter(e.UNMASKED_RENDERER_WEBGL); } catch (e) {} return { gl, gfx: GFX.lv, cw, ch, dpr, t: S && S.t, paused, playMode, dead: S && S.my && S.my.dead, xfx: typeof XFX !== 'undefined' ? { on: XFX.on, lv: XFX.lv, N: XFX.N } : null }; };
  return 'installed';
}
