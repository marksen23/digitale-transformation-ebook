# Eingang: Leser-Eingaben erst nach Freigabe öffentlich

**Status:** Schritt 1 von 5 gebaut, Schalter aus. Ob der Umbau kommt, ist eine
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
| 2 | Bewerten ohne den öffentlichen Rebuild: `corpusVoiceScore`, `werkVoiceScore`, `conceptVoiceScore`, Echo und Dubletten rechnet heute `build-resonanzen-index.ts` für jeden Eintrag. Für den Eingang muss das beim Schreiben auf dem Server oder in einem Lauf im privaten Repository geschehen | offen |
| 3 | Auto-Kuratierung und `/admin` lesen Kandidaten aus dem Eingang; Freigabe verschiebt samt `audit_trail` | offen |
| 4 | Leser-Flächen (Wissen, Live, Landkarte, Fragen, Zählungen) und Texte (Hinweis am Feld, Datenschutz, Projektseite, LICENSE) | offen |
| 5 | Altbestand: verschieben oder stehen lassen. Die Versionsgeschichte bleibt in jedem Fall | Entscheidung Markus |

## Was Schritt 1 nicht kann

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
- Muss das Freigabe-Gate nach Schritt 2 neu vermessen werden (`pnpm verify:auto-curate`)?
