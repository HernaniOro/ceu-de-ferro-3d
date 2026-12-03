# Céu de Ferro 3D probe: shared shell helpers (sourced by shoot.sh and fps.sh).
# Isolated browser: its own chrome-devtools-axi session and bridge port, never another agent's.
export CHROME_DEVTOOLS_AXI_SESSION="${CHROME_DEVTOOLS_AXI_SESSION:-cf-predios}"
export CHROME_DEVTOOLS_AXI_PORT="${CHROME_DEVTOOLS_AXI_PORT:-9237}"
# WebGL renderer. Default: ANGLE over EGL on Mesa llvmpipe (several times faster than the bundled SwiftShader on this box).
# PROBE_GL=swiftshader uses Chrome's default software path instead. Flags only apply when the bridge launches the browser:
# after changing PROBE_GL run `chrome-devtools-axi stop` (with the session env above) first.
case "${PROBE_GL:-llvmpipe}" in
  native) export CHROME_DEVTOOLS_AXI_CHROME_ARGS="${CHROME_DEVTOOLS_AXI_CHROME_ARGS:---enable-gpu --ignore-gpu-blocklist}" ;;   # a machine with a real GPU
  swiftshader) export CHROME_DEVTOOLS_AXI_CHROME_ARGS="${CHROME_DEVTOOLS_AXI_CHROME_ARGS:-}" ;;
  *) export CHROME_DEVTOOLS_AXI_CHROME_ARGS="${CHROME_DEVTOOLS_AXI_CHROME_ARGS:---use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist --enable-gpu}" ;;
esac
PROBE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SHOTS_DIR="${SHOTS_DIR:-$HOME/cf-predios-shots}"
VW="${VW:-1280}"; VH="${VH:-720}"
GFX="${GFX:-1}"   # 0 Baixa, 1 Média (the game's default on a real GPU), 2 Alta
A=chrome-devtools-axi

# ev '<js function or expression>': evaluate in the page and print the value. Page code returns JSON.stringify(...) or a plain value;
# axi prints it JSON-encoded (twice for strings), this decodes it. Output is cut by axi at about 8 KB: keep results small.
ev() {
  local out
  out="$($A eval "$1" 2>&1)" || { echo "EVAL-ERROR: $out" >&2; return 1; }
  printf '%s\n' "$out" | node -e '
    let s = require("fs").readFileSync(0, "utf8"); const m = s.match(/^result: (.*)$/m);
    if (!m) { process.stderr.write("EVAL-ERROR: " + s); process.exit(1); }
    let v = JSON.parse(m[1]); for (let i = 0; i < 2 && typeof v === "string"; i++) { try { v = JSON.parse(v); } catch (e) { break; } }
    console.log(typeof v === "string" ? v : JSON.stringify(v));'
}

# open_game <port>: the page fresh (cache-busted) at VWxVH, wait for it to be ready, inject lib.js, start the AI x AI watch.
open_game() {
  local port="$1" i r
  $A open about:blank >/dev/null 2>&1 || true   # starts the bridge and browser if needed; `open <game url>` itself times out (10 s) on this page
  $A resize "$VW" "$VH" >/dev/null
  ev "() => { location.href = 'http://127.0.0.1:${port}/?pack=0${Q:-}&probe=$(date +%s%N)'; return 1 }" >/dev/null
  sleep 3
  for i in $(seq 1 90); do
    r="$(ev "() => String(typeof ready !== 'undefined' && ready === true && typeof startWatch === 'function')" 2>/dev/null || true)"
    [ "$r" = "true" ] && break
    sleep 2
  done
  [ "$r" = "true" ] || { echo "page on port $port never got ready" >&2; return 1; }
  [ "$(ev "$(cat "$PROBE_DIR/lib.js")")" != "" ] || return 1
  ev "() => JSON.stringify(__P.setup({ gfx: ${GFX} }))"
}

# hold_shot <file>: wait until the game sits on a hold (lib.js __P.at), screenshot it, release. Prints "name S.t".
hold_shot() {
  local file="$1" i p
  for i in $(seq 1 600); do
    p="$(ev "() => JSON.stringify(__P.peek())")"
    case "$p" in *'"name"'*) break ;; esac
    sleep .5
  done
  case "$p" in *'"name"'*) ;; *) echo "no hold reached: $p" >&2; return 1 ;; esac
  $A screenshot "$file" >/dev/null
  ev "() => __P.release()" >/dev/null
  echo "$p"
}
