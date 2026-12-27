# Persona-Lauf

Der Leser-Lauf läuft seit Ende Dezember 2026 im Repo:
`.github/workflows/leser-lauf.yml` startet jeden zweiten Tag
`scripts/leser-lauf.ts` (Auswahl und Prüfung in
`scripts/lib/leser-lauf-utils.ts`). Davor startete ihn ein Bot von außen; als
der stehenblieb (letzter Lauf 19.12.2026), war das hier nicht zu sehen.

```bash
pnpm leser-lauf            # Plan und Lesertexte zeigen, nichts abschicken
pnpm leser-lauf --senden   # abschicken
```

- Die Texte schreibt `gemini-2.5-pro`. Die Repo-Variable `LESER_BACKEND=claude`
  wechselt zu Claude.
- Jeder Eintrag trägt `context_meta.leser_lauf` mit Datum und Laufnummer. So
  bleiben erfundene Leserfragen von echten unterscheidbar. Ältere Einträge des
  Bots haben das Kennzeichen nicht.
- Der Lauf ist rot, wenn eine Anfrage scheitert oder weniger Einträge auf
  `korpus-live` ankommen, als beantwortet wurden.
- Die Commits des Laufs tragen `[skip ci]`. Den Rebuild startet der Lauf am Ende
  selbst, einmal für alle Einträge und auch dann, wenn er rot ist.

In diesem Ordner liegen nur noch die alte Vorlage und ihre Dichte-Zählung.

## Was ein Lauf tut

Ein Lauf geht die öffentlichen Lese-Flächen ab. Jede Antwort schreibt der
Server als `log(resonanz)` nach `content/resonanzen/raw/{endpoint}/…`,
sobald auf Render `GITHUB_TOKEN` gesetzt ist. Nach dem letzten Eintrag baut
`validate-corpus` den Index neu.

Übliche Flächen, alle schon rate-limited:

| Fläche | Route |
|---|---|
| Begriffspaar, Triade | `POST /api/analyse-cluster` |
| Pfad | `POST /api/analyse-path` |
| Dialog, Weiterdenken | `POST /api/weiterdenken` |
| Graph-Chat | `POST /api/graph-chat` |
| Enkidu | `POST /api/enkidu` |
| Passage | `POST /api/passage-resonanz` |
| Kapitel | `POST /api/ask` |

`POST /api/translate` ist kein Korpus-Beitrag und gehört nicht in den Lauf.

## Tageszeiten auf `main` (UTC)

| Uhrzeit | Lauf |
|---|---|
| 01:43, jeden zweiten Tag | Leser-Lauf |
| 03:00 | History-Snapshot |
| 04:00 | Auto-Kuratierung, nur mit Repo-Secret `ADMIN_TOKEN` |
| Sonntag 05:00 | Erkenntnisse neu erzeugen |
| 06:30 | Frische-Alarm: kein neuer `log(resonanz)` seit über 48 Stunden öffnet ein Issue mit Label `monitoring` |

## Diese Vorlage

`plan.example.json` ist ein Beispiel mit echten Begriffs-ids und ohne Texte,
die jemand gesagt hat. Prüfen und die Zählung anzeigen:

```bash
pnpm exec tsx tools/persona-run/run.ts
```

Dieselbe Zählung nach `snapshots/YYYY-MM-DD.json` schreiben:

```bash
pnpm exec tsx tools/persona-run/run.ts --write
```

Die Datei enthält nur Datum, Schrittarten und Begriffszählungen. Ein eigener
Plan liegt daneben oder unter `PERSONA_PLAN`. `local/` ist gitignoriert.

Snapshots mit genau dieser Form dürfen ins Repo. Nicht committen: Schlüssel,
Tokens, Adressen, Prompt-Journale, Rohantworten.
