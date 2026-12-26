# Der Begründungsgang auf der Seite: was wirklich fehlt

Gemessen am 25.12.2026. Alle Zahlen stammen aus Läufen gegen den heutigen
Bestand, keine aus der Dokumentation allein.

## Zuerst eine Korrektur

Ich habe in der Session gesagt, es sei zu klären, „was es bräuchte, damit der
Begründungsgang auf der Seite erscheint", und als Befund genannt, dass
`prepare-content.mjs` im Repo `marksen23/resonanzvernunft` das Wort „apparat"
**null Mal** erwähnt. Der Satz stimmt und führt in die Irre: der Apparat war
nie für resonanzvernunft.com vorgesehen.

`docs/metawerk-apparat.md` → „M5: Veröffentlichung" legt beides fest, und beides
liegt in **diesem** Repo:

- `pnpm metawerk apparat export` schreibt `client/public/metawerk-apparat.json`
- die Route `/begruendungsgang` liest **nur** diese Datei

Beides existiert bereits. Der Befehl steht in `scripts/metawerk/cli.ts`, die
Rechnung in `scripts/metawerk/apparat/export.ts`, die Route in
`client/src/App.tsx:165`, die Client-Logik in
`client/src/lib/begruendungsgang.ts`, die Seite in
`client/src/pages/BegruendungsgangPage.tsx`. Das Artefakt ist committet,
gültig und leer:

```
$ pnpm metawerk apparat export --dry-run
· Begründungsgang, öffentlich: 0 Einträge
✓ Dry-Run, nichts geschrieben
```

**Es fehlt also kein Code.** Es fehlt eine menschliche Freigabe — und zwar
genau die, die M5 ausdrücklich keinem Skript erlaubt: „`aufgenommen` setzt kein
Skript und kein Workflow."

## Was im Bestand liegt

14 Objekte, alle `raw`, der handgesetzte Pilot zu Spannung 2 (vierfache
Abgrenzung gegenüber Rosa):

| Typ | Zahl |
|---|---|
| Thesen (`THS-…@v1`) | 6 |
| Argument (`ARG-vierfache-abgrenzung-rosa@v1`) | 1 |
| Werk-Quellen (`QLL-werk-…`) | 5 |
| Literatur-Quelle (`QLL-rosa-resonanz-2016`) | 1 |
| offener Punkt (`OPP-gestaltung-und-unverfuegbarkeit`) | 1 |

## Was eine Freigabe heute ergäbe

Durchgespielt **im Speicher**, mit der echten Rechnung
(`oeffentlicherExport`), ohne eine Datei anzufassen:

| alle 14 auf … | Einträge im Artefakt |
|---|---|
| `raw` (heute) | 0 |
| `geprueft` | **0** |
| `aufgenommen` | **8** — 6 Thesen, 1 Argument, 1 offener Punkt |

Zwei Dinge daran sind wichtig:

**1. `geprueft` ist hier nicht öffentlich.** Anders als in der Prosa-Schicht,
wo `PUBLISH_STATUSES` in `marksen23/resonanzvernunft` sowohl `geprueft` als
auch `aufgenommen` listet, zeigt der Apparat **nur** `aufgenommen` (Entscheidung
E7). Wer die 14 Objekte auf `geprueft` setzt, sieht auf der Seite weiterhin den
Leerzustand. Das ist kein Fehler, aber eine Stolperstelle: die beiden Schichten
haben unterschiedliche Schwellen.

**2. Alle sechs Quellen bleiben draußen**, auch bei `aufgenommen`. Sie tragen
`stelle.bestaetigt_von: null`, und E8 sagt dazu: „Eine Startliste ohne Stelle
bleibt draußen, auch wenn jemand den Status schon gesetzt hat." Damit streicht
der Export sechs Referenzen:

```
THS-bedingungen-der-moeglichkeit@v1       · quelle → QLL-werk-68bec796a2be
THS-neue-resonanzachsen@v1                · quelle → QLL-werk-4a9c00c7f2bf
THS-resonanz-ist-beziehungsgeschehen@v1   · quelle → QLL-werk-567ba07a0bfc
THS-rosa-ausgangspunkt-nicht-horizont@v1  · quelle → QLL-werk-9445a26ea0db
THS-rosa-qualitaet-einer-beziehung@v1     · quelle → QLL-werk-567ba07a0bfc
THS-verschiebung-zur-antwortfrage@v1      · quelle → QLL-werk-7639b78b292d
```

