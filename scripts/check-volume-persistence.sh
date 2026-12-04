#!/usr/bin/env bash
# Schreibt eine Datei nach /data, startet den Container neu, baut ihn
# wie bei einem Redeploy neu auf und prüft, dass die Datei noch da ist.
# DATA_DIR muss /data sein. Das Volume ist ein Wegwerf-Name, nicht ebook-data.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

if ! docker compose version >/dev/null 2>&1; then
  echo "docker compose fehlt" >&2
  exit 1
fi

export DATA_VOLUME_NAME="ebook-persist-${RANDOM}-$$"
compose=(docker compose -p "$DATA_VOLUME_NAME" -f docker-compose.yml)

cleanup() {
  "${compose[@]}" down --remove-orphans >/dev/null 2>&1 || true
  docker volume rm "$DATA_VOLUME_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Baue und starte. Volume: $DATA_VOLUME_NAME"
"${compose[@]}" up -d --build --wait

marker="bleib-da-$$"
"${compose[@]}" exec -T -u 1001 -e "MARKER=$marker" app \
  node -e 'const fs=require("fs"); fs.mkdirSync("/data/probe",{recursive:true}); fs.writeFileSync("/data/probe/keep.txt", process.env.MARKER);'

echo "Neustart"
"${compose[@]}" restart app
ok=0
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  if "${compose[@]}" exec -T app \
    node -e 'fetch("http://127.0.0.1:3000/api/health").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then
    ok=1
    break
  fi
  sleep 5
done
test "$ok" = 1

read_marker() {
  "${compose[@]}" exec -T -u 1001 app \
    node -e 'process.stdout.write(require("fs").readFileSync("/data/probe/keep.txt","utf8"))'
}

got="$(read_marker)"
test "$got" = "$marker"

echo "Neu erzeugen (Redeploy, Volume bleibt)"
"${compose[@]}" up -d --force-recreate --wait --no-build
got="$(read_marker)"
test "$got" = "$marker"

dir="$("${compose[@]}" exec -T app node -e 'process.stdout.write(process.env.DATA_DIR||"")')"
test "$dir" = "/data"

echo "Volume überlebt Neustart und Recreate. DATA_DIR=/data"
