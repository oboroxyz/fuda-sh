#!/bin/sh
set -eu
cd formal
version=$(cut -d: -f2 lean-toolchain)
release="lean-${version#v}-linux"
cache="../node_modules/.cache/$release"

if command -v lean >/dev/null; then
  compiler=lean
elif [ "$(uname -s)-$(uname -m)" = Linux-x86_64 ]; then
  compiler="$cache/bin/lean"
  if [ ! -x "$compiler" ]; then
    mkdir -p ../node_modules/.cache
    work=$(mktemp -d ../node_modules/.cache/lean.XXXXXX)
    trap 'rm -rf "$work"' EXIT
    curl --fail --location --retry 3 \
      "https://github.com/leanprover/lean4/releases/download/$version/$release.tar.zst" \
      -o "$work/lean.tar.zst"
    echo "b14f5e5159219dd1a1956c3b806813319f5e94ccd5bdfd56f54520609a5bb5ec  $work/lean.tar.zst" | sha256sum --check
    tar -xf "$work/lean.tar.zst" -C "$work"
    mv -T "$work/$release" "$cache" || test -x "$compiler"
  fi
else
  echo "Install Elan to use the Lean version pinned in formal/lean-toolchain." >&2
  exit 1
fi

case "$("$compiler" --version)" in
  "Lean (version ${version#v},"*) ;;
  *) echo "Expected Lean $version. Check formal/lean-toolchain." >&2; exit 1 ;;
esac
"$compiler" -DwarningAsError=true Capacity.lean
