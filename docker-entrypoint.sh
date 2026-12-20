#!/bin/sh
# New volumes (docker -v) are usually mounted as root. The owner of the
# data folder is fixed and the process drops to the "node" user.
set -e

# Listen on every interface (some hostings set HOSTNAME to the container id).
export HOSTNAME=0.0.0.0

DATA_DIR="${COTI_DATA_DIR:-/data}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR/.cache"
  chown -R node:node "$DATA_DIR"
  exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi

mkdir -p "$DATA_DIR/.cache"
exec "$@"
