# Ops-Event-Log

`events.jsonl` ist das Append-only-Protokoll des Agenten-Runtime-Frameworks v0.2. Jede Zeile ist ein Ereignis und hält eine Freigabe (`approval`), eine Ausführung (`execution`), ein Ergebnis (`outcome`) oder eine Recovery (`recovery`) fest. Das Log ist die Datenbasis, um diese Schritte später auszuwerten. Die Datei startet leer. Beispiele stehen nur hier.

## Append-only

Neue Ereignisse werden nur als weitere Zeilen ans Ende angehängt. Eine Zeile ist ein JSON-Objekt, UTF-8, getrennt durch `\n`. Bestehende Zeilen aus dem Base-Commit bleiben erhalten: der Check lehnt eine gelöschte Zeile, eine veränderte Zeile und eine Einfügung mitten in der Datei ab.

Bei einem Pull Request gegen `main` liest `.github/scripts/event-log.mjs` (aufgerufen aus `agent-policy`) jede Zeile von `ops/events.jsonl` auf dem PR-Stand und prüft sie gegen `events.schema.json` (JSON Schema Draft 2020-12). Vorhandene und neue Zeilen gelten gleich. Ändert der Pull Request die Datei, kommt der Append-only-Vergleich gegen den Base-Commit dazu. Ein Pull Request, der das Log nicht anfasst, wird vom Append-only-Vergleich nicht blockiert; seine vorhandenen Zeilen bleiben am Schema.

Eine einmal angehängte Zeile lässt sich nicht umschreiben. Sie muss das Schema weiter erfüllen.

## Felder

Alle Felder sind Pflicht. Weitere Schlüssel sind nicht erlaubt. `null` ist nur erlaubt, wo es hier steht.

- `ts`: ISO-8601-Zeitstempel mit Zeitzone, `Z` oder Offset (`2026-12-18T12:00:00Z`, `2026-12-18T13:00:00+01:00`).
- `event_type`: `approval`, `execution`, `outcome` oder `recovery`.
- `actor`: nicht leer, zum Beispiel `marksen23`, `code-assist`, `cloud-agent`.
- `repo`: `owner/name`.
- `pr`: positive Pull-Request-Nummer oder `null`.
- `sha`: 40-stelliger Hex-Commit oder `null`.
- `target`: `pr`, `main`, `local`, `coolify`, `render`, `branch-protection` oder `other`.
- `action`: nicht leer, zum Beispiel `merge`, `deploy`, `branch-protection`.
- `approval_ref`: Herkunft der Freigabe oder `null`.
- `evidence`: Liste geprüfter Beleg-Referenzen. Bei einem reinen `approval` darf sie leer sein.
- `outcome`: `SUCCEEDED`, `FAILED`, `UNKNOWN`, `ERROR` oder `null`. Ist `event_type` `outcome`, ist `null` nicht erlaubt.
- `acceptance`: `true`, `false` oder `null`.
- `attempt`: Ganzzahl ab 1.
- `deviations`: Abweichung vom Auftrag oder `null`.

Prüfung lokal: `node --test .github/scripts/event-log.test.mjs`.

## Beispiel

```json
{"ts":"2026-12-18T12:00:00Z","event_type":"approval","actor":"marksen23","repo":"marksen23/digitale-transformation-ebook","pr":1,"sha":null,"target":"pr","action":"merge","approval_ref":"Markus direkt","evidence":[],"outcome":null,"acceptance":null,"attempt":1,"deviations":null}
```
