#!/bin/bash
S=/tmp/claude-0/-home-user/397a8c1d-aa1c-5bf1-83b0-4e75939828bf/scratchpad
cd $S/pr17 && node_modules/.bin/esbuild $S/exp/D/$1.ts --bundle --platform=node --format=cjs --outfile=$S/exp/D/$1.cjs --log-level=error && node $S/exp/D/$1.cjs
