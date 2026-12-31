# Eingang: Leser-Eingaben erst nach Freigabe öffentlich

**Status:** Schritte 1 und 2 von 5 gebaut, Schalter aus. Ob der Umbau kommt, ist eine
offene Entscheidung (Markus, mit der rechtlichen Prüfung).
**Datum:** 2026-12-31

## Ausgangslage

`logResonanz` schreibt jede Leser-Eingabe sofort ins öffentliche Repository und
als `raw` in den öffentlichen Index. Am 31.12.2026 waren 210 von 763 Einträgen
`raw`; davon 37 redaktionell und 16 aus dem Leser-Lauf, also 157 fremde
Eingaben. Die KI liest schon heute nur Kuratiertes (`werkRetrieval.ts`).

## Ziel

Neue Eingaben liegen bis zur Freigabe in einem privaten Repository (dem
Eingang). Eine Freigabe kopiert den Eintrag ins öffentliche Repository,
Abgelehntes bleibt privat. Kein neuer Dienst: gleiche GitHub-Schnittstelle,
gleicher Token (er braucht Schreibrecht auf beide Repositories).

## Schritte

| | Inhalt | Stand |
|---|---|---|
| 1 | `EINGANG_REPO` leitet `logResonanz` um, kein Eintrag im öffentlichen Index (`server/lib/eingang.ts`) | gebaut, Schalter aus |
| 2 | Bewerten ohne den öffentlichen Rebuild: der Server rechnet beim Schreiben `corpus_voice`, `concept_voice`, `werk_voice`, `novelty` und die Echos aus einem Embedding (`echoDetector.ts:ingestSignals`) und schreibt sie als `ingest_scores` ins Markdown des Eingangs. Die Rechnung liegt in `shared/voiceScores.ts` und wird vom Rebuild mitbenutzt | gebaut |
| 3 | Auto-Kuratierung und `/admin` lesen Kandidaten aus dem Eingang; Freigabe verschiebt samt `audit_trail` | offen |
| 4 | Leser-Flächen (Wissen, Live, Landkarte, Fragen, Zählungen) und Texte (Hinweis am Feld, Datenschutz, Projektseite, LICENSE) | offen |
| 5 | Altbestand: verschieben oder stehen lassen. Die Versionsgeschichte bleibt in jedem Fall | Entscheidung Markus |

## Messung zu Schritt 2 (31.12.2026, Index von korpus-live)

- `shared/voiceScores.ts` gegen die gespeicherten Werte: 763 von 763 bitgleich,
  `conceptAnchor` 763 von 763 gleich. Der Rebuild rechnet nach dem Umbau also
  dasselbe wie davor.
- Werk-Nähe beim Eingang (Referenz: was damals schon kuratiert war, aus dem
  heutigen Status geschätzt): Median 0,004, höchstens 0,02 neben dem Rebuild-Wert.
  Der niedrigste Wert im `raw`-Pool lag bei 0,67, die Schwelle bei 0,55.
- Echo: beim Eingang kennt ein Eintrag spätere Echos nicht. 5 von 161 `raw`
  würden deshalb freigegeben statt zurückgehalten, jeweils der frühere eines
  ähnlichen Paars; der spätere bleibt zurückgehalten.
- **Nicht gemessen:** ob ein Embedding vom Server dem des Rebuilds gleicht
  (gleicher Text, gleiches Modell laut Code; kein Aufruf ohne Schlüssel möglich).

## Was die Schritte 1 und 2 nicht können

- **Den Schalter vor Schritt 3 zu setzen, lässt jede Eingabe im Eingang liegen.**
  Nichts liest ihn bisher.
- Die Dubletten-Prüfung beim Schreiben vergleicht weiter nur mit dem
  öffentlichen Index und dem Arbeitsspeicher. Zwei gleiche Fragen im Abstand
  von mehr als der Speicherfrist landen beide im Eingang.
- Der Leser-Lauf bekommt keine Ausnahme: seine Kopfzeile ist fälschbar.
- Redaktionelle Antworten laufen nicht über `logResonanz` und sind nicht betroffen.

## Offene Fragen

- Wie viele offene Fragen in `/fragen` stammen aus `raw`-Einträgen und fielen weg?
- Was kosten Actions-Läufe in einem privaten Repository bei diesem Aufkommen?
- Der geteilte Frontmatter-Parser liefert verschachtelte Werte als Zeichenketten. Schritt 3 muss `readIngestScores` (`server/lib/eingang.ts`) benutzen, nicht `fm.ingest_scores` direkt.
- Echo und novelty prüfen nur gegen den öffentlichen Korpus, nicht gegen andere Einträge im Eingang.
