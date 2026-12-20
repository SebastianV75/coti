#!/usr/bin/env bash
# Generates a phone-like test photo (~4000x3000, several MB). Usage: scripts/perf/make-photo.sh <output.jpg>
set -euo pipefail
out="${1:?Usage: make-photo.sh <output.jpg>}"
ffmpeg -y -loglevel error -f lavfi -i "testsrc2=s=4000x3000:r=1,noise=alls=40:allf=t+u" -frames:v 1 -q:v 3 "$out"
ls -l "$out" | awk '{printf "%.1f MB\n", $5/1048576}'
