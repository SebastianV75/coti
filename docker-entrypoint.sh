#!/bin/sh
# Los volúmenes nuevos (Railway, docker -v) suelen montarse como root. Se
# arregla el dueño de la carpeta de datos y el proceso baja al usuario "node".
set -e

# Escuchar en todas las interfaces (algunos hostings fijan HOSTNAME al id del contenedor).
export HOSTNAME=0.0.0.0

DATA_DIR="${COTI_DATA_DIR:-/data}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR/.cache"
  chown -R node:node "$DATA_DIR"
  exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi

mkdir -p "$DATA_DIR/.cache"
exec "$@"
