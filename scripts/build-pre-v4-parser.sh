#!/bin/sh
# Builds the parser as it was at b179f90, the last commit whose parser read pre-v4 syntax, and prints the path of the
# built parser. The migrator's preV4Fixtures.test.ts reads a new fixture with it to write the fixture's reference:
#
#   WRITE_REFERENCES=$(scripts/build-pre-v4-parser.sh) yarn test packages/xd-crossword-migrator/src/preV4Fixtures.test.ts
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
out="${TMPDIR:-/tmp}/xd-pre-v4-parser"
parser="$out/index.js"

if [ ! -f "$parser" ]; then
  checkout="$out-checkout"
  rm -rf "$out" "$checkout"
  git -C "$root" worktree add --detach "$checkout" b179f90 >/dev/null 2>&1
  (cd "$checkout/packages/xd-crossword-tools-parser" && node "$root/node_modules/tsup/dist/cli-default.js" src/index.ts --format cjs --out-dir "$out" >/dev/null 2>&1)
  git -C "$root" worktree remove --force "$checkout"
fi
echo "$parser"
