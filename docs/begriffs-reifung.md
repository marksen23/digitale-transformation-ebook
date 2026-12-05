# Begriffs-Reifung: wie ein neuer Begriff in das Netz kommt

Stand: 05.12.2026 · **Plan, nicht Umsetzung** · Bereich: `client/public/concept-{nodes,edges}.json`,
`scripts/build-resonanzen-index.ts:writeConceptCandidates`, `server/lib/concept{Nodes,Edges}.ts`,
`client/src/pages/LandkartePage.tsx`

Die Frage, die dieses Dokument beantwortet: **Gibt es einen Mechanismus, der
einen Begriff, der sich durch Resonanzen immer wieder aus verschiedenen
Richtungen verdichtet, selbsttätig ins dauerhafte Begriffsnetz befördert?**

Die Antwort ist nein. Es gibt zwei Halbstücke, und beide enden an einem
Mausklick. Dieses Dokument hält fest, was tatsächlich läuft, worin es sich von
der gesuchten Bewegung unterscheidet, welche drei Fehler dabei auffielen, und
wie der Mechanismus aussehen müsste.

---

## 1. Befund: was heute läuft

### Kanten (Phase 5b) — funktioniert, sechsmal benutzt

`LandkartePage.tsx:150` (`emerging`) rechnet bei jedem Seitenaufruf: Paare von
Begriffen, die in den `nodeIds` kuratierter Einträge **gemeinsam** vorkommen,
ab `MIN_CO = 2` (`LandkartePage.tsx:40`), abzüglich der kanonischen Kanten aus
`conceptGraph.ts` und der schon erhobenen aus `concept-edges.json`. Sie
erscheinen als gestrichelte Linien.

Der Admin klickt → `POST /api/admin/promote-edge` → `conceptEdges.ts:promoteEdge`
hängt die Kante an `concept-edges.json` auf GitHub, mit dem Ko-Vorkommen als
`evidence` und `actor: "admin"`. Konsumenten mergen statische `EDGES` plus
erhobene beim Rendern.

Bestand am 05.12.2026 — **6 Kanten, alle `actor: admin`**, von `stimme ↔ zwischen`
(09.06.) bis `echo-kammer ↔ unverfuegbarkeit` (01.11.). **Es gibt keine
Schwelle, ab der sich eine Kante selbst erhebt**, und keinen automatischen
Aufrufer von `promoteEdge`.

### Knoten (Phase 5c) — gebaut, nie benutzt

`concept-nodes.json` trägt am 05.12.2026 **0 Knoten**, `generatedAt`
09.06.2026. Der Pfad ist also in einem halben Jahr nicht einmal gegangen
worden.

Im CI-Rebuild clustert `writeConceptCandidates`:

1. kuratierte Einträge (`approved`/`published`) mit Embedding
2. davon die „unabgedeckten": `1 − maxCosine` zu allen Begriffs-Embeddings
   ≥ `CONCEPT_CAND_DISTINCT_MIN` (0.10)
3. Greedy-Clustering dieser Menge, Cosine ≥ `CLUSTER_SIM` (0.78)
4. Cluster unter `EVIDENCE_MIN` (3) fallen weg, Cluster über
   `MAX_FRACTION` (0.20 des kuratierten Korpus) auch — Letztere sind
   Prompt-Schablonen-Moden, keine Begriffe
5. der Centroid muss ebenfalls distinkt sein
6. `suggestedLabel` = häufigstes Stichwort der Mitglieder-Prompts

Dann im Admin: `ConceptCandidatesPanel` befüllt `ProposeConceptPanel` vor, der
Mensch schreibt Label, Beschreibung, Kategorie, `/api/admin/propose-concept`
bettet den Text ein, `conceptNodes.ts:evaluateConcept` rechnet Distinktheit
(`1 − maxCosine` zu den Begriffs-Embeddings) und Evidenz (Zahl kuratierter
Einträge mit Cosine ≥ `CONCEPT_NEW_EVIDENCE_SIM`, Default 0.70). Besteht es
das Gate (`DISTINCT_MIN` 0.10, `EVIDENCE_MIN` 1), schreibt `acceptConceptNode`
den Knoten nach `concept-nodes.json`.

