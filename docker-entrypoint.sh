#!/bin/sh
# The process drops to the "node" user.
set -e

# Listen on every interface (some hostings set HOSTNAME to the container id).
export HOSTNAME=0.0.0.0

if [ "$(id -u)" = "0" ]; then
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
