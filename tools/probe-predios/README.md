# Céu de Ferro 3D: building destruction probe

For the GPU run (cf-predios): `Q='&bfx=N'` appends to the page URL (bfx=0|1|2 picks the collapse look on the preview branch; the base
page ignores it), `PROBE_GL=native` leaves Chrome on its own GPU path, `SHOTS_DIR` defaults to `$HOME/cf-predios-shots`. Serve the base
(commit 1596c6b) and the preview branch each with its own `HOST=127.0.0.1 PORT=... ANALYTICS=0 node server.js`. Note: the watch's free
camera ignores `S.shake`, so the shake does not show in these shots.

Scripts that drive the real game in a headless Chrome (chrome-devtools-axi) to take screenshots of a building being destroyed and to
measure FPS. They compare the "before" copy (commit 1596c6b) with the worktree. Nothing in the worktree is edited.

- `common.sh`: shared helpers. Isolated browser session `cf-predios`, bridge port 9237, WebGL renderer flags, `ev` (eval + decode), `open_game`, `hold_shot`.
- `lib.js`: injected into the page as `window.__P`. It wraps the game's rAF loop `frame` (holds at exact game times, counts frames, timed actions) and adds helpers: setup, camera, pick, view, damage, field, bombard, collapses.
- `shoot.sh <port> <outprefix>`: screenshots: intact, damaged, then collapse +0.15/+0.6/+1.5/+3/+8 s of game time.
- `fps.sh <port> <label>`: FPS in three scenes: field, battle and town.

## Servers

```sh
D=/home/hernani/firstmate/data/cf-predios; W=/home/hernani/.treehouse/ceu-de-ferro-3d-668c6a/4/ceu-de-ferro-3d
# the pristine "before" copy (once)
mkdir -p $D/base $D/logs && git -C $W archive 1596c6b | tar -x -C $D/base && ln -sfn $W/node_modules $D/base/node_modules
# ANALYTICS=0: otherwise the server may write data/matches/ next to server.js, inside the worktree
ANALYTICS=0 HOST=127.0.0.1 PORT=18430 nohup node $D/base/server.js > $D/logs/server-18430.log 2>&1 & echo $! > $D/logs/server-18430.pid
ANALYTICS=0 HOST=127.0.0.1 PORT=18431 nohup node $W/server.js     > $D/logs/server-18431.log 2>&1 & echo $! > $D/logs/server-18431.pid
```

The server reads the page from disk on each request (the scripts add a cache-busting query), so edits in the worktree are picked up by
just running the scripts again. Restart 18431 only if `server.js` itself changed.

## Runs

```sh
P=/home/hernani/firstmate/data/cf-predios/probe
$P/shoot.sh 18430 before/single          # -> shots/before/single-{intact,damaged,t0.15,t0.6,t1.5,t3,t8}.png + single.txt
$P/shoot.sh 18431 after/single
N=4 $P/shoot.sh 18430 before/four        # the picked building and its 3 nearest neighbours collapse at once
MODE=blast $P/shoot.sh 18431 after/blast # one big explode() per building instead of bldDown()
$P/fps.sh 18430 before                   # -> shots/fps-before.txt (+ fps-before-{field,battle,town}.png)
$P/fps.sh 18431 after
```

Use the same `GFX`, `VW`/`VH` and `PROBE_GL` on both sides. Run one script at a time: they share one browser tab.

