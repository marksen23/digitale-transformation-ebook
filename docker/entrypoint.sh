#!/bin/sh
# Volume /data kommt von Docker als root. Der Server läuft als appuser
# (UID 1001), dieselben Dateien wie DATA_DIR. chown nur auf den Mountpunkt,
# nicht rekursiv: die Dateien legt der Prozess selbst an.
set -eu
mkdir -p /data
if [ "$(id -u)" = 0 ]; then
  chown 1001:1001 /data
  exec setpriv --reuid=1001 --regid=1001 --init-groups --inh-caps=-all \
    node dist/index.js
fi
exec node dist/index.js
