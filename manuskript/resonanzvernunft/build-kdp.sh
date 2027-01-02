#!/usr/bin/env bash
# Baut die KDP-Dateien: EPUB (Kindle) und Druck-PDF (Taschenbuch 5,5 × 8,5 Zoll).
# Dazu der Umschlag für das Taschenbuch und das Titelbild für das eBook.
# Voraussetzung: pandoc, pdftoppm, python3 mit weasyprint (pip install weasyprint).
# Autor und Papier: AUTOR="Vorname Nachname" PAPIER=weiss|creme bash build-kdp.sh
# Aufruf: bash manuskript/resonanzvernunft/build-kdp.sh
set -euo pipefail
cd "$(dirname "$0")"
bash build.sh >/dev/null
MD=ausgabe/Resonanzvernunft-Manuskript.md
pandoc "$MD" -f markdown -t html5 --section-divs --toc --toc-depth=1 \
  --template=kdp/druck.html.tpl -M lang=de-DE -o kdp/druck.html
SEITEN=$(python3 -c "
from weasyprint import HTML
d = HTML('kdp/druck.html').render()
d.write_pdf('ausgabe/Resonanzvernunft-Druck.pdf')
print(len(d.pages))
")
rm kdp/druck.html
echo "Druck-PDF: $SEITEN Seiten"
python3 kdp/umschlag.py "$SEITEN"
pandoc "$MD" -f markdown -o ausgabe/Resonanzvernunft.epub --epub-cover-image=ausgabe/Resonanzvernunft-Titelbild.jpg --toc --toc-depth=1 \
  --split-level=1 --css=kdp/ebook.css -M lang=de-DE -M toc-title=Inhalt
