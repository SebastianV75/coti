#!/usr/bin/env bash
# On another computer: pulls the server's backups and warns if the latest one is already old.
# Usage: copy-backups.sh user@server ~/Respaldos/coti
set -euo pipefail
umask 077

SOURCE="${1:?missing user@server}" TARGET="${2:?missing the target folder}"
mkdir -p "$TARGET"

alert() {
  echo "$1" >&2
  command -v notify-send >/dev/null && notify-send -u critical 'Coti backup' "$1" || true
  exit 1
}

rsync -rt --chmod=D700,F600 --include='*.dump' --exclude='*' \
  -e 'ssh -o BatchMode=yes -o ConnectTimeout=20' "$SOURCE:/var/backups/coti/" "$TARGET/" ||
  alert "Could not copy the backups from the server."

for environment in ${COTI_ENVIRONMENTS:-produccion}; do
  [[ -n $(find "$TARGET" -name "$environment-*.dump" -mtime -3 -print -quit) ]] ||
    alert "The latest backup of $environment is more than 3 days old."
done

# The server keeps two weeks; here, three months.
find "$TARGET" -maxdepth 1 -name '*.dump' -mtime +90 -delete