### Was „ins Dauerhafte" bereits heißt

Ein erhobener Knoten **ist** dauerhaft und **steht** im Begriffsnetz:
`ConceptGraphPage` und `LandkartePage` mergen statisch und dynamisch beim
Rendern (`client/src/lib/dynamicNodes.ts`, `promotedEdges.ts`). Der Unterschied
zu `conceptGraph.ts` ist, *wo* es liegt — handgesetztes TypeScript gegen
server-geschriebenes JSON —, nicht die Sichtbarkeit. In `conceptGraph.ts`
schreibt nie etwas zurück, und das ist Absicht: Anlagerung, nie Überschreiben.

---

## 2. Wo sich das von der gesuchten Bewegung unterscheidet

Gesucht ist **Verdichtung über Zeit aus mehreren Richtungen**. Beides fehlt.

**Nichts akkumuliert.** `emerging` entsteht bei jedem Seitenaufruf neu aus den
Einträgen. Es gibt keine Aufzeichnung, dass ein Paar „seit drei Monaten wird".
Nichts reift, nichts verfällt, nichts hält durch. Die Zeitachse, auf der
Verdichtung überhaupt stattfinden könnte, existiert nicht.

**Das Knoten-Kriterium ist Dichte, nicht Richtung.** Clustering fragt: *ähneln
sich viele Texte?* Das findet ein **Thema**. Die gesuchte Frage ist: *wird
dieselbe Stelle aus verschiedenen Richtungen immer wieder angelaufen?* Das
fände einen **Begriff**. Die Richtungszahl wird bei den Kanten längst
gerechnet (Ko-Vorkommen der `nodeIds`) — in die Knoten-Kandidaten fließt sie
**gar nicht** ein. Die beiden Schichten wissen nichts voneinander.

---

## 3. Drei Fehler im Vorhandenen

### 3.1 Das erste Gate der Kandidaten ist wirkungslos

`resonanzen-concept-candidates.json` meldet am 04.12.2026
`curated: 243, uncovered: 243`. **Jeder** kuratierte Eintrag passiert
`1 − maxCosine ≥ 0.10`; keiner liegt näher als 0.90 Cosine an irgendeinem
Begriff. Der Schritt „unabgedeckte auswählen" wählt also alles aus. Wirksam
sind allein Clustergröße und Centroid-Distinktheit; `CONCEPT_CAND_DISTINCT_MIN`
auf Eintragsebene ist Dekoration.

Das ist kein Beinbruch, aber es heißt: eine der vier Schwellen tut nichts, und
wer sie verstellt, wird keine Wirkung sehen.

### 3.2 Die Labels kollidieren mit bestehenden Begriffen

`suggestedLabel` ist das häufigste Stichwort der Mitglieder-Prompts, geprüft
gegen nichts. Die Ausgabe vom 04.12.2026, nach Distinktheit sortiert:

| Distinktheit | Label |
|---|---|
| 0.281 | `soll` |
| 0.265 | `frage` |
| 0.257 | `verantwortung` |
| 0.249 | `würde` |
| 0.238 | `freiheit` |

**`freiheit` ist bereits ein statischer Knoten** (`conceptGraph.ts:362`).
Distinktheit wird auf *Embeddings* gemessen, das Label auf *Wörtern* gebildet,
und die beiden treffen sich nie. Dazu sind `soll`, `frage` und `würde`
Allerweltswörter, keine Begriffe des Werks.

### 3.3 Der Topologie-Wächter prüft die dynamische Schicht nur formal

`check-concept-graph.ts` liest `concept-nodes.json` und `concept-edges.json`
und nimmt sie in die Komponenten-Rechnung auf. Es fehlt die Invariante, die für
einen *erhobenen* Knoten gelten muss: er braucht mindestens eine Kante, sonst
hängt er als Insel neben dem Netz — genau der Zustand, den die sechs
Prinzip-Knoten bis zum 17.11.2026 hatten.

---

## 4. Plan

### A — Verdichtung messbar machen

Ohne Gedächtnis ist nichts zu automatisieren. Neues Build-Artefakt
`client/public/concept-gravitation.json`, im CI-Rebuild **fortgeschrieben**
(append-only, wie der Korpus selbst, nicht bei jedem Lauf neu erfunden).

