#!/usr/bin/env bash
# En otra computadora: trae los respaldos del servidor y avisa si el último ya es viejo.
# Uso: copiar-respaldos.sh usuario@servidor ~/Respaldos/coti
set -euo pipefail
umask 077

ORIGEN="${1:?falta usuario@servidor}" DESTINO="${2:?falta la carpeta de destino}"
mkdir -p "$DESTINO"

avisar() {
  echo "$1" >&2
  command -v notify-send >/dev/null && notify-send -u critical 'Respaldo de Coti' "$1" || true
  exit 1
}

rsync -rt --chmod=D700,F600 --include='*.dump' --exclude='*' \
  -e 'ssh -o BatchMode=yes -o ConnectTimeout=20' "$ORIGEN:/var/backups/coti/" "$DESTINO/" ||
  avisar "No pude copiar los respaldos del servidor."

for ambiente in ${COTI_AMBIENTES:-produccion}; do
  [[ -n $(find "$DESTINO" -name "$ambiente-*.dump" -mtime -3 -print -quit) ]] ||
    avisar "El último respaldo de $ambiente tiene más de 3 días."
done

# El servidor guarda dos semanas; aquí, tres meses.
find "$DESTINO" -maxdepth 1 -name '*.dump' -mtime +90 -delete
