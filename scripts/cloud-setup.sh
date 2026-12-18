#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile
# The workspace package exports lib/index.js, which is intentionally gitignored.
contract=packages/util/token-monitor-contract
pnpm exec tsc -p "$contract" --outDir "$contract/lib" --declarationDir "$contract/lib/types"
