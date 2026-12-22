#!/bin/bash
# usage: run.sh <copy> <file.ts>
S=/tmp/claude-0/-home-user/397a8c1d-aa1c-5bf1-83b0-4e75939828bf/scratchpad
cd $S/$1 && NODE_PATH=$S/$1/node_modules node_modules/.bin/esbuild $S/exp/E/$2 --bundle --platform=node --format=cjs --alias:@=$S/$1/src --log-level=error --outfile=$S/exp/E/out-$1-${2%.ts}.cjs && node $S/exp/E/out-$1-${2%.ts}.cjs
