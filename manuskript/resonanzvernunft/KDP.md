# KDP-Unterlagen

Bauen: `bash manuskript/resonanzvernunft/build-kdp.sh` (braucht pandoc und `pip install weasyprint`).

## Dateien

- `ausgabe/Resonanzvernunft.epub` – Kindle-eBook, Inhaltsverzeichnis auf Kapitelebene, Sprache Deutsch.
- `ausgabe/Resonanzvernunft-Druck.pdf` – Buchblock für das Taschenbuch: 5,5 × 8,5 Zoll (13,97 × 21,59 cm), ohne Beschnitt, 259 Seiten, Schriften eingebettet, Innensteg 0,8 Zoll, Außensteg 0,6 Zoll.

## Vor dem Hochladen

1. **Platzhalter ersetzen:** `[Autorenname]` in `titelei.md` (Titelseite, EPUB-Metadaten) und im Vorwort; `[Ort, Datum]` im Vorwort; `[Jahr]`, Impressum und ISBN in `kdp/druck.html.tpl`. Danach neu bauen. Die Impressumsseite fehlt im EPUB noch.
2. **Umschlag fehlt.** KDP verlangt für das Taschenbuch ein eigenes Umschlag-PDF (Vorderseite, Rücken, Rückseite); die Rückenbreite hängt von Seitenzahl und Papier ab und wird im KDP-Umschlagrechner ermittelt. Für das eBook braucht es ein Titelbild.
3. **Vorschau prüfen.** Die Stege sind großzügig über dem gewählt, was KDP nach meinem Kenntnisstand für diesen Umfang verlangt; maßgeblich ist die Prüfung im KDP-Vorschau-Werkzeug. Das EPUB ist nicht mit epubcheck geprüft (hier nicht installiert).
4. **KI-Angabe.** KDP fragt beim Anlegen des Titels, ob Texte KI-generiert sind. Für dieses Manuskript ist das zu bejahen.
5. **Inhaltlich** gilt weiter, was im Exposé unter „Stand des Manuskripts“ steht: Prüfliste und Nachweise.

## Klappentext (Vorschlag)

Die Debatte über künstliche Intelligenz vergleicht zwei fertige Größen, Mensch und Maschine, und fragt, wer was kann. Dieses Buch fragt, was zwischen beiden geschieht.

Wer mit einem Sprachmodell an einem Text, einer Diagnose oder einer Rechtsfrage arbeitet, kennt die Erfahrung: Am Ende steht ein Gedanke, der weder im eigenen Entwurf noch in der Ausgabe der Maschine stand. „Resonanzvernunft“ nimmt diese Erfahrung ernst. Im Anschluss an Hartmut Rosa und in Abgrenzung von ihm entwickelt das Buch drei Bedingungen, unter denen eine Maschine antwortet und nicht bloß ein Echo gibt: Das Gegenüber muss Widerstand bieten, der Mensch muss sich irritieren lassen, und der Ausgang muss offen sein.

Aus diesen drei Bedingungen folgt eine Kritik an digitalen Architekturen, die Reibung, Pausen und Überraschung beseitigen, ein Resonanzimperativ als Maßstab für ihre Gestaltung und die These, dass die Maschine antworten kann, ohne etwas zu meinen. Das Buch macht die Einwände gegen sich selbst stark und sagt am Ende, was es nicht zeigen konnte.

## Schlagwörter (Vorschlag, sieben Felder)

Philosophie der künstlichen Intelligenz · Resonanz · Technikphilosophie · Mensch und Maschine · Digitalisierung Ethik · Erkenntnistheorie · Hartmut Rosa

## Kategorien (Vorschlag)

Philosophie – Erkenntnistheorie; Philosophie – Ethik; Technik und Gesellschaft. Die genauen Kategorienamen im KDP-Formular habe ich nicht nachgeschlagen.