**Wie schlimm das ist, genauer gesagt als ich es zuerst formuliert hatte:**
`OeffentlicheThese` trägt `zitat` als eigenes Feld. Der wörtliche Werkausschnitt
stünde also auf der Seite; gestrichen würde nur der Zeiger auf das Quellen-Objekt,
also **die Stelle, an der er im Werk steht**. Genau darum geht es E8: ein Zitat
ohne bestätigte Stelle ist kein Beleg. Der Begründungsgang zeigte dann sechs
Thesen mit Zitat, aber ohne nachprüfbare Herkunft — lesbar, nur nicht belegt.

Deshalb ist die Reihenfolge nicht beliebig: **erst die Stellen bestätigen, dann
freigeben.**

## Die Literatur-Quelle ist ein Sonderfall

`QLL-rosa-resonanz-2016` sagt über sich selbst:

> Hartmut Rosa, Resonanz (2016), übernommen aus der Startliste in
> `philosophyMap.ts` … Keine DOI, keine ISBN, keine bestätigte Stelle. Damit ist
> der Eintrag kein Beleg und kann nicht geprüft oder aufgenommen werden.

Sie bleibt also draußen, bis jemand DOI oder ISBN einträgt und eine Stelle
bestätigt. Das ist Absicht (E8) und nichts, was hier zu reparieren wäre.

## Der Weg, Schritt für Schritt

Die Übergänge sind `raw → geprueft → aufgenommen` (`TRANSITIONS` in
`scripts/metawerk/lib/schema.ts`); direkt von `raw` auf `aufgenommen` geht
**nicht**. Jeder Schritt ist ein eigener Befehl mit `--actor`, jeder schreibt
einen `audit_trail`-Eintrag, und `--dry-run` zeigt vorher, was passieren würde.

**Schritt 1 — die fünf Werk-Stellen bestätigen** (das Inhaltliche; prüft, dass
das Zitat wirklich an der genannten Stelle steht):

```bash
for q in 4a9c00c7f2bf 567ba07a0bfc 68bec796a2be 7639b78b292d 9445a26ea0db; do
  pnpm metawerk apparat review "QLL-werk-$q" --stelle --actor "Markus" --dry-run
done
```

Ohne `--dry-run` schreibt derselbe Lauf. `--angabe "…"` ergänzt die Stellenangabe.

**Schritt 2 — prüfen:**

```bash
pnpm metawerk apparat review <ID> --status geprueft --actor "Markus"
```

**Schritt 3 — aufnehmen:**

```bash
pnpm metawerk apparat review <ID> --status aufgenommen --actor "Markus"
```

**Schritt 4 — exportieren und committen:**

```bash
pnpm metawerk apparat export        # schreibt client/public/metawerk-apparat.json
pnpm metawerk validate              # Apparat läuft mit
pnpm check && pnpm test
```

Das Artefakt gehört in den Commit: `pnpm metawerk apparat validate` vergleicht
die committete Datei mit der Rechnung, und CI ruft zusätzlich
`export --dry-run`. Weicht sie ab, ist der Lauf rot.

## Was davon Entscheidung ist und was Mechanik

**Entscheidung (deine, nicht meine):**

- Ob die fünf Werk-Stellen bestätigt werden. Das ist Lesearbeit am eigenen Text,
  kein Vorgang, den ich übernehmen kann oder sollte.
- Ob der Pilot überhaupt öffentlich werden soll. M5 sagt ausdrücklich: „Der
  Pilot bleibt `raw`." Dass er freigegeben wird, ist nirgends vorgesehen —
  es wäre eine neue Entscheidung.
- Ob `QLL-rosa-resonanz-2016` eine ISBN bekommt oder als Nicht-Beleg stehen
  bleibt.

**Mechanik (kann ich übernehmen, sobald du willst):** Export, Commit, PR, die
Prüfungen, und — falls gewünscht — ein Test, der festhält, dass das committete
Artefakt zur Rechnung passt, sofern CI das nicht ohnehin schon abdeckt
(`export --dry-run` tut es).

## Eine Lücke, die mir dabei aufgefallen ist

Die unterschiedlichen Schwellen der beiden Schichten — Prosa zeigt
`geprueft` **und** `aufgenommen`, der Apparat nur `aufgenommen` — stehen an zwei
Stellen in zwei Repos und werden von nichts zusammengehalten. In CLAUDE.md
steht zur Prosa-Schicht ausdrücklich: „wer sie ändert, muss **beide** Repos
anfassen." Für die Apparat-Schwelle steht der entsprechende Satz nirgends.

Das ist dasselbe Muster wie in den Fallstricken #14 bis #23: eine Regel
existiert, aber die Stelle, die sie erfüllen soll, erfährt es nicht. Hier ist
noch nichts kaputt — der Apparat ist leer, die Schwelle greift. Es wäre der
günstigste Zeitpunkt, einen Satz und einen Test daneben zu setzen, statt zu
warten, bis es einmal auffällt.
