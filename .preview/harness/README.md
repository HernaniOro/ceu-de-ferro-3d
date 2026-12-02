# Céu de Ferro 3D: explosion harness (screenshots + frame cost)

Drives the real page in headless Chrome through `chrome-devtools-axi` (session `cfexpl`, bridge port 9311),
starts a solo match on foot, and captures FPS / frame-cost numbers and timed screenshots of explosions.
Nothing in the game checkout is touched; the server runs from the checkout given on the command line.

## Commands

```sh
H=/home/hernani/firstmate/data/cf-explosoes/harness
WT=/home/hernani/.treehouse/ceu-de-ferro-3d-668c6a/3/ceu-de-ferro-3d

D=/home/hernani/firstmate/data/cf-explosoes

# "before": a pristine copy of the committed HEAD (main's commit), with the worktree's node_modules (server.js needs ws)
mkdir -p $D/main-copy && git -C "$WT" archive HEAD | tar -x -C $D/main-copy
ln -sfn "$WT/node_modules" $D/main-copy/node_modules
$H/run.sh $D/main-copy $D/before > $D/before.summary.json 2> $D/before.log

# "after": the worktree with its uncommitted edits
$H/run.sh "$WT" $D/after > $D/after.summary.json 2> $D/after.log

# only some scenes (any order; keep battle after shots, its r=90 mushrooms stand ~130 s)
$H/run.sh "$WT" /tmp/out shots
RADII=40 TIMES=0.3,1 $H/run.sh "$WT" /tmp/out shots       # quick look at one size
$H/run.sh "$WT" /tmp/out field battle
```

stdout: a JSON summary. stderr: progress. In `<outdir>`: `fps.json` (everything, including raw samples, the
places chosen, the GL renderer), `*.png`, `sheet-r<R>.png` (the time sequence side by side, via ffmpeg),
`console.txt`, `console-errors.txt` (only what the page logged after the reload, i.e. the match itself), `server.log`.
`fps.json` also records `git`, `gitDirty` and `pageMd5` of the checkout served.

Env knobs (defaults): `GFX=media` (baixa|media|alta, the in-game quality, set in localStorage before the reload;
SwiftShader would auto-pick Baixa), `VW=1280 VH=720`, `FPS_SECS=8`, `RAF=1` (0 skips the rAF window),
`BENCH_N=12`, `BENCH_ADV=0.5`, `TIMES=0.05,0.3,1,3,6`, `RADII=4,10,20,40,90`, `BOOM=explode` (or `blastFx`),
`ERA=modern MODEL=blueRifle SEED=1`, `PORT` (default: first free in 18950-18999), `KEEP=1` (leave the browser up),
`CHROME_DEVTOOLS_AXI_SESSION`, `CHROME_DEVTOOLS_AXI_PORT`, `CHROME_DEVTOOLS_AXI_CHROME_ARGS`.

A full run takes ~15-20 min here (two page loads of 35-40 s each, ~4-6 s a rendered frame).
Run before and after back to back (the node is shared, load changes the numbers a lot), and compare the
same scene's numbers within each run as well (battle minus field = the cost of the bursts).

## Files

- `run.sh` -> `harness.js`: the Node driver (server, browser, scenes, outputs).
- `inject.js`: the helpers installed in the page as `window.__H` (one `chrome-devtools-axi eval`). Usable by hand:
  `chrome-devtools-axi eval "$(cat inject.js)"` then e.g. `eval "() => __H.boom(S.my.x + 80, S.my.z, 40)"`.

## Scenes (default order: field, town, shots, battle)

Each FPS scene: an rAF window (`raf`), a screenshot of the clean view, then the synthetic frames (`bench`).

- `field`: open grass near the US base (an `__H.spots` search: dry, flat, no building within 120 m, few trees),
  the player teleported 8 m behind a fixed eye 2.2 m up looking 300 m across the field (+x).
- `town`: the nearest `S.T.burgs` town (k `town`), an eye in a street 60-150 m from its centre looking at it;
  then (clean view) one r=20 burst 5 m off the nearest building's face toward the street, seen from 70 m
  further out, at each `TIMES` (`town-r20-t<T>.png`).
