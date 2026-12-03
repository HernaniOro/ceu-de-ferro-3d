#!/usr/bin/env bash
# shoot.sh <port> <outprefix>: screenshots of a building being damaged and collapsing in the real game (AI x AI watch, free camera).
#   <outprefix>: a path prefix; relative ones go under $SHOTS_DIR (default /home/hernani/firstmate/data/cf-predios/shots).
# Env: N=1 (buildings collapsed at once: 1, or 4 = the picked one and its 3 nearest neighbours)
#      MODE=down (bldDown(o) on each) | blast (one big explode() at each building's centre instead)
#      TOWN=0 (town index), BID=<object id> (force a building), GFX=1, VW/VH=1280/720, FAST=4 (game speed between shots), PROBE_GL (see common.sh)
#      TIMES="0.15 0.6 1.5 3 8" (game seconds after the collapse)
# Writes <outprefix>-intact.png, -damaged.png, -t0.15.png ... and <outprefix>.txt (S.t of each shot, the building, the camera).
set -euo pipefail
source "$(dirname "$0")/common.sh"
port="${1:?usage: shoot.sh <port> <outprefix>}"; pre="${2:?usage: shoot.sh <port> <outprefix>}"
case "$pre" in /*) ;; *) pre="$SHOTS_DIR/$pre" ;; esac
mkdir -p "$(dirname "$pre")"
N="${N:-1}"; MODE="${MODE:-down}"; TOWN="${TOWN:-0}"; FAST="${FAST:-4}"; TIMES="${TIMES:-0.15 0.6 1.5 3 8}"
rep="$pre.txt"; : > "$rep"
say() { echo "$*" | tee -a "$rep"; }

say "# shoot.sh port=$port N=$N MODE=$MODE TOWN=$TOWN GFX=$GFX $(date -Is)"
say "setup $(open_game "$port")"
pick="$(ev "() => { const o = ${BID:+__P.byId(${BID}) ||} __P.pick(${TOWN}); __P.o = o; __P.list = __P.neighbours(o, ${N}); __P.fast = ${FAST};
  return JSON.stringify({ target: __P.info(o), group: __P.list.map(q => q.id), cam: __P.view(__P.list) }) }")"
say "pick $pick"
case "$pick" in *'"target"'*) ;; *) echo "no building picked" >&2; exit 1 ;; esac

# intact: a few frames after the camera moved (the town's near detail is built round the camera)
ev "() => __P.at('intact', S.t + 0.12)" >/dev/null
say "intact $(hold_shot "$pre-intact.png")"

# damaged: shell bursts (HITS, default 5) on the face looking at the camera, then 2.5 game s for the smoke to thin
say "damage $(ev "() => JSON.stringify(__P.damage(__P.o, ${HITS:-5}, 8, ${HITDMG:-200}))")"
ev "() => __P.at('damaged', S.t + 2.5)" >/dev/null
say "damaged $(hold_shot "$pre-damaged.png")"
say "after-damage $(ev "() => JSON.stringify(__P.damage(__P.o, 0))")"

# the collapse, and the shots after it in game time
if [ "$MODE" = blast ]; then
  t0="$(ev "() => { const t0 = S.t; for (const o of __P.list) explode(o.x, o.y + o.hh * .3, o.z, Math.max(o.hw, o.hd) * 1.5 + 10, 3000, null, -1, 1, 1, 500); return t0 }")"
else
  t0="$(ev "() => { const t0 = S.t; for (const o of __P.list) bldDown(o); return t0 }")"
fi
say "collapse t0=$t0 states $(ev "() => JSON.stringify(__P.list.map(o => S.os[o.id]))")"
for dt in $TIMES; do ev "() => __P.at('t$dt', $t0 + $dt)" >/dev/null; done
for dt in $TIMES; do say "t+$dt $(hold_shot "$pre-t$dt.png")"; done
say "done $(ev "() => JSON.stringify({ t: +S.t.toFixed(2), states: __P.list.map(o => S.os[o.id]), log: __P.log.slice(-5) })")"
ls -1 "$pre"-*.png | tee -a "$rep"
