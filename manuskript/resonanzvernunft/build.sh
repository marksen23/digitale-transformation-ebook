#!/usr/bin/env bash
# Setzt die Kapitel zu einem Manuskript zusammen: Markdown, DOCX, PDF.
# Aufruf: bash manuskript/resonanzvernunft/build.sh
set -euo pipefail
cd "$(dirname "$0")"
OUT=ausgabe; mkdir -p "$OUT"
MD="$OUT/Resonanzvernunft-Manuskript.md"
teil() { printf '\n\n# %s\n\n*%s*\n\n' "$1" "$2"; }
{
  cat titelei.md
  for f in kapitel/*.md; do
    case "$(basename "$f")" in
      01-*) teil "Erster Teil: Herkunft und Ort" "Woher der Begriff kommt und wovon er sich absetzt" ;;
      04-*) teil "Zweiter Teil: Erkennen" "Erste Kritik" ;;
      10-*) teil "Dritter Teil: Handeln" "Zweite Kritik" ;;
      15-*) teil "Vierter Teil: Sein" "Dritte Kritik" ;;
      19-*) teil "Fünfter Teil: Prüfung" "Einwände und offene Fragen" ;;
    esac
    printf '\n\n'; cat "$f"
  done
} > "$MD"
pandoc "$MD" -f markdown -o "$OUT/Resonanzvernunft-Manuskript.docx" --toc --toc-depth=1 \
  -M lang=de-DE -M toc-title=Inhalt
soffice --headless --convert-to pdf --outdir "$OUT" "$OUT/Resonanzvernunft-Manuskript.docx" >/dev/null 2>&1
wc -w "$MD"
