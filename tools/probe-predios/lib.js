() => {
/* Probe helpers for Céu de Ferro 3D, injected into the page by chrome-devtools-axi eval (see README.md).
   Everything lives on window.__P. It only reads and calls the game's own globals (S, startWatch, genOpen, SPC, bldDown, explode, ...);
   it never edits the page source. The one hook: the global `frame` (the rAF loop) is wrapped so that
   - the probe can HOLD the game at an exact battle time (S.t): the frame whose step crossed the target is drawn, then nothing more is
     stepped or drawn until release(), so a screenshot shows exactly that moment (sim, particles and HUD frozen together);
   - frames are counted (FPS) and timed actions (explosions, collapses) fire from inside the loop. */
if (window.__P && window.__P.v === 3) return 'already';
const P = window.__P = { v: 3, hold: null, q: [], frames: 0, log: [], acts: [], held: [] };
const f0 = frame;
frame = function (now) {
  if (P.hold) { P.wasHeld = true; requestAnimationFrame(frame); return; }
  if (P.wasHeld) { P.wasHeld = false; lastT = now - 16; }   // no giant dt after a hold
  P.frames++;
  if (P.acts.length) { const rn = performance.now(); P.acts = P.acts.filter(a => { if ((a.real ? rn : S.t) >= a.at) { try { a.fn(); } catch (e) { P.log.push('act: ' + e); } return false; } return true; }); }
  f0(now);
  if (P.q.length && S && S.t >= P.q[0].t) { const h = P.q.shift(); h.st = S.t; h.real = performance.now(); P.hold = h; }
  /* P.fast: the watch's game speed (GV.spd, CLK.plan) while the next hold is far off, 1 near it, so slow software frames cover the
     waits in fewer frames but each shot still lands within one normal frame of its time */
  if (P.fast > 1 && playMode === 'watch') GV.spd = P.q.length && P.q[0].t - S.t > .6 ? P.fast : 1;
};
/* ---- the battle ---- */
P.setup = (o = {}) => {
  o = Object.assign({ gfx: 1, era: 'modern', sky: 'dia', wx: 'limpo' }, o);
  GFX.lv = o.gfx; GFX.saved = true; GFX.auto = true;
  resize();
  era = o.era; skyPre = o.sky; wxPre = o.wx;
  const t0 = performance.now();
  startWatch(); genOpen(false);
  P.cam0();
  return { ms: Math.round(performance.now() - t0), era, gfx: gfxLevel(), houses: S.T.houses.length, towns: S.T.towns, t: +S.t.toFixed(2), mv: S.T.mv, renderer: P.gpu() };
};
P.gpu = () => { try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { return '?'; } };
/* the watcher's free camera (specCam, SPC.mode 'free'): placed by hand, it stays where it is put (no keys held) */
P.cam0 = () => { SPC.mode = 'free'; SPC.k = {}; SPC.drag = null; SPC.init = true; SPC.sp = 0; GV.on && genOpen(false); };
P.cam = (x, y, z, tx, ty, tz) => {
  P.cam0();
  const dx = tx - x, dy = ty - y, dz = tz - z, L = Math.hypot(dx, dy, dz) || 1;
  SPC.x = x; SPC.y = Math.max(y, hgt(x, z) + 3); SPC.z = z; SPC.h = Math.atan2(-dz, dx); SPC.p = Math.asin(dy / L);
  return { x: +x.toFixed(1), y: +SPC.y.toFixed(1), z: +z.toFixed(1), h: +SPC.h.toFixed(3), p: +SPC.p.toFixed(3) };
};
/* ---- buildings ---- */
P.info = o => ({ id: o.id, x: Math.round(o.x), z: Math.round(o.z), y: Math.round(o.y), hw: +o.hw.toFixed(1), hd: +o.hd.toFixed(1), hh: +o.hh.toFixed(1), nl: o.B.nl, nx: o.B.nx, nz: o.B.nz, mat: o.B.mat && Object.keys(CITY.mat).find(k => CITY.mat[k] === o.B.mat), st: S.os[o.id] });
P.standing = (w, R) => S.T.houses.filter(o => o.B && S.os[o.id] < 2 && Math.hypot(o.x - w.x, o.z - w.z) < R);
/* a mid-size multi-storey building near a town's centre: 3 to 6 storeys, a side of 7 m or more, the nearest such to the centre */
P.pick = (ti = 0) => {
  const w = S.T.towns[ti], l = P.standing(w, 500).filter(o => o.B.nl >= 3 && o.B.nl <= 6 && Math.max(o.hw, o.hd) >= 7).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z));
  return l[0] || P.standing(w, 500).filter(o => o.B.nl >= 2).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
};
P.byId = id => S.T.houses.find(o => o.id === id);
P.neighbours = (o, n) => [o].concat(P.standing(o, 120).filter(q => q !== o).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z)).slice(0, n - 1));
/* a viewpoint on a group of buildings: of 16 directions, the one whose line of sight crosses the fewest other buildings, D m off */
P.view = (list, D) => {
  let cx = 0, cz = 0, top = 0, ext = 0, by = Infinity;
  for (const o of list) { cx += o.x / list.length; cz += o.z / list.length; top = Math.max(top, o.hh); by = Math.min(by, o.y); }
  for (const o of list) ext = Math.max(ext, Math.hypot(o.x - cx, o.z - cz) + Math.max(o.hw, o.hd));
  D = D || clamp(ext * 1.6 + top * .7 + 12, 35, list.length > 1 ? 140 : 80);
  const ty = by + top * .42; let best = null;
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, x = cx + Math.cos(a) * D, z = cz + Math.sin(a) * D, y = Math.max(by + top * .55 + D * .32, hgt(x, z) + 6);
    let bad = 0;
    const sx = -Math.sin(a), sz = Math.cos(a);   // across the line of sight: the group's edges must be clear too
    for (const off of [0, -.7 * ext, .7 * ext]) for (let s = 1; s <= 24; s++) {
      const f = s / 25, ex = cx + sx * off, ez = cz + sz * off, px = x + (ex - x) * f, pz = z + (ez - z) * f, py = y + (ty - y) * f;
      if (hgt(px, pz) > py - 1) bad += 3;
      for (const q of near(px, pz, 25)) if (q.B && !list.includes(q) && S.os[q.id] < 2 && footD(q, px, pz) < 1.5 && q.y + q.hh > py - 2) { bad += off ? 1 : 2; break; }
    }
    /* what else stands in the picture between the camera and the group: in the view's cone (about the horizontal half field), nearer
       than the group and tall enough to rise into the line of sight */
    const va = Math.atan2(cz - z, cx - x);
    for (const q of near(x + (cx - x) / 2, z + (cz - z) / 2, D / 2 + 30)) {
      if (!q.B || list.includes(q) || S.os[q.id] > 1) continue;
      const dq = Math.hypot(q.x - x, q.z - z); if (dq > D - ext * .3) continue;
      let da = Math.abs(Math.atan2(q.z - z, q.x - x) - va); if (da > Math.PI) da = 2 * Math.PI - da;
      if (da - Math.atan(Math.max(q.hw, q.hd) / Math.max(dq, 1)) < .62 && q.y + q.hh > y + (ty - y) * dq / D - 3) bad += 2;
    }
    if (!best || bad < best.bad) best = { bad, a, x, y, z };
  }
  return Object.assign(P.cam(best.x, best.y, best.z, cx, ty, cz), { blocked: best.bad, D: Math.round(D), look: [Math.round(cx), Math.round(ty), Math.round(cz)] });
};
/* small bursts on the face of building o that looks at the camera, on its lower storeys: a shell's explode (blastFx + cityBlast) */
P.damage = (o, n = 3, r = 7, dmg = 120) => {
  const cp = camera.position, px = cp.x - o.x, pz = cp.z - o.z, lx = px * o.c - pz * o.s, lz = px * o.s + pz * o.c, out = [];
  const onX = Math.abs(lx) / o.hw > Math.abs(lz) / o.hd, sg = Math.sign(onX ? lx : lz) || 1;
  for (let i = 0; i < n; i++) {
    const u = (i + 1) / (n + 1), L = Math.min(o.B.nl - 1, i % 2), ly = (L + .55) * o.B.sh;
    const Lx = onX ? (sg > 0 ? 2 * o.hw + .6 : -.6) : u * 2 * o.hw, Lz = onX ? u * 2 * o.hd : (sg > 0 ? 2 * o.hd + .6 : -.6);
    const W = bWorld(o, Lx, ly, Lz, {});
    explode(W.x, W.y, W.z, r, dmg, null, -1, 1);
    out.push([Math.round(W.x), Math.round(W.y), Math.round(W.z)]);
  }
  const B = o.B; let s1 = 0, s2 = 0, s3 = 0; for (let e = 0; e < B.n; e++) { const s = S.cbs[B.off + e]; if (s === 1) s1++; else if (s === 2) s2++; else if (s === 3) s3++; }
  return { at: out, cracked: s1, holed: s2, gone: s3, of: B.n, os: S.os[o.id] };
};
/* ---- holds ---- */
P.at = (name, t) => { P.q.push({ name, t }); P.q.sort((a, b) => a.t - b.t); return t; };
P.now = name => P.at(name, S.t);
P.peek = () => (P.hold ? { name: P.hold.name, t: +P.hold.t.toFixed(3), st: +P.hold.st.toFixed(3) } : { none: 1, t: +S.t.toFixed(3), q: P.q.length });
P.release = () => { if (P.hold) P.held.push(P.hold); P.hold = null; return +S.t.toFixed(3); };
/* ---- frame rate ---- */
P.mark = () => { P.m0 = { f: P.frames, t: S.t, r: performance.now() }; return 1; };
P.rate = () => { const r = (performance.now() - P.m0.r) / 1000; return { fps: +((P.frames - P.m0.f) / r).toFixed(2), real: +r.toFixed(2), game: +(S.t - P.m0.t).toFixed(2), frames: P.frames - P.m0.f }; };
/* an open field with grass: far from towns, bases, roads and woods, on plain ground (kind 0), above the water and fairly flat */
P.field = () => {
  const T = S.T; let best = null;
  for (let j = 1; j < 40; j++) for (let i = 1; i < 60; i++) {
    const x = S.W * i / 60, z = -S.HW + 2 * S.HW * j / 40, h = hgt(x, z);
    if (kindAt(x, z) !== 0 || h < T.WL + 8) continue;
    if (T.towns.some(w => Math.hypot(w.x - x, w.z - z) < 2500) || T.bases.some(b => Math.hypot(b.x - x, b.z - z) < 2500)) continue;
    let ok = true, rough = 0;
    for (let a = 0; a < 8 && ok; a++) for (const d of [60, 150, 300]) { const qx = x + Math.cos(a * .785) * d, qz = z + Math.sin(a * .785) * d, k = kindAt(qx, qz); if (k === 1 || k === 8 || k === 9 || hgt(qx, qz) < T.WL + 3) { ok = false; break; } rough += Math.abs(hgt(qx, qz) - h); }
    if (!ok || near(x, z, 300).some(o => o.B)) continue;
    if (!best || rough < best.rough) best = { x, z, h, rough };
  }
  return best;
};
P.fieldCam = f => { const a = .6, x = f.x, z = f.z, y = f.h + 3.5; return P.cam(x, y, z, x + Math.cos(a) * 200, f.h + .5, z - Math.sin(a) * 200); };
/* bursts near the camera: k a second (real time), each a shell's explode 30 to 110 m ahead, on the ground */
P.bombard = (k, secs) => {
  const r0 = performance.now(); P.nb = 0;
  for (let i = 0; i < k * secs; i++) P.acts.push({ real: 1, at: r0 + i * 1000 / k, fn: () => {
    const cp = camera.position, d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize();
    const f = 30 + Math.random() * 80, s = (Math.random() - .5) * 70, x = cp.x + d.x * f - d.z * s, z = cp.z + d.z * f + d.x * s;
    explode(x, hgt(x, z) + .5, z, 9 + Math.random() * 6, 90, null, -1, 1); P.nb++;
  } });
  return k * secs;
};
/* collapses spread over a window (real time): n standing buildings nearest the camera's look point */
P.collapses = (list, secs) => { const r0 = performance.now(); P.nd = 0; list.forEach((o, i) => P.acts.push({ real: 1, at: r0 + (i + .5) * secs * 1000 / list.length, fn: () => { if (S.os[o.id] < 2) { bldDown(o); P.nd++; } } })); return list.length; };
return 'ok';
}
