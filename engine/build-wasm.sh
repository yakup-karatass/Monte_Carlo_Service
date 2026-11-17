#!/usr/bin/env bash
# Kept for old instructions; the build lives in scripts/build-engine.sh.
set -euo pipefail
exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/scripts/build-engine.sh" "$@"
