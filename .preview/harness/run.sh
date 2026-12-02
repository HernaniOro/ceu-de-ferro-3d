#!/usr/bin/env bash
# run.sh <worktree> <outdir> [field|town|battle|shots ...]   (see README.md; env knobs in harness.js's header)
set -euo pipefail
HERE="$(dirname "$(readlink -f "$0")")"
exec node "$HERE/harness.js" "$@"
