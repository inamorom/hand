#!/bin/bash
# usage: run.sh <pr> <script.ts>
S=/tmp/claude-0/-home-user/397a8c1d-aa1c-5bf1-83b0-4e75939828bf/scratchpad
$S/$1/node_modules/.bin/esbuild $S/exp/C/$2 --bundle --platform=node --format=cjs --alias:@core=$S/$1/src/core --alias:@dis=$S/$1/src/composition/disegni --outfile=$S/exp/C/out_$1_${2%.ts}.cjs --log-level=error && node $S/exp/C/out_$1_${2%.ts}.cjs
