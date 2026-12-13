#!/bin/sh
set -eu

model="$PWD/formal/capacity.qnt"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

verify() {
  port=$(node -e 'const s = require("node:net").createServer(); s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close() })')
  quint verify "$model" --invariant=accounting --max-steps=6 --server-endpoint="localhost:$port" --verbosity=1 --step="$1"
}

verify step
if verify unguardedRetry > retry.log 2>&1 || ! grep -q '^\[violation\]' retry.log; then
  cat retry.log >&2
  echo 'Expected a counterexample when a revoke retry releases another place.' >&2
  exit 1
fi
echo 'Confirmed that a second release on retry breaks accounting.'