- `battle`: the field eye, bursts at 10 per game second, radii 4, 10, 20, 40, 90 in turn, at seeded random
  spots within +-80 deg of the view and r+15 to 3r+75 m away (~80 bursts over the 16 synthetic frames x 0.5 s);
  `battle.png` at the end; then `battleAfter` (bursts stopped: the lingering smoke, fires, mushrooms).
- `shots`: for each radius a separate open spot (700 m apart, so the marks/smoke of one do not show in the next),
  a fixed camera 6 m up at 60/80/110/150/350 m (r = 4/10/20/40/90; 90 is farther so the mushroom fits) looking at
  min(r/2, 45) m over the burst; `r<R>-pre.png`, then `r<R>-t<T>.png` T game seconds after the burst. HUD hidden,
  canvas full-window.

## What was learned about the page

- Load: the page is 8.9 MB; `chrome-devtools-axi open <url>` hits its 10 s navigation timeout and leaves
  about:blank. The harness opens about:blank, then `location.href = url` in an eval and polls
  `ready && S && frame`. ~5-20 s here. `boot()` starts the hangar demo (`startDemo`, 240 sim steps) by itself.
- Starting a match: `launch()` always goes online (`const net = true`). A solo match is what launch does minus the
  room: `newState(era, model, { cls: 'inf', mouse: true, len: matchLen, N: 2 }); buildWorld(); playMode = 'play';
  paused = false; hangar.hidden = true; overEl.hidden = true` (`__H.start`). ~10 s in software. `N: 2` gives the
  2-side map (the modern default would be the 3-side map 9). The page's top-level `let`/`function` names (S, step,
  paused, updateCamera, ...) are reachable and assignable from eval.
- Pause: `paused = true` stops `step()` in `frame()` but the view still renders. XFX (the explosion view) runs
  on `S.t`, so a pause freezes it exactly. `__H.at(t)` advances by hand: `step(1/60); syncScene(1/60)` per tick,
  as `frame()` does (xFrame caps its own dt at 0.25 s, so S.t must not jump).
- GOTCHA: `document.visibilitychange` (hidden) calls `setPause(true)` and opens the pause menu; headless Chrome
  fires it around resizes/screenshots. `__H` swallows it with a capturing listener on window.
- Camera: `updateCamera` is a reassignable global (wrapped many times); `__H` wraps it once more and, when
  `__H.cam` is set, puts the eye there, also moving `skyDome`, `S.ear` and the sparks' point scale.
- Explosions: `explode(x, y, z, r, dmg, by, team, he)` -> `blastFx` -> `fx.blast` = `xBlast` (XFX, cf-explosoes).
  The harness calls `explode(x, ground+.3, z, r, 0, null, -1, 0)` (the full path, no damage, no shelling).
  `Math.random` is reseeded (mulberry32) before each capture burst so particle layouts repeat across runs of the
  same code. Class cuts (XFX.cut): <12 grenade, <26 rocket/mortar, <55 howitzer/light bomb, <100 heavy bomb.
- The player is kept alive with `S.my.inv = 30` every 250 ms (the HUD shows "Protegido por 30 s").

## FPS on this node: why two measures

There is no GPU: Chrome renders with SwiftShader, and the node runs many other agents' software browsers
(load ~40 on 32 cores). A match frame is ~700 draw calls / ~800k triangles and takes SECONDS to render, so
`requestAnimationFrame` fires every few seconds: the 8 s rAF window (`raf` in fps.json: avgFps, low1Ms = mean of
the worst 1% frame times, p99Ms, plus step/sync/render JS ms and renderer.info) gets 1-3 frames here. It is kept
for a machine with a GPU.

The usable number here is `bench`: synthetic frames, independent of rAF. Paused, with `frame()` drawing nothing
(`__H.hold`), each sample advances BENCH_ADV game seconds (step + syncScene each 1/60 s, battle bursts on the
game clock), then renders once and waits for the GPU (1-pixel readPixels). Reported: renderMs (GPU-inclusive),
syncMs (syncScene a call: XFX particles live there), stepMs (simulation a tick), frameMs = sum, estFps = 1000 /
median frameMs, estLowFps = 1000 / worst frameMs, points (point sprites drawn), raw samples. Compare relatively.