Env knobs:
- shoot.sh: `N` (1|4), `MODE` (down|blast), `TOWN` (0), `BID` (force an object id), `HITS` (5), `HITDMG` (200), `TIMES` ("0.15 0.6 1.5 3 8"), `FAST` (4).
- fps.sh: `SECS` (10), `WARM` (4), `K` (2 bursts/s), `TOWN` (1).
- both: `GFX` (1 = Média, the game's default on a real GPU; 0 Baixa; 2 Alta), `VW`/`VH` (1280x720), `PROBE_GL` (llvmpipe|swiftshader).

## How it works (game functions used)

- Battle: `startWatch()` is the "Assistir" AI × AI watch, local with no server room. It runs `newState(era, null, {watch: 1, ...})`, 240 steps, then `buildWorld()`. Then `genOpen(false)` closes the General's view so `render3d()` draws the 3D scene. Before that, `__P.setup` sets `GFX.lv`, `era='modern'`, `skyPre='dia'` and `wxPre='limpo'`. The map is the current one (`MAPV` 11, `S.T.mv` 11). It is deterministic: 652 buildings, towns at (12760,-2700) and (10120,5400).
- Camera: the watcher's free camera. `updateCamera()` calls `specCam(dt)` first in watch mode. With `SPC.mode='free'`, `SPC.init=true`, no keys held and `SPC.sp=0`, the camera stays at `SPC.x/y/z` with heading `SPC.h` and pitch `SPC.p`, so `__P.cam(x,y,z, tx,ty,tz)` only sets those. Note that `S.shake` does not move this camera.
- Building: `__P.pick(town)` picks the standing building of `S.T.houses` nearest the town centre with 3 to 6 storeys and a side of at least 7 m. In town 0 that is id 62221: brick, 3 storeys, 25×15 m. `__P.view(list)` tries 16 directions at about 35 to 80 m (up to 140 m for a group). It keeps the direction where the fewest other buildings sit in the view cone or on the lines of sight.
- Damage: `__P.damage(o, n, r, dmg)` sets off `explode()` (blastFx + blastObjs → `cityBlast`) just outside the face of `o` that looks at the camera, on storeys 0 and 1. Collapse: `bldDown(o)`. MODE=blast calls `explode(..., kg 500)` at the centre instead.
- Exact-time shots: `__P.at(name, t)` queues a hold. The wrapped `frame` stops stepping and drawing right after the frame where `S.t >= t`. `hold_shot` then takes the axi screenshot (HUD included) and calls `__P.release()`. The `S.t` of each shot is logged: `t` is the target, `st` is the actual time. Between holds, `__P.fast` (the `FAST` env) sets the watch's game speed (`GV.spd`, read by `CLK.plan`). Within 0.6 s of the next shot the speed drops back to 1.
- FPS: `__P.mark()` and `__P.rate()` count calls of the game loop over real time, and also report how far `S.t` advanced. Field: `__P.field()` finds a plain (kind 0) at least 2.5 km from towns and bases, with no woods, roads or water within 300 m. The camera sits 3.5 m above the ground. Battle: `__P.bombard(K, secs)` runs `explode()` 30 to 110 m ahead of the camera. Town: `__P.collapses(list, secs)` runs `bldDown` on the 6 multi-storey buildings nearest the centre of town 1, spread over the window. The camera is about 120 m away.

## Gotchas

- There is no GPU here (the Intel iGPU's /dev/dri is not accessible). Chrome's default SwiftShader gives about 0.2 fps on the game. The scripts launch Chrome with ANGLE on Mesa llvmpipe (`--use-gl=angle --use-angle=gl-egl`), which is about 2× faster: still under 1 fps. The cost is GPU-side and independent of resolution: one `renderer.render` takes about 1.7 to 3 s with ~800 draw calls and ~0.9 M triangles, and it varies with machine load (load average 30 to 90 while this was built). Treat FPS numbers as relative: same box, same flags, back to back, and ideally repeated. `SECS=30` gives less noisy numbers.
- The game clock is capped at 0.25 s per frame (`CLK.catch`), so at well under 1 fps game time runs at a few % of real time. A full shoot.sh run takes about 5 to 8 min, and fps.sh about 2 to 3 min plus page load.
- `chrome-devtools-axi open <game url>` times out (10 s) on this page. `open_game` opens about:blank and then sets `location.href`. Page load plus `startWatch` takes about 60 to 90 s.
- `chrome-devtools-axi eval` output is cut at about 8 KB, and a single eval that takes too long fails with "MCP error -32001: Request timed out". Keep evals small. `perf-start` without `--no-reload` reloads the page.
- `PROBE_GL` and the Chrome flags only apply when the bridge launches the browser. Run `CHROME_DEVTOOLS_AXI_SESSION=cf-predios CHROME_DEVTOOLS_AXI_PORT=9237 chrome-devtools-axi stop` before switching.
- The AI battle keeps running, and soldiers or shells can touch the town too. The building pick and the camera are deterministic, but not the battle around them.
- Do not edit a .sh while it runs: bash reads scripts as it goes.
