#!/usr/bin/env bash
# Genera una foto de prueba de celular (~4000x3000, varios MB). Uso: scripts/perf/make-photo.sh <salida.jpg>
set -euo pipefail
out="${1:?Uso: make-photo.sh <salida.jpg>}"
ffmpeg -y -loglevel error -f lavfi -i "testsrc2=s=4000x3000:r=1,noise=alls=40:allf=t+u" -frames:v 1 -q:v 3 "$out"
ls -l "$out" | awk '{printf "%.1f MB\n", $5/1048576}'
