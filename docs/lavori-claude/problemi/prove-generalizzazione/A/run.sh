cd "$(dirname "$0")"; ../../pr17/node_modules/.bin/esbuild $1.ts --bundle --platform=node --format=cjs --log-level=warning --outfile=$1.cjs && node $1.cjs
