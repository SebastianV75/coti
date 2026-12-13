#!/usr/bin/env bash
# Arranca el build de producción en modo demo con datos sembrados. Uso: scripts/perf/serve.sh <puerto> <carpeta-datos>
set -euo pipefail
port="${1:-3204}"; dir="${2:?Uso: serve.sh <puerto> <carpeta-datos>}"
rm -rf "$dir"; node scripts/perf/seed.mjs "$dir" 300 >/dev/null
unset ANTHROPIC_API_KEY
export COTI_DATA_DIR="$dir"
exec pnpm exec next start -p "$port"
