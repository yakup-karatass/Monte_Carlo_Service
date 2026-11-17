#!/usr/bin/env bash
# Builds the wasm engine for the app and archives the versioned .wasm (ADR-011).
#   bash scripts/build-engine.sh            (from anywhere; npm: "build:engine")
# 1. wasm-pack -> app/src/engine-pkg/ (generated glue + engine_bg.wasm; the workers import it)
# 2. copy -> app/public/engine/engine-<version>.wasm (kept so old fingerprints stay verifiable)
# 3. node validation/wasm_golden.mjs: the wasm build reproduces the native golden vectors (V13)
# The archived file's SHA-256 is recorded in app/public/engine/SHA256SUMS (SEC-11; check with
# `node scripts/wasm-hashes.mjs check`). Local paths are remapped so the binary does not embed
# the builder's home directory or checkout path.
# Set SKIP_WASM_GOLDEN=1 to skip step 3.
set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
to_native() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
cargo_home="${CARGO_HOME:-$HOME/.cargo}"
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$(to_native "$cargo_home")=/cargo --remap-path-prefix=$(to_native "$root")=/src"
wasm-pack build engine --release --target web --out-dir ../app/src/engine-pkg
version="$(sed -n 's/^version = "\(.*\)"$/\1/p' engine/Cargo.toml | head -1)"
mkdir -p app/public/engine
cp app/src/engine-pkg/engine_bg.wasm "app/public/engine/engine-${version}.wasm"
echo "archived app/public/engine/engine-${version}.wasm"
node scripts/wasm-hashes.mjs record "$version"
if [ "${SKIP_WASM_GOLDEN:-0}" != "1" ]; then
  node validation/wasm_golden.mjs
fi
