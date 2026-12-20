#!/usr/bin/env bash
# Backup of Coti's databases. coti-backup.timer runs it every night.
# Each file is checked before it is kept, and the last COTI_BACKUPS_MAX are retained.
set -euo pipefail
umask 027

: "${COTI_DATABASES:?}"
TARGET="${COTI_BACKUPS:-/var/backups/coti}"
MAX="${COTI_BACKUPS_MAX:-14}"
date=$(date +%Y-%m-%d_%H%M%S)
failed=0

for pair in $COTI_DATABASES; do # environment=container
  environment=${pair%%=*} container=${pair#*=}
  final="$TARGET/$environment-$date.dump"
  if docker exec "$container" sh -c 'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$final.partial" &&
    docker exec -i "$container" pg_restore --list <"$final.partial" >/dev/null; then
    mv "$final.partial" "$final"
    echo "$environment: $(du -h "$final" | cut -f1) in $final"
    find "$TARGET" -maxdepth 1 -name "$environment-*.dump" | sort -r | tail -n "+$((MAX + 1))" | xargs -r rm --
  else
    rm -f "$final.partial"
    echo "$environment: the backup failed" >&2
    failed=1
  fi
done
exit "$failed"
