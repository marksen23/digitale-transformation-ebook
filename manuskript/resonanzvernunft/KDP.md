# KDP-Unterlagen

Bauen: `bash manuskript/resonanzvernunft/build-kdp.sh` (braucht pandoc und `pip install weasyprint`).

## Dateien

- `ausgabe/Resonanzvernunft.epub` – Kindle-eBook mit eingebettetem Titelbild, Inhaltsverzeichnis auf Kapitelebene, Sprache Deutsch.
- `ausgabe/Resonanzvernunft-Titelbild.jpg` – Titelbild für das eBook, 1600 × 2560 Pixel; wird bei KDP getrennt hochgeladen.
- `ausgabe/Resonanzvernunft-Druck.pdf` – Buchblock für das Taschenbuch: 5,5 × 8,5 Zoll (13,97 × 21,59 cm), ohne Beschnitt, 301 Seiten, Schriften eingebettet, Innensteg 0,8 Zoll, Außensteg 0,6 Zoll.
- `ausgabe/Resonanzvernunft-Umschlag-Taschenbuch.pdf` – Umschlag in einem Stück (Rückseite, Rücken, Vorderseite) mit 0,125 Zoll Beschnitt ringsum, 11,8355 × 8,75 Zoll.

## Umschlag

Gerechnet ist mit 302 Seiten (KDP rundet auf eine gerade Zahl) und weißem Papier: Rückenbreite 0,6801 Zoll. Für cremefarbenes Papier `PAPIER=creme` setzen, dann wird der Rücken 0,755 Zoll breit. Die Faktoren je Seite (0,002252 und 0,0025 Zoll) stammen aus meinem Gedächtnis und sind nicht nachgeschlagen: vor dem Hochladen die Rückenbreite im KDP-Umschlagrechner gegenprüfen. Ändert sich die Seitenzahl, rechnet das Skript den Rücken neu.

Der Rückentext läuft von unten nach oben, wie bei deutschen Verlagen üblich. Unten rechts auf der Rückseite ist Platz für den Strichcode gelassen, den KDP selbst einsetzt. Das Motiv, zwei Kreise mit leuchtender Schnittfläche, ist gezeichnet und nutzt kein fremdes Bildmaterial; die Schrift ist Caladea (freie Lizenz).

## Vor dem Hochladen

1. **Platzhalter ersetzen:** `[Ort, Datum]` im Vorwort; `[Jahr]`, Impressum und ISBN in `kdp/druck.html.tpl`. Der Autorenname ist gesetzt (Markus Oehring, wie im README von resonanzvernunft.com); ein anderer Name geht über `AUTOR="…" bash build-kdp.sh` und `titelei.md`. Die Impressumsseite fehlt im EPUB noch.
2. **Rückenbreite gegenprüfen** (siehe oben).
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