Pro Nachbarschaft — ein Begriffspaar oder eine kleine Begriffsmenge — wird
gehalten:

- `coOccurrence`: Ko-Vorkommen in den `nodeIds` kuratierter Einträge
- `distinctNeighbours`: Zahl **verschiedener** beteiligter Begriffe
- `firstSeen` / `lastSeen`
- `runs`: über wie viele Rebuilds die Nachbarschaft durchgehalten hat

Damit wird aus „wird gerade" ein „hält seit N Läufen". Das ist die Zeitachse,
auf der Reifung stattfinden kann.

Wichtig: das Artefakt wächst mit dem Korpus und wird vom Guardian-Commit
mitgeschrieben. Es gehört in die `stage_corpus_artifacts`-Liste und in die
Trigger-Pfade von `validate-corpus.yml`, sonst veraltet es still — dieselbe
Falle wie bei `build-kernsatz-en.ts` (#115) und `verify-concept-voice.mjs`
(#119): eine Prüfung, die existiert, aber nicht läuft, wenn sich ihr
Gegenstand ändert.

### B — Das Kriterium: Richtungszahl statt Clustergröße

Ein Kandidat trägt künftig fünf Maße statt zwei:

| Maß | Frage | Herkunft |
|---|---|---|
| `degree` | Wie viele **verschiedene** bestehende Begriffe berühren die tragenden Einträge? | neu, aus A |
| `spread` | Wie verteilt sind diese Richtungen? Entropie über Nachbarn **und** über Endpoints | neu |
| `persistence` | Über wie viele Rebuilds hält es? | neu, aus A |
| `distinctness` | `1 − maxCosine` zu allen Begriffen | vorhanden |
| `evidence` | Zahl tragender kuratierter Einträge | vorhanden |

`spread` ist der Schutz gegen die Fälschung: eine Prompt-Schablone wie
`„Spannungsfeld: A ↔ B"` erzeugt viele Einträge mit immer derselben
Nachbarschaftsform. Verteilt man über Nachbarn *und* Endpoints, fällt das auf.
`MAX_FRACTION` bleibt als groberes Netz daneben stehen.

**Reif** heißt: `degree ≥ 3` verschiedene Begriffe **und** `spread` über einem
Boden **und** `persistence ≥ N` Läufe **und** Distinktheit **und** Evidenz.
Schwellen über `CONCEPT_CAND_*`-ENV, wie gehabt, mit konservativen Defaults.

Der tragende Gedanke: **ein neuer Begriff ist die wiederkehrende Lücke zwischen
mehreren bestehenden.** Eine Nachbarschaft verdichtet sich zu einem Knoten.
Wenn Einträge immer wieder `unverfuegbarkeit`, `echo-kammer` und `gelassenheit`
zusammenbringen und kein vorhandener Begriff deckt, was dazwischen liegt, dann
ist *das* der Kandidat — nicht das häufigste Stichwort eines Textclusters.

### C — Benennung bleibt menschlich

Der Mechanismus kann einen Kandidaten **reif** machen und laut melden. Aber ein
Begriff wird **gesetzt**, nicht extrahiert. Dieselbe Haltung trägt
`check-concept-graph` schon: Isolation ist `warning`, nicht `error`, weil „ob
ein Begriff angebunden gehört, Begriffsarbeit ist".

Konkret:

- Kandidaten schlagen **Stichwörter** vor, keinen Namen. Das Feld heißt nicht
  mehr `suggestedLabel`.
- Ein Label, das mit einer bestehenden Knoten-ID oder -Bezeichnung kollidiert,
  wird im Gate abgewiesen — umlaut- und schreibweisen-tolerant, gegen
  `NODES`, `PRINZIP_GROUPS` **und** `concept-nodes.json`. Behebt 3.2.
- Beschreibung und Kategorie bleiben Pflichtfelder des Menschen.

### D — Die Automatik, die sich verteidigen lässt

**Kanten automatisch, Knoten nicht.**

Eine Kante fügt **keinen Namen** hinzu. Sie behauptet nur, dass zwei bereits
gesetzte Begriffe zusammengehören, und sie ist rückholbar. Ein Paar mit genug
Ko-Vorkommen über genug Rebuilds kann ein Bot mit `actor: "auto"` erheben —
`promoteEdge` kann das längst, es fehlt allein der Aufrufer. **Das ist die
einzige Stelle, an der „automatisch ins Dauerhafte" ehrlich ist.** Der
`actor`-Wert hält die Unterscheidung zu den admin-gesetzten Kanten fest, und
`check-concept-graph` kann auto-erhobene Kanten getrennt zählen.

Für Knoten: eine **Reifungsmeldung** im CI — `::notice::` plus
Step-Summary-Tabelle, sobald ein Kandidat alle Schwellen überschreitet. Genau
das Muster von #119, das sich am 04.12.2026 bewährt hat: der Moment wird
gemeldet, statt unbemerkt zu verstreichen. Die Erhebung bleibt ein Klick, aber
mit allem vorbefüllt außer Label und Beschreibung.

### E — Nicht nach `conceptGraph.ts` zurückschreiben

Empfehlung, mit Begründung: Die JSON-Schicht **ist** dauerhaft und wird
gerendert. Ein Rückschreiben ins TypeScript bräuchte einen Deploy, bräche die
Append-only-Eigenschaft und löschte die Unterscheidung zwischen handgesetztem
Kern und Angelagertem — also genau die Unterscheidung, von der das Werk
handelt.

Eine **Kanonisierung** ist stattdessen ein redaktionelles Ereignis, wie eine
neue Auflage: der Autor entscheidet, dass ein angelagerter Begriff in den Kern
gehört, und setzt ihn dort. Ein Helfer kann das TS-Schnipsel für einen
dynamischen Knoten ausgeben, damit das ein Copy-Paste ist. Automatisch nie.

### F — Invariante im Wächter

`concept-graph-utils.ts` bekommt die Regel aus 3.3: ein Knoten aus
`concept-nodes.json` ohne Kante ist eine Warnung mit eigenem Regelnamen
(`isolated-promoted-node`), damit er nicht im allgemeinen
`isolated-node`-Rauschen untergeht. Dazu ein Test in
`scripts/__tests__/conceptGraph*.test.ts`.

---

## 5. Reihenfolge

1. **Die drei Fehler** (3.1 wirkungsloses Gate, 3.2 Label-Kollision, 3.3/F
   fehlende Invariante) — klein, unabhängig vom Rest, sofort machbar
2. **A** `concept-gravitation.json` — ohne Gedächtnis geht nichts weiter
3. **B** die fünf Maße in den Kandidaten
4. **D** Reifungsmeldung im CI, danach Auto-Erhebung für Kanten
5. **E** Kanonisierungs-Helfer, falls gewünscht

Schritt 1 und 2 sind der Hebel. 3 bis 5 bauen darauf auf und sind je für sich
klein.

---

## 6. Was dieser Plan nicht löst

**Der Korpus ist der Engpass, nicht der Mechanismus.** Die Kandidaten speisen
sich aus kuratierten Einträgen; am 05.12.2026 sind 243 von 615 kuratiert, 344
liegen als `raw` da. Ein feineres Reifungs-Kriterium auf einem Drittel des
Materials bleibt ein feineres Kriterium auf einem Drittel des Materials. Die
Kuratierung hängt am Repo-Secret `ADMIN_TOKEN` (Fallstrick #14) — solange der
`auto-curate`-Workflow rot läuft, wächst auch die Richter-Kritik nicht, die die
manuelle Sichtung überhaupt handhabbar macht.

**Richtungszahl ist nicht Qualität.** Dass eine Lücke wiederholt aus mehreren
Richtungen angelaufen wird, zeigt, dass dort *etwas* liegt. Ob es ein Begriff
ist oder bloß eine häufige Formulierung, zeigt es nicht. Das Maß macht einen
Kandidaten sichtbar, nicht richtig.

**Die Reifung kann nicht erzwingen, dass jemand hinsieht.** Der Mechanismus aus
D meldet. Gelesen werden muss die Meldung trotzdem — und die Erfahrung dieses
Repos ist, dass genau das die Stelle ist, an der Dinge liegen bleiben: 16
Kandidaten seit Monaten, 0 erhobene Knoten.
