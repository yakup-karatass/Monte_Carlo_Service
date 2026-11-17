#!/usr/bin/env bash
# Runs the validation suite and writes app/public/validation/report.json (ValidationReport).
#   bash scripts/validate.sh            (from anywhere; npm: "validate")
# Steps (each suite writes machine-readable results into $out; a failing suite does not stop
# the others, its missing cases are reported as failed):
#   1. wasm build + golden check (scripts/build-engine.sh)      -> wasm.json   (skip: SKIP_BUILD=1)
#   2. cargo tests (V1-V13, Student-t, replay)                  -> case-*.json, convergence-V7.json
#   3. engine-bench --json                                      -> benchmarks-native.jsonl
#   4. engine-calibrate on the current bundled snapshot (§8)    -> calibration.json
#   5. pytest reference (V11, all models)                       -> case-V11*.json
#   6. vitest V8 coverage on the wasm engine                    -> case-V8.json
#   7. scripts/build-report.mjs                                 -> app/public/validation/report.json
# Exit status: non-zero if any case failed.
# Env: VALIDATION_ENV (environment text in the report), PYTHON (interpreter with numpy+pytest).
set -uo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
out="$root/validation/out"
rm -rf "$out" && mkdir -p "$out"
export VALIDATION_OUT="$out"
declare -A suites=()

run_suite() { # name, command...
  local name="$1"; shift
  echo "== $name: $*"
  if "$@"; then suites[$name]=pass; else suites[$name]=fail; fi
}

if [ "${SKIP_BUILD:-0}" = "1" ]; then
  node validation/wasm_golden.mjs --json "$out/wasm.json" && suites[wasm]=pass || suites[wasm]=fail
else
  SKIP_WASM_GOLDEN=1 bash scripts/build-engine.sh || { echo "engine build failed"; exit 1; }
  run_suite wasm node validation/wasm_golden.mjs --json "$out/wasm.json"
fi

run_suite cargo bash -c "cd engine && cargo test --release"
(cd engine && cargo run --release --quiet --bin engine-bench -- --json) > "$out/benchmarks-native.jsonl" \
  || echo "benchmark failed (report will have no native benchmarks)"

# Calibration on every current bundled snapshot; the rows are concatenated (each note names its snapshot).
snapshots="$(node -e '
  const m = require("./app/public/data/manifest.json");
  for (const s of m.filter((e) => e.status === "current")) console.log("app/public/data/" + s.file);
')"
rows=()
for snapshot in $snapshots; do
  if json="$(cd engine && cargo run --release --quiet --bin engine-calibrate -- "../$snapshot")"; then
    rows+=("$json")
  else
    echo "calibration failed for $snapshot"
  fi
done
if [ ${#rows[@]} -gt 0 ]; then
  printf '%s\n' "${rows[@]}" | node -e '
    const text = require("fs").readFileSync(0, "utf8");
    const arrays = text.split(/\n(?=\[)/).map((t) => JSON.parse(t));
    process.stdout.write(JSON.stringify(arrays.flat(), null, 2));
  ' > "$out/calibration.json"
fi

python="${PYTHON:-}"
for candidate in reference/.venv/Scripts/python reference/.venv/bin/python python3 python; do
  [ -n "$python" ] && break
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c "import numpy, pytest" 2>/dev/null; then python="$candidate"; fi
done
case "$python" in reference/*) python="$root/$python" ;; esac
if [ -n "$python" ]; then
  run_suite pytest bash -c "cd reference && \"$python\" -m pytest -q -rf"
else
  echo "== pytest: skipped (no Python with numpy and pytest; set PYTHON)"
  suites[pytest]=skipped
fi

run_suite vitest bash -c "cd app && VALIDATION_SLOW=1 npx vitest run src/sim/coverage.validation.test.ts"

{
  echo "{"
  first=1
  for name in "${!suites[@]}"; do
    [ $first = 1 ] || echo ","
    printf '  "%s": "%s"' "$name" "${suites[$name]}"
    first=0
  done
  echo; echo "}"
} > "$out/suites.json"

env_text="${VALIDATION_ENV:-local $(uname -s) $(uname -m), $(rustc --version 2>/dev/null | cut -d' ' -f1-2)}"
commit="$(git rev-parse --short HEAD 2>/dev/null || true)"
VALIDATION_ENV="$env_text" GIT_COMMIT="$commit" node scripts/build-report.mjs "$out" app/public/validation/report.json
