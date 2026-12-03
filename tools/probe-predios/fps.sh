#!/usr/bin/env bash
# fps.sh <port> <label>: average frame rate of the real game in three scenes, one page load (AI x AI watch, free camera, game speed 1).
#   field:  camera 3.5 m over open plain ground (grass), far from towns, bases, roads and woods, looking along the ground
#   battle: the same spot, a shell explode() 30-110 m ahead of the camera K times a second (real time)
#   town:   the second town (TOWN=1 by default), camera ~120 m off the centre, 6 standing buildings bldDown() spread over the window
# Each: WARM s to settle after the camera moves, then SECS s of real time counting requestAnimationFrame calls of the game loop.
# Env: SECS=10 WARM=4 K=2 TOWN=1 GFX=1 VW/VH PROBE_GL (common.sh). Prints one line per scene; writes $SHOTS_DIR/fps-<label>.txt
# and a screenshot of each scene at the end of its window ($SHOTS_DIR/fps-<label>-<scene>.png).
set -euo pipefail
source "$(dirname "$0")/common.sh"
port="${1:?usage: fps.sh <port> <label>}"; label="${2:?usage: fps.sh <port> <label>}"
SECS="${SECS:-10}"; WARM="${WARM:-4}"; K="${K:-2}"; TOWN="${TOWN:-1}"
out="$SHOTS_DIR/fps-$label.txt"; mkdir -p "$SHOTS_DIR"
setup="$(open_game "$port")"
{ echo "# fps.sh port=$port label=$label GFX=$GFX ${VW}x${VH} SECS=$SECS WARM=$WARM $(date -Is)"; echo "# setup $setup"; } > "$out"
measure() {   # measure <scene> <js run at the window's start>
  local scene="$1" r
  sleep "$WARM"
  ev "() => { __P.mark(); $2; return 1 }" >/dev/null
  sleep "$SECS"
  r="$(ev "() => JSON.stringify(Object.assign(__P.rate(), { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, booms: __P.nb || 0, downs: __P.nd || 0 }))")"
  $A screenshot "$SHOTS_DIR/fps-$label-$scene.png" >/dev/null || true
  r="$(printf '%s' "$r" | node -e 'const r=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(`fps=${r.fps} frames=${r.frames} real=${r.real}s game=+${r.game}s calls=${r.calls} tris=${r.tris} booms=${r.booms} downs=${r.downs}`)')"
  printf '%-7s %s\n' "$scene" "$r" | tee -a "$out"
}
ev "() => { __P.fast = 0; GV.spd = 1; const f = __P.field(); __P.f = f; return JSON.stringify({ field: f && { x: Math.round(f.x), z: Math.round(f.z), h: Math.round(f.h) }, cam: f && __P.fieldCam(f) }) }" | sed 's/^/# /' >> "$out"
measure field ""
measure battle "__P.bombard($K, $SECS)"
ev "() => { __P.acts = []; const w = S.T.towns[$TOWN], L = __P.standing(w, 220).filter(o => o.B.nl >= 2).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z)).slice(0, 6); __P.town = L;
  const v = __P.view(L, 120); return JSON.stringify({ town: $TOWN, ids: L.map(o => o.id), cam: v }) }" | sed 's/^/# /' >> "$out"
measure town "__P.collapses(__P.town, $SECS * .8)"
echo "# written $out"
