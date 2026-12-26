# Fortsetzung nach den Ausgaben: das Begriffsnetz wieder zum Wachsen bringen

**Stand 12.12.2026**, `main` = `846a8b2c`. Gemergt: Ausgaben-Plan (#172),
Ausgaben-Schema + Validator (#173), `METAWERK_PAT` (#174), Bestimmung zu
Spannung 4 (#171). Damit sind **alle fünf Spannungen abgedeckt** und Schritt 1
des Ausgaben-Plans steht.

## Was auf wen wartet (nicht auf mich)

| offen | bei wem | warum |
|---|---|---|
| 3 `raw`-Bestimmungen prüfen | Markus | `pnpm metawerk review BST-…@vN --status geprueft --actor markus` |
| A1 erklären (`anlass` + Vorwort) | Markus | Autoren-Akt; die CLI verweigert ohne beides |
| `METAWERK_PAT` setzen | Markus | Repo-Secret; gehört nicht in Claudes Hände |
| Begriffs-Anker AND → OR | Markus | 3 divergente Fälle sind dünn; Autoren-Entscheidung |
| #160 schließen | Markus | nach #171 nicht mergebar (gleiche `v1.md`) |

Daraus folgt die Reihenfolge: die **Ausgaben-Fortsetzung** (Schritt 3, Routen
`/ausgaben/` im Seiten-Repo) hat erst Sinn, wenn A1 existiert — sonst baue ich
eine Ansicht auf nichts. Also zuerst das, was ganz in diesem Repo liegt und
belegbar kaputt ist: die Begriffs-Reifung.

## Ausgangslage (gemessen, nicht erinnert)

`client/public/resonanzen-concept-candidates.json`, erzeugt 2026-12-11:

```
stats: curated 353 · uncovered 353 · candidatesCount 21 · concepts 50
thresholds: DISTINCT_MIN 0.10 · EVIDENCE_MIN 3 · CLUSTER_SIM 0.78 · MAX_FRACTION 0.20
```

Die 21 Vorschläge im Wortlaut:

> urteil, gilgamesch, soll, frage, **freiheit**, **erkenntnis**, analyse, deine,
> prinzip, **vernunft**, pfad, bedeutet, **denken**, vorwort, levinas, synthese,
> **selbst**, **echo**, triade, triade, scheint

Drei Befunde, alle an diesen Zahlen ablesbar:

1. **`DISTINCT_MIN` ist ein No-Op.** `uncovered 353` von `curated 353`: der
   Vorfilter lässt **100 %** durch. Grund ist kein Tippfehler, sondern ein
   Domänen-Bruch: die Begriffs-Embeddings fassen Label + kurze Beschreibung,
   die Einträge lange Q&A-Prosa. Die Kosinus-Nähe zwischen beiden liegt
   strukturell unter 0.90, also ist `1−sim ≥ 0.10` immer wahr. Eine Schwelle,
   die nie greift, sieht aus wie ein Schutzwall und ist keiner.
2. **Labels kollidieren mit dem Kanon.** 6 der 21 — `freiheit`, `erkenntnis`,
   `vernunft`, `denken`, `selbst`, `echo` — sind **bestehende** Begriffe
   (`conceptGraph.ts`). Dazu Funktions- und Meta-Wörter (`deine`, `bedeutet`,
   `scheint`, `soll`, `frage`, `vorwort`, `analyse`) und ein Duplikat
   (`triade` zweimal). Brauchbar bleiben vielleicht fünf.
3. **Ein erhobener Knoten ohne Kante ist nur eine Warnung.**
   `concept-graph-utils.ts` prüft `isolated-node` über **alle** Knoten gleich,
   und Isolation ist absichtlich `warning` (ob ein handgesetzter Begriff
   angebunden gehört, ist Begriffsarbeit). Für einen **erhobenen** Knoten gilt
   das nicht: dass er unverbunden bleibt, ist ein Fehler des Erhebungswegs.
   Heute fällt das nicht auf — es sind 0 dynamische Knoten da (7 Kanten).

## Entwurfsentscheidungen

1. **Kollision ist kein Müll, sondern Gravitation.** Ein Cluster, dessen Label
   auf `freiheit` zeigt, ist Evidenz, dass sich Korpus-Material um einen
   **bestehenden** Begriff sammelt. Es gehört nicht verworfen, sondern als
   `belongsTo: freiheit` ausgewiesen — genau das Material, das Phase A
   akkumulieren soll. Nur echte neue Begriffe bleiben Kandidaten.
2. **Stoppwörter aus den Daten, nicht aus einer Liste.** Ein Wort, das in mehr
   als X % aller Einträge vorkommt, trägt keinen Begriff. Das ist messbar und
   altert nicht, anders als eine gepflegte Verbotsliste.
3. **Die Schwelle relativ, nicht absolut.** Statt eines Kosinus-Werts, der die
   Domänen-Differenz ignoriert, ein Quantil der **gemessenen** Verteilung. Die
   Kalibrierung gehört als Skript ins Repo (wie `verify-concept-voice.mjs`),
   damit sie nachprüfbar bleibt statt einmalig zu stimmen.
4. **Verhindern vor Erkennen.** Ein erhobener Knoten sitzt schon jetzt
   deterministisch an einem Anker-Begriff. Diese Anbindung soll beim Erheben
   als Kante mitgeschrieben werden; die Validator-Regel ist das Netz darunter,
   nicht der Mechanismus.
5. **Nichts wird überschrieben.** Alles additiv, wie das ganze Netz: keine
   Zeile in `conceptGraph.ts`.

## Plan

### Phase 0 — die Kandidatenliste brauchbar machen (dieses Repo, belegbar)

- [x] `scripts/verify-concept-candidates.**ts**` (nicht `.mjs`): Verteilung von
      `1−maxCosine` über die kuratierten Einträge, Vorschläge vs. Gravitation
      vs. ohne Label, Nomen-Anteil. Rein messend; läuft advisory im
      `validate-corpus`-Rebuild. **TypeScript statt `.mjs`, damit es
      `computeConceptCandidates` importieren kann** — eine Messung, die den
      Mechanismus nachbaut, driftet von ihm weg.
- [x] Quantil (`CONCEPT_CAND_DISTINCT_Q`, Default 0.25) statt absoluter
      Schwelle. Die Zahl hat entschieden: 0.10 lag **unter dem Minimum** der
      Verteilung (0.119) und ließ 353/353 durch. `DISTINCT_MIN` bleibt als
      Notausgang, `applied` trägt den tatsächlichen Wert.
- [x] Labels gegen den Kanon (IDs, Labels, Wortteile, dynamische Knoten) →
      `belongsTo`, eigene `gravitation`-Liste. Ein Test fand dabei, dass
      `canonWordMap` Wortteile übersah (`echo-kammer` trug `echo`/`kammer`
      nicht bei) — in der Funktion behoben, nicht im Test.
- [x] **Verworfen, weil gemessen widerlegt** — und durch das Nomen-Signal
      ersetzt. Die Dokumentfrequenz fängt genau diese drei **nicht**:
      `bedeutet` 13,5 %, `scheint` 3,8 %, `deine` 3,1 %. Es trennt der Anteil
      der Vorkommen, die in Satzmitte großgeschrieben sind, mit einer Lücke in
      den Daten (`selbst` 32 % → `prinzip` 49 %): `CONCEPT_CAND_NOUN_SHARE`
      = 0.40. Die df steht weiter pro Label im JSON, als Hinweis, nicht als
      Filter.
- [x] `dedupeByLabel`: es bleibt das distinkteste Cluster, die Zahl der
      gleichnamigen steht als `siblingClusters` statt verschwiegen.
- [x] `scripts/__tests__/conceptCandidates.test.ts`, 25 Tests. Die ganze
      Rechnung liegt in `scripts/lib/concept-candidates-utils.ts`
      (`computeConceptCandidates`) — `writeConceptCandidates` im Build ist
      jetzt nur noch IO.
- [x] `ConceptCandidatesPanel.tsx`: eigener Block „Gravitation zu bestehenden
      Begriffen", ohne Übernehmen-Knopf; Nomen-Anteil und gleichnamige Cluster
      in der Kopfzeile. Ältere JSONs ohne `gravitation` zeigen einfach nur die
      Vorschläge.

### Phase 0b — zwei kleine, belegte Schulden (billig, unabhängig)

- [x] Anker-Obergrenze steht jetzt auch in der Ausgabe-Format-Zeile beider
      Dienst-Prompts (`version` 6 bzw. 7). `baseVars` → exportiertes
      `promptLimitVars`: die einzige Stelle, die `LIMITS` an Platzhalter
      bindet. Drei Tests halten Prüfergrenze, gerenderte Zahl und die
      Zurückweisung bei genau eins darüber zusammen; per `--dry-run` belegt,
      dass die Zeile „höchstens 6" bzw. „höchstens 8 Zeilen" liest. Die
      Doku-Behauptung, die Grenze stehe „seit immer" im Prompt, war halb wahr
      und ist in CLAUDE.md #16 und `docs/metawerk.md` korrigiert.
- [x] CLAUDE.md-Zahlen entstaubt: an beiden Stellen **353 kuratiert** (304
      published + 49 approved) von 657, Stand 2026-12-11, mit dem `jq`-Einzeiler
      daneben, der die aktuelle Zahl sagt.

### Phase A — Gravitation akkumulieren

- [x] `client/public/concept-gravitation.json`, append-only. **Der Plan war
      halb richtig:** der Build rechnet beide Größen längst
      (`writeNodeDensity`, `writeLinkPredictions`) — und **überschreibt** sie
      jeden Lauf. Es fehlte nicht die Rechnung, sondern das Gedächtnis.
      Ein Tagespunkt, Basis **kuratierter** Korpus (wie der RAG-Rückkanal),
      ein Punkt pro Zeile (ein neuer Tag = eine Zeile im Diff).
- [x] Im `validate-corpus`-Rebuild fortschreiben, nie überschreiben: ältere
      Punkte eingefroren, der heutige präzisierbar, ein älterer Snapshot wird
      **abgelehnt** statt eingefügt. Bei unlesbarer Datei oder null
      kuratierten Einträgen schreibt der Build nichts und warnt — die Datei
      ist die einzige im Korpus, die kein Rebuild zurückholt.
- [x] **Die Stelle, die es erfahren musste:** der Commit-Step addet eine
      explizite Liste plus einen Glob auf `resonanzen-*.json`. Der Verlauf
      heißt nicht so, fiel also durch — jetzt in der Liste, und ein Test hält
      Build-Pfad, Workflow-Eintrag und Mess-Lauf an einem Namen zusammen.
      Sechstes Vorkommen desselben Musters (#14, #16, #18, #19).
- [x] `scripts/verify-concept-gravitation.ts` (`pnpm verify:concept-gravitation`),
      rein lesend, advisory im Rebuild. Erster gemessener Stand: 52 Begriffe,
      50 berührt, 48 werdende Verbindungen, 353/657 kuratiert.
- [x] Die erste Zeile der Datei hat der Rebuild auf `main` geschrieben
      (Lauf `49013885977` auf `711939e7`, Guardian-Commit `947365e0`): ein
      Punkt, 2026-12-12, 353/657 kuratiert, 50/52 Begriffe berührt, 48
      werdende Verbindungen — deckungsgleich mit der lokalen Messung. Bewusst
      kein Punkt von Hand: ein Lauf ohne Gemini-Key wäre keiner des
      Mechanismus gewesen.

### Phase B — Reifegrade messen

- [x] Sechs Maße je werdender Verbindung: `evidence`, `degree`, `spread`,
      `endpointSpread`, `persistence`, `lift`. Reif = alle sechs halten.
      `scripts/lib/concept-ripeness-utils.ts` → `concept-ripeness.json`.
      Zwei Abweichungen vom Plan, beide gemessen und begründet in
      `docs/begriffs-reifung.md` → 10: `distinctness` (`1−maxCosine`) ist für
      ein Begriffs-**Paar** nicht definiert und durch `lift` ersetzt; `spread`
      schneidet heute nichts, was `degree` nicht schon schneidet (12
      verworfene Paare, alle mit degree 1), und der Zweck „Schutz gegen die
      Fälschung" wird von `endpointSpread` getragen — 14 der 25 Paare über der
      `degree`-Schwelle beziehen ihre ganze Evidenz aus einem einzigen
      Endpoint.
- [x] `::notice::` im Rebuild, sobald etwas reif ist — das Signal, nicht die
      Tat (Muster aus #119). Reif sind heute **0 von 48**, weil
      `persistence ≥ 3` bei einem Verlaufspunkt nicht erfüllbar ist; ohne
      diese Bedingung wären es 6. Der Lauf sagt das selbst, damit die Null
      nicht als Befund gelesen wird.
- [x] Nebenbefund, eigener Wächter: `concept-ripeness.json` fällt wie
      `concept-gravitation.json` **nicht** unter den `git add`-Glob
      `client/public/resonanzen-*.json`. `scripts/__tests__/corpusArtifacts.test.ts`
      verlangt jetzt für JEDEN `client/public/`-Pfad eines Build-Skripts einen
      Eintrag in der add-Liste oder einen begründeten in `READ_ONLY`.

### Phase C — Schutzwall unter dem Erhebungsweg

- [x] Anker-Kante beim Erheben eines Knotens mitschreiben
      (`/api/admin/propose-concept`): `promoteEdge` gegen den `anchorId` im
      selben Vorgang, der gerade geschriebene Knoten explizit in `validIds`
      (der Raw-Cache kennt ihn noch nicht). Scheitert nur die Kante, bleibt
      der Knoten und die Antwort trägt `anchorEdge` — das Panel warnt
      sichtbar, statt den Zustand dem CI zu überlassen.
- [x] Regel `isolated-promoted-node` als **Alarm** (Exit 1) für erhobene
      Knoten, `isolated-node` bleibt `warning` für handgesetzte. Die
      Asymmetrie ist die Aussage: beim handgesetzten ist Isolation eine
      offene Frage, beim erhobenen ein abgebrochener Schreibvorgang. 7 Tests,
      dazu zwei, die den Mechanismus selbst festhalten.

### Danach, erst wenn A1 existiert

- [x] Ausgaben-Plan Schritt 3: Routen `/ausgaben/`, `/ausgaben/<A>/` im Repo
      `marksen23/resonanzvernunft` (Astro). **Erledigt am 25.12.2026** mit PR #5
      dort: `src/pages/ausgaben/index.astro` und `src/pages/ausgaben/[id].astro`.
      Der Bau zeigt A1 (nachgeprüft am 26.12.: 26 Seiten, Katalog nennt die
      Ausgabe).
- [ ] Schritt 4 (Differenz-Ansicht) braucht A2, Schritt 5 braucht Schritt 4.

## Grenzen dieses Plans

- **Er macht keinen Begriff.** Phase 0 macht die Vorschlagsliste lesbar; ob ein
  Kandidat ein Begriff ist, entscheidet ein Mensch. Von 21 bleiben nach dem
  Filter vielleicht fünf, und das ist das ehrliche Ergebnis, kein Verlust.
- **Phase A und B zeigen sich erst mit Zeit.** Ein Verlauf mit einem Datenpunkt
  ist kein Verlauf. Die Maße werden erst in Wochen aussagekräftig.
- **Der Engpass bleibt die Kuratierung.** 353 von ~615 sind kuratiert. Alles
  Wachstum skaliert damit, und daran ändert kein Mechanismus etwas.

## Review

### Phase 0 — umgesetzt, PR #176 (gemerget 12.12.2026)

Gemessen mit `pnpm verify:concept-candidates` über 353 kuratierte Einträge und
50 Begriffe:

| | vorher | nachher |
|---|---|---|
| Vorschläge | 21 | **8** |
| davon Kanon-Begriffe | 6 | 0 |
| davon keine Nomen | 6 | 0 |
| Duplikate | 1 | 0 |
| Gravitation (eigene Liste) | — | 3 |

Die acht: `urteil` (3 Einträge, dist 0.298), `gilgamesch` (7, 0.286), `sache`
(4, 0.281), `frage` (3, 0.265), `rückbindung` (5, 0.240), `prinzip` (13,
0.220), `pfad` (36, 0.212), `erschrecken` (3, 0.211). Die Grenze oben sagte
„von 21 bleiben vielleicht fünf" — es sind acht, und das ist das Ergebnis,
nicht das Ziel.

`pnpm check` grün, `pnpm test` 92 Files / 699 Tests grün. Dokumentiert in
CLAUDE.md (Fallstrick #19, ENV-Zeile, Quality-Gate) und
`docs/begriffs-reifung.md` Abschnitt 7.

### Was dabei auffiel und nicht geplant war

**`pnpm check` prüfte `scripts/**` nie.** `tsconfig.json` listete nur
`scripts/metawerk/**/*` — der ganze Build-Pfad war nicht typgeprüft, und ein
grünes `pnpm check` sagte über ihn nichts. Das traf auch meine eigene Arbeit an
diesem Branch: die ersten grünen Checks über die neuen Dateien waren wertlos.
Config deckt jetzt `scripts/**/*` ab, drei Fehler fielen an:

- `API_BASE`/`APPLY` kollidierten zwischen `auto-curate.ts` und
  `dedup-corpus.ts` — beide ohne ein einziges `import`/`export`, also globale
  Skripte. `export {}` am Ende, kein Laufzeit-Effekt.
- `MAX_CHUNK_CHARS` in `build-werk-chunks.ts` war toter Code: die im Kommentar
  beschriebene Solo-Chunk-Regel für Sätze über 600 Zeichen ist **nie
  implementiert** worden. Der Kommentar sagt das jetzt. Die Regel nachzubauen
  würde jede Chunk-ID ändern und ein Re-Embedding des Werks erzwingen — eigene
  Entscheidung, nicht hier.

### Offen aus Phase 0

- `client/public/resonanzen-concept-candidates.json` ist bis zum nächsten
  `validate-corpus`-Rebuild die alte Datei (21 Vorschläge, kein
  `gravitation`-Feld). Lokal nicht neu baubar: der Index-Build braucht die
  GitHub-Tree-API und einen Gemini-Key. Der Client liest sie fail-soft.
- Phase 0b, erster Punkt (Anker-Obergrenze in beiden Dienst-Prompts) steht noch.

---

## Nachgelagert: Code-Rückführung nach `korpus-live` (23.12.2026)

Beim Mergen der Sync-PR #198 aufgefallen, nicht geplant. Seit #195 trägt
`main` den Code und `korpus-live` die Daten, aber nur die Richtung
`korpus-live → main` hat ein Verfahren. Gemessen fehlen `korpus-live`
**5874 Zeilen in 56 Dateien**, darunter der Validator und der
Frontmatter-Parser aus #196 — der nächtliche Rebuild fährt sie also alt.
Einmal wurde das schon von Hand geflickt (`3bc55f8`, zwei Workflow-Dateien).

Vorschlag mit Messungen, Optionen und Schrittfolge:
**`docs/korpus-live-code-rueckfuehrung.md`**. Empfohlen ist ein Spiegel-Sync
`main → korpus-live` (0 Code-Konflikte gemessen), plus die Regel, dass
Korpus-Daten auf `korpus-live` repariert werden und nicht auf `main`.

- [x] Entscheidung über das Verfahren: **A**, am 23.12.2026 vom Autor gewählt
- [x] Spiegel-Sync gebaut: `.github/workflows/sync-code-to-korpus-live.yml`
      plus geteilte Pfadliste `.github/scripts/korpus-datenpfade.sh`
      (beide Richtungen lesen sie, die zweite überträgt ihr Komplement)
- [ ] Einmalige Aufholung: der erste `workflow_dispatch` des neuen Workflows
      erledigt sie selbst — er liegt auf `main` und pusht nur nach
      `korpus-live`, muss dort also nie laufen
- [ ] Die zwei `content_hash`-Reparaturen aus #196 wiederherstellen; #198 hat
      sie auf `main` zurückgedreht, auf `korpus-live` kamen sie nie an
      (`validate-resonanzen` meldet beide als Warnung)
- [ ] `SYNC_PR_TOKEN` als Repo-Secret, damit der Sync-PR Checks bekommt (#18)
      → **priorisiert am 25.12.2026**, Einzelheiten am Ende dieser Datei

### Beim Bauen des Spiegel-Syncs zusätzlich gefunden (23.12.2026)

`concepts-embeddings.json` und `philosophers-embeddings.json` committet der
Rebuild auf `korpus-live`, aber **keine** der beiden Sync-Listen kannte sie:
der Glob trifft `concept-*`, nicht `concepts-*`. An dem Tag waren beide
Fassungen identisch (Embedding-Reuse schreibt sie ohne Begriffsänderung
nicht neu) — beim nächsten erhobenen Begriff hätte ein naiver Code-Sync die
frischen Vektoren überschrieben. Beide stehen jetzt in der Liste, und der
Wächter ist eine Regel statt eines Abgleichs: jeder Pfad, den ein
`korpus-live`-Workflow nennt, muss als Datenpfad gelten oder mit Grund in
`NUR_GELESEN` stehen.

Probelauf gegen die echten Branches (Wegwerf-Worktree, nichts gepusht):
71 Code-Pfade, 0 Datenpfade, eine Löschung — ein Streu-File unter `.claire/`,
das der `pre-score`-Commit `74452fa` versehentlich mitschrieb und das es auf
`main` nicht gibt. Details in `docs/korpus-live-code-rueckfuehrung.md` → 5.

---

## Als Nächstes: `SYNC_PR_TOKEN` (25.12.2026, von Markus priorisiert)

Das Secret fehlt weiterhin. Direkt prüfen kann ich es nicht — der Proxy
sperrt `actions/secrets` (HTTP 403) —, aber der Stellvertreter ist eindeutig:

| Sync-PR | Autor | Checks auf dem Head |
|---|---|---|
| #198 (19.12., gemergt) | `github-actions[bot]` | **0** |
| #210 (24.12., offen) | `github-actions[bot]` | **0** |

Das ist genau Fallstrick #18: ein PR, den der Actions-`GITHUB_TOKEN` anlegt,
startet keine weiteren Workflows. Der Datenstand erreicht `main` also
ungeprüft — am 23.12. ist genau dadurch die fehlende Kernsatz-Übersetzung
durchgerutscht (#206 war die Reparatur).

**Was zu tun ist — nur Markus kann das.** Ein Token gehört nicht in diesen
Chat und nicht in meine Hände.

- Fine-grained PAT auf **dieses** Repo, Rechte: **Contents: write** +
  **Pull requests: write** — dieselbe Form wie `METAWERK_PAT` (Fallstrick #18).
- Ablegen unter Settings → Secrets and variables → Actions → `SYNC_PR_TOKEN`.
- Kein Code-Change nötig: `sync-korpus-live.yml` und
  `sync-code-to-korpus-live.yml` lesen beide bereits
  `secrets.SYNC_PR_TOKEN || secrets.GITHUB_TOKEN`.

**Was sich danach ändert.** Sync-PRs bekommen `check` und `agent-policy` wie
ein menschlicher PR; der Commit bleibt von `github-actions[bot]` signiert,
die Herkunft bleibt sichtbar. Und der Code-Sync-Push nach `korpus-live`
startet dann sofort einen `validate-corpus`-Lauf, statt auf den nächsten
Live-Append-Commit zu warten.

**Offen und bewusst nicht gebaut:** solange das Secret fehlt, fallen beide
Sync-Workflows **still** auf den `GITHUB_TOKEN` zurück. `metawerk.yml` sagt
in demselben Fall per `::warning::`, dass CI nicht startet und was fehlt —
dieselbe Lehre wie Fallstrick #14. Die zwei Sync-Workflows könnten das auch;
das wäre ein kleiner, eigener PR und wartet auf eine Entscheidung.

- [ ] `SYNC_PR_TOKEN` setzen — Markus
- [ ] danach prüfen, ob der nächste Sync-PR Checks bekommt
- [ ] optional: sichtbare Warnung statt stillem Fallback in beiden
      Sync-Workflows

---

## AI_MIN gemessen (25.12.2026)

Gemessen gegen `korpus-live` (Index vom 24.12., 714 Einträge, 264 `raw`) mit
`pnpm verify:auto-curate` — der Messung, die **den echten Klassifizierer**
aufruft, nicht eine Nachbildung.

### Was tatsächlich der Fall ist

`ai_score` im `raw`-Pool: **1×27 · 2×12 · 3×225**. Keine einzige 4, keine 5.
Damit:

| aiMin | freigeben | ablehnen | Mensch |
|---|---|---|---|
| **4** (geltend) | **0** | 0 | 264 |
| 3.5 | 0 | 0 | 264 |
| 3 | 156 | 0 | 108 |
| 2.5 | 156 | 0 | 108 |

Die Auto-Kuratierung gibt also **nichts** frei und hat das auch nie getan —
der tägliche Lauf ist seit Tagen grün und folgenlos. Das ist kein Defekt:
alles ab 4 ist längst abgeflossen, die 225 Dreien sind der Bodensatz.

**Die null Ablehnungen sind kein Fehler, sondern ein Erfolg.** Die 39
Einträge mit `ai_score ≤ 2` sind **exakt** die 37 redaktionellen plus 2
Duell-Beiträge aus Fallstrick #14. `needsHumanDecision` fängt sie alle, bevor
die harte Ablehnung greift. Der Schutz, der nach dem 20.–22.12. eingebaut
wurde, arbeitet genau wie gedacht.

### Das Argument, das die Frage beantwortet

Was Markus selbst kuratiert hat (401 Einträge, 281 davon bewertet):

| | trifft | Anteil |
|---|---|---|
| `ai_score ≥ 4` (geltende Schwelle) | 85 | **30 %** |
| `ai_score ≥ 3` | 234 | **83 %** |

**149 kuratierte Einträge stehen bei genau 3** — mehr als bei jeder anderen
Note. Die Schwelle ist damit deutlich strenger als die eigene
Kuratierungspraxis: 70 % des kuratierten Korpus hätte sie nie durchgelassen.

### Was ein Senken nicht täte

Fluten. Von den 225 Dreien blieben auch bei `aiMin=2.5` **69 liegen**, und
zwar durch die anderen Anker: 54 × Echo (Near-Duplikate), 15 × `corpusVoice`
unter Schwelle. Der triangulierte Wall bindet weiter. Die 156, die frei
würden, stehen auf soliden Ankern:

| Anker | min | median | max |
|---|---|---|---|
| `corpusVoice` (Gate 0.55) | 0.682 | 0.758 | 0.824 |
| `conceptVoice` (Gate 0.65) | **0.650** | 0.712 | 0.857 |
| `werkVoice` (Gate 0.55) | 0.756 | 0.810 | 0.871 |

Bindender Anker ist `conceptVoice` — sein Minimum liegt exakt auf der
Schwelle.

### Was die Zahlen nicht sagen

Was eine 3 inhaltlich bedeutet. Die Begründungen des Richters lauten
sinngemäß „stilistisch gefällig, reproduziert jedoch nur bekannte …",
„paraphrasiert das Begriffsnetz stilsicher …" — also kompetent, aber
abgeleitet. 156 solche Einträge auf einmal freizugeben ist etwas anderes, als
über Monate 149 von Hand freizugeben. Das ist eine Autoren-Entscheidung, und
die Messung trifft sie nicht.

### Empfehlung

**`AUTO_CURATE_AI_MIN` auf 3.** Begründung ist nicht „4 fühlt sich hoch an",
sondern die eigene Praxis: 83 % des kuratierten Korpus liegt darüber, 149
Einträge liegen genau darauf. Bei 4 ist der Mechanismus eine Attrappe.

Wenn 156 auf einmal zu viel sind, wäre der nächstliegende Hebel ein
strengerer Begriffs-Anker — mit einem **Vorbehalt**: `conceptMin` wurde am
22.06.2026 bewusst von 0.68 auf 0.65 gesenkt, weil bei 0.68 29 sonst
freigabefähige Einträge in der Totzone saßen. Ihn anzuheben kehrt diese
Entscheidung um. Gemessen, falls doch:

| `conceptMin` | freigegeben bei `aiMin=3` |
|---|---|
| 0.65 (geltend) | 156 |
| 0.68 | 126 |
| 0.71 | 82 |
| 0.75 | 28 |

- [ ] `AUTO_CURATE_AI_MIN` entscheiden — Markus (Render-Env oder `/admin` → Konfiguration)
- [ ] danach einen Lauf beobachten: `/admin` → Auto-Kuratierung, `preview` vor `apply`

### Was diese Messung nicht sieht

In `/admin` gespeicherte Overrides und die Render-Env. Steht dort etwas
anderes als 4, gilt das. `content/admin-config.json` existiert auf
`korpus-live` nicht, gespeicherte Overrides gibt es also keine; die Render-Env
kann ich von hier nicht lesen.

---

## A1: Vorwort und Anlass liegen als Entwurf bereit (25.12.2026)

Der Werkstand für A1 ist vollständig — vier geprüfte Bestimmungen (zwei in
v2), vier geprüfte Resonanzstellen, drei Impulse, keine Spannung ohne
Bestimmung. Es fehlten nur die zwei Texte, die die CLI verlangt. Beide liegen
jetzt als **Entwurf** bereit, damit die Stelle gefüllt ist und es weitergehen
kann.

**Der Entwurf ist ein Vorschlag, kein Ersatz.** Eine Ausgabe ändert sich nach
dem Schreiben gar nicht mehr — auch ihr Status nicht —, eine Korrektur ist
A2. Was hier steht, stünde also dauerhaft als der erklärende Text. Deshalb
liegt es als Datei und ist noch keine Ausgabe: zu ändern, bevor sie entsteht,
kostet nichts; danach nichts weniger als eine weitere Ausgabe.

- **Vorwort:** `tasks/ausgabe-a1-vorwort.md` (1538 Zeichen, Warnschwelle 400).
  Die Datei enthält **nur** Vorwort-Prosa — die CLI liest sie vollständig ein,
  ein Hinweis darin stünde mit in der Ausgabe.
- **Anlass** (Mindestlänge 40 Zeichen), als Vorschlag:

  > Erster erklärter Werkstand: die vier geprüften Bestimmungen und die
  > Resonanzstellen, aus denen sie hervorgingen.

Der Aufruf, wenn der Text steht:

```bash
pnpm metawerk ausgabe \
  --anlass "Erster erklärter Werkstand: die vier geprüften Bestimmungen und die Resonanzstellen, aus denen sie hervorgingen." \
  --vorwort tasks/ausgabe-a1-vorwort.md \
  --actor "Markus" \
  --titel "Zur ersten Ausgabe"
```

Was der Entwurf inhaltlich offenlegt, weil es offenliegt: der Apparat ist
**vollständig `raw`**, keines seiner 14 Objekte ist geprüft. Die Bestimmung
zur Rosa-Abgrenzung steht also erklärt da, während das Argument und die
Quelle, die sie tragen, es nicht sind. Das gehört nach der eigenen Regel ins
Vorwort („Was die Ausgabe offen lässt, gehört ins Vorwort — nicht ins
Schweigen"), nicht ins Schweigen — und es ist zugleich der Grund, warum der
Entwurf nicht behauptet, A1 sei mehr als ein Stand.

- [x] Vorwort lesen und zu deinem machen — Markus
- [x] `pnpm metawerk ausgabe …` ausführen
- [x] danach erst: `/ausgaben/`-Routen im Seiten-Repo (Schritt 3)

**Erledigt am 25.12.2026.** `content/metawerk/ausgaben/A1.md` steht
(`actor: Markus`, 11:41 Uhr) und listet vier Fassungen:
`BST-antwortfaehigkeit-ohne-intentionalitaet@v1`,
`BST-resonanzimperativ-und-kritik-resonanzverhindernder-strukture@v1`,
`BST-schattenlicht-prinzip-und-weltfaltung@v2` und
`BST-vierfache-abgrenzung-und-epistemologische-wendung-gegenueber@v2`.
A1 ändert sich nicht mehr — die seitdem entstandenen Fassungen (v3 zur
Rosa-Abgrenzung, v2 zum Resonanzimperativ) erscheinen erst in A2.


---

## Review: Der Abend des 25.12.2026 — vier Mechanismen, die nichts lieferten

Angefangen hat es mit „metawerk fortschreiben". Dabei kam heraus, dass der
Metawerk-Betrieb an vier Stellen stillstand, und keine davon war laut.

**1. Der Lauf konnte keinen Entwurf abliefern (13 Tage).** Erzeugen grün,
Schutzwälle grün, „Draft-PR zur Prüfung" tot vor seinem ersten Befehl:
`syntax error near unexpected token ')'`. Ein deutsches `„` mit geradem `"`
geschlossen beendete die Bash-Zeichenkette mitten im Satz. Eingeführt vom
Commit, der Fallstrick #18 beheben sollte. Gemerkt hat es niemand, weil der
Workflow `workflow_dispatch` ist. → Fallstrick #24, Wächter
`workflowShell.test.ts` (`bash -n` über jeden `run:`-Block).

**2. Der Entwurf kam rot an.** Die Autoren-Ausnahme von `agent-policy` hängt
an `github-actions[bot]`; mit `METAWERK_PAT` kommt der PR als Mensch an.
Zwei Fixes desselben Fallstricks kollidierten. Der Body trägt die fünf
Abschnitte jetzt selbst, geprüft gegen den echten `validatePrBody`.

**3. Der Apparat-Dienst verwarf 8 von 8.** `chunk-unbekannt` — und die
Meldung stimmte nicht: alle acht IDs existieren, alle acht liegen im Fenster.
Der Prompt zeigt `[werk:<id>]`, die Nachschlage-Map kennt nur `<id>`.
→ Fallstrick #25.

**4. Der Pilot-Test sperrte Prüfung und Maschine aus.** `status === "raw"`
und `model === "keines"` über **jede** Apparat-Datei. Eine einzige
menschliche Prüfung machte CI rot (nachgestellt), ein Laufprotokoll ebenso.

Dazu, im Seiten-Repo: der Bau scheiterte an einem **Falschbefund** der
Veröffentlichungsprüfung — `uniqueWindows` normalisiert Leerraum, die
Ausnahmeliste trug ihn roh, also konnte ein Fenster über den Umbruch in
`## Vorbemerkung\n\nMeta-Verarbeitung …` die Liste nie treffen. Geleakt war
nichts (Resonanzvernunft#6).

### Das Muster, zum elften Mal

Jedes Mal existierte die Regel, und jedes Mal erfuhr die Stelle, die sie
erfüllen oder auslösen soll, nichts davon. Neu an diesem Abend waren zwei
Wendungen: einmal hat **die Behebung eines Fallstricks den nächsten gelegt**
(#24), und einmal lag die Ursache **zwischen zwei Teilen desselben
Mechanismus** — Anzeige und Prüfung derselben ID (#25).

Die Lehre, die sich daraus für mich ergibt, steht in `tasks/lessons.md`: was
zur Laufzeit eine andere Sprache ist, gehört von dieser Sprache geprüft; und
wenn ein Schutzwall **alles** verwirft, prüfe zuerst den Schutzwall.

### Offen — und zwar bei Markus

- [ ] Fünf PRs: #225 (v3 `geprueft`), #226 (neue Bestimmung), #228 (zwei
      Apparat-Fixes), Resonanzvernunft#6 (Bau der Seite) mergen; **#227
      schließen statt mergen** — sein Protokoll hält 8 Zurückweisungen fest,
      die auf dem Fehler beruhen.
- [ ] Danach `apparat-thesen` neu laufen lassen, damit der Begründungsgang
      zum ersten Mal wirklich etwas liefert.
- [ ] Die 14 Apparat-Objekte prüfen (`pnpm metawerk apparat review … --actor`)
      — ohne das bleibt `/begruendungsgang` leer (Entscheidung E7).
