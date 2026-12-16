#!/usr/bin/env bash
# Respaldo de las bases de Coti. Lo corre coti-respaldo.timer cada noche.
# Cada archivo se revisa antes de guardarse y se conservan los últimos COTI_RESPALDOS_MAX.
set -euo pipefail
umask 027

: "${COTI_BASES:?}"
DESTINO="${COTI_RESPALDOS:-/var/backups/coti}"
MAX="${COTI_RESPALDOS_MAX:-14}"
fecha=$(date +%Y-%m-%d_%H%M%S)
fallo=0

for par in $COTI_BASES; do # ambiente=contenedor
  ambiente=${par%%=*} contenedor=${par#*=}
  final="$DESTINO/$ambiente-$fecha.dump"
  if docker exec "$contenedor" sh -c 'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$final.parcial" &&
    docker exec -i "$contenedor" pg_restore --list <"$final.parcial" | grep 'TABLE DATA' >/dev/null; then
    mv "$final.parcial" "$final"
    echo "$ambiente: $(du -h "$final" | cut -f1) en $final"
    find "$DESTINO" -maxdepth 1 -name "$ambiente-*.dump" | sort -r | tail -n "+$((MAX + 1))" | xargs -r rm --
  else
    rm -f "$final.parcial"
    echo "$ambiente: el respaldo falló" >&2
    fallo=1
  fi
done
exit "$fallo"
