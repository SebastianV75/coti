#!/usr/bin/env bash
# Vuelve a desplegar en Coolify cuando GitHub publicó una imagen nueva.
# Lo corre coti-desplegar.timer. Guarda la última imagen enviada de cada etiqueta, así que
# un despliegue que falla no se repite solo: se arregla y se lanza a mano en Coolify.
set -euo pipefail

: "${COOLIFY_URL:?}" "${COOLIFY_TOKEN:?}" "${COTI_IMAGEN:?}" "${COTI_APPS:?}"
REGISTRO="${COTI_REGISTRO:-https://ghcr.io}"
ESTADO="${STATE_DIRECTORY:-/var/lib/coti}"

pase=$(curl -fsS --max-time 20 "$REGISTRO/token?scope=repository:$COTI_IMAGEN:pull" | jq -er .token)
fallo=0

for par in $COTI_APPS; do # etiqueta=uuid-de-la-app
  etiqueta=${par%%=*} app=${par#*=}
  huella=$(curl -fsSI --max-time 20 -H "Authorization: Bearer $pase" \
    -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' \
    "$REGISTRO/v2/$COTI_IMAGEN/manifests/$etiqueta" |
    tr -d '\r' | awk 'tolower($1) == "docker-content-digest:" { print $2 }') || huella=
  if [[ $huella != sha256:* ]]; then
    echo "$etiqueta: no pude leer la imagen publicada" >&2
    fallo=1
    continue
  fi
  anterior=$(cat "$ESTADO/$etiqueta" 2>/dev/null || true)
  [[ $huella == "$anterior" ]] && continue

  # El token va por la entrada estándar para que no se vea en la lista de procesos.
  if curl -fsS --max-time 30 -o /dev/null -X POST -K - \
    -H 'Content-Type: application/json' -d "{\"uuid\":\"$app\"}" \
    "$COOLIFY_URL/api/v1/deploy" <<<"header = \"Authorization: Bearer $COOLIFY_TOKEN\""; then
    echo "$huella" >"$ESTADO/$etiqueta"
    echo "$etiqueta: desplegando $huella"
  else
    echo "$etiqueta: Coolify no aceptó el despliegue" >&2
    fallo=1
  fi
done
exit "$fallo"
