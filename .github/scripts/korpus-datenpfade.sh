#!/usr/bin/env bash
# Die EINE Liste der Korpus-Datenpfade. Beide Sync-Richtungen lesen sie:
#   korpus-live → main  (sync-korpus-live.yml, Pull Request)
#   main → korpus-live  (sync-code-to-korpus-live.yml, direkter Push)
#
# Die zweite Richtung überträgt das KOMPLEMENT dieser Liste. Zwei getrennte
# Aufzählungen würden auseinanderlaufen, und ein Pfad, der in der einen
# fehlt und in der anderen steht, wird in beiden Richtungen überschrieben.
# Darum eine Datei, und ein Test, der sie an die Workflows bindet
# (scripts/__tests__/korpusLiveBranch.test.ts).
#
# Aufnahmekriterium: alles, was auf korpus-live entsteht oder wächst —
# Korpus-Texte, Verlaufsdaten und die vom Rebuild committeten Artefakte.
# Wer einem Workflow auf korpus-live einen neuen Ausgabepfad gibt, trägt
# ihn hier ein; der Test schlägt sonst fehl.

# Ganze Bäume: werden beim Sync entfernt und von der Gegenseite geholt,
# damit auch Löschungen im Diff erscheinen.
DATA_TREES=(
  content/resonanzen
  content/history
  client/public/exports
  versions
)

# Einzelne Dateien.
#
# concepts-embeddings.json und philosophers-embeddings.json schreibt
# `build-search-index.ts` im Rebuild auf korpus-live. Sie standen bis
# 23.12.2026 in keiner der beiden Listen: der Glob unten trifft
# `concept-*`, nicht `concepts-*` (bewusst — sonst führe er die
# Begriffs-Embeddings mit). Gemessen waren beide Fassungen an dem Tag
# identisch, weil Embedding-Reuse sie ohne Begriffsänderung nicht neu
# schreibt. Beim nächsten erhobenen Begriff wäre das anders, und ein
# Code-Sync hätte die frischen Vektoren mit main's Stand überschrieben.
DATA_FILES=(
  client/public/werk-chunks.json
  client/public/concepts-embeddings.json
  client/public/philosophers-embeddings.json
  content/admin-config.json
  .github/triggers/regenerate-erkenntnisse
)

# client/public/resonanzen-* und client/public/concept-*.
# NICHT concepts-* — das sind die Begriffs-Embeddings, die oben einzeln
# stehen, und ein Glob auf `concepts-*` träfe nur sie.
is_data_glob() {
  case "$1" in
    client/public/resonanzen-*|client/public/concept-*) return 0 ;;
  esac
  return 1
}

# Wahr, wenn der Pfad Korpus-Daten sind und damit auf korpus-live gehört.
is_data_path() {
  local p="$1" t
  for t in "${DATA_TREES[@]}" "${DATA_FILES[@]}"; do
    [ "$p" = "$t" ] && return 0
    case "$p" in "$t"/*) return 0 ;; esac
  done
  is_data_glob "$p"
}
