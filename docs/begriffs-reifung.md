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

---

## 7. Umsetzung Phase 0 (12.12.2026): die Liste ist benutzbar

Abschnitt 3.1 und 3.2 sind behoben. Was vorher stand und was jetzt steht,
gemessen mit `pnpm verify:concept-candidates` über 353 kuratierte Einträge und
50 Begriffe:

| | vorher | nachher |
|---|---|---|
| Vorschläge | 21 | **8** |
| davon Kanon-Begriffe | 6 (`freiheit`, `erkenntnis`, `vernunft`, `denken`, `selbst`, `echo`) | 0 |
| davon keine Nomen | 6 (`soll`, `bedeutet`, `scheint`, `deine`, `synthese`, `analyse`) | 0 |
| Duplikate | 1 (`triade`) | 0 |
| Gravitation (eigene Liste) | — | 3 (`beziehung → ich-du`, `andere → andere`, `freiheit → freiheit`) |

Die acht Vorschläge, sortiert nach Distinktheit: `urteil` (3 Einträge, 0.298),
`gilgamesch` (7, 0.286), `sache` (4, 0.281), `frage` (3, 0.265),
`rückbindung` (5, 0.240), `prinzip` (13, 0.220), `pfad` (36, 0.212),
`erschrecken` (3, 0.211).

### Was geändert wurde

**Die Schwelle ist ein Quantil, keine Zahl mehr.** `CONCEPT_CAND_DISTINCT_MIN
= 0.10` lag unter dem **Minimum** der gemessenen Verteilung (min 0.119, p25
0.210, median 0.245, p75 0.274, max 0.386) und ließ 353 von 353 Einträgen
durch. Das war das in 3.1 beschriebene wirkungslose Gate, nur schärfer belegt:
nicht „fast alles", sondern alles. Ursache ist ein Domänen-Bruch — ein
Begriffs-Embedding fasst Label plus zwei Sätze, ein Eintrag lange Q&A-Prosa;
zwischen beiden ist die Kosinus-Nähe strukturell niedrig, eine absolute Zahl
trifft dort nichts Bestimmtes. Jetzt schneidet `CONCEPT_CAND_DISTINCT_Q`
(Default **0.25**) ein Quantil der Verteilung: ein Quantil kann nicht wieder
stillschweigend zum No-Op werden, weil es per Konstruktion einen Anteil
wegnimmt. `CONCEPT_CAND_DISTINCT_MIN` bleibt als absoluter Notausgang, und die
Datei trägt unter `applied` den tatsächlich angewandten Wert.

Gemessene Empfindlichkeit: q0 → 15 Vorschläge, q0.25 → 8, q0.5 → 4, q0.75 → 3.
**0.25 ist eine Entscheidung, keine Ableitung.** Sie schneidet das Viertel weg,
das den bestehenden Begriffen am nächsten liegt, und hält die Liste lesbar; die
Arbeit an der Qualität leistet der Label-Filter. Wer tiefer schneiden will,
setzt eine ENV.

**Ein Label muss in diesem Korpus ein Nomen sein.** Die Keyword-Extraktion
nimmt `toLowerCase()` und wirft damit das Signal weg, das Deutsch gratis
liefert. Der naheliegende Ausweg — eine Dokumentfrequenz-Schwelle gegen
Füllwörter — ist gemessen und **widerlegt**: `bedeutet` hat df 13,5 %,
`scheint` 3,8 %, `soll` 2,4 %. Keine df-Schwelle fängt die drei, ohne halb
den Korpus mitzunehmen. Es trennt der Anteil der Vorkommen, die in Satzmitte
großgeschrieben sind:

```
  soll 0 % · bedeutet 0 % · scheint 0 % · deine 3 % · synthese 10 % · analyse 24 %
  selbst 32 %   ← Lücke →   prinzip 49 % · gilgamesch 58 % · triade 71 %
  freiheit 77 % · pfad 80 % · frage 81 % · erkenntnis 84 % · vernunft 86 % · urteil 98 %
```

`CONCEPT_CAND_NOUN_SHARE` = **0.40** liegt in dieser Lücke. Eine runde 0.5 oder
0.3 wäre dieselbe Trennung mit weniger Grund.

**Kanon-Treffer sind Gravitation, nicht Müll.** Ein Cluster, dessen stärkstes
nomenartiges Wort `freiheit` ist, handelt von Freiheit. Es als neuen Begriff
vorzuschlagen ist falsch; weiterzusuchen, bis ein unbekanntes Wort kommt, wäre
schlimmer — das erfände Neuheit. Es steht darum als `gravitation` im JSON und
als eigener Block im Admin-Panel, ohne Übernehmen-Knopf: ein Hinweis, wo sich
Material um einen bestehenden Begriff sammelt. Der Abgleich (`canonWordMap`)
nimmt IDs, Labels, deren **Wortteile** — `echo-kammer` trägt `echo` und
`kammer` bei — und die erhobenen dynamischen Knoten aus `concept-nodes.json`.
Letztere, damit ein gerade erhobener Begriff nicht im nächsten Build wieder
als „neu" erscheint.

### Wo die Rechnung liegt, und warum dort

`scripts/lib/concept-candidates-utils.ts` (`computeConceptCandidates`) — rein,
ohne IO, mit Tests in `scripts/__tests__/conceptCandidates.test.ts`. Zwei
Stellen rufen **dieselbe Funktion** auf: `build-resonanzen-index.ts`
(schreibt die JSON) und `scripts/verify-concept-candidates.ts` (misst). Das ist
der Punkt. Eine Messung, die den Mechanismus nachbaut, misst irgendwann etwas
anderes als das, was läuft — und dieses Repo hat dieses Muster oft genug
gesehen: `verify-concept-voice.mjs` lief in keinem Workflow, `minVorlaeufigkeit`
stand in keinem Prompt, der `auto-curate`-Gate-Step brach mit Exit 0 ab,
`artForFile` kannte eine Art nicht, Bot-PRs starteten kein CI.

Der Verify-Lauf hängt seitdem advisory (`continue-on-error`) im
`validate-corpus`-Rebuild und meldet per `::notice::` und Step-Summary, wenn
die Schwelle wieder alles durchlässt, Vorschläge bestehende Begriffe nennen,
Labels doppelt stehen oder keine Nomen sind. Er läuft auch lokal ohne
Gemini-Key und zeigt dann, was der nächste Build schreiben würde — das ist der
einzige Weg, diese Änderung ohne Schlüssel zu belegen.

**Beiläufiger Befund.** Bis zu dieser Arbeit prüfte `pnpm check` nur
`client/src`, `shared`, `server` und `scripts/metawerk` — **nicht**
`scripts/**`. Der ganze Build-Pfad war nie typgeprüft. `tsconfig.json` deckt
jetzt `scripts/**/*` ab; die drei Fehler, die dabei auffielen, stehen in
CLAUDE.md beim Quality-Gate.

### Was Phase 0 **nicht** tut

Die Liste ist lesbar, nicht beurteilt. Ob `pfad` (36 Einträge, 10 % des
kuratierten Korpus) ein Begriff oder eine häufige Formulierung der
`analyse/path`-Prompts ist, sagt kein Maß in diesem Abschnitt — das ist die
Frage, die Abschnitt B (Richtungszahl statt Clustergröße) stellt. Und niemand
ist dadurch verpflichtet hinzusehen; es sind jetzt 8 statt 21 Zeilen, die
liegen bleiben können.

---

## 8. Umsetzung Phase A (12.12.2026): der Verlauf, ohne den nichts reifen kann

Der Plan sagte: „was heute `LandkartePage.tsx:150` pro Render neu rechnet und
vergisst, wird ein Verlauf." Beim Nachsehen war das **halb richtig** — und die
andere Hälfte ist der eigentliche Befund:

Der Build rechnet dieselben zwei Größen längst. `writeNodeDensity` schreibt die
Gravitation pro Begriff nach `resonanzen-node-density.json`, und
`writeLinkPredictions` die Kookkurrenz der Paare nach
`resonanzen-link-predictions.json`. Beide **überschreiben** dabei den vorigen
Stand. Nach dem Guardian-Commit liegt der alte Wert nur noch in der
Git-Historie, also nicht als Reihe, die ein Maß lesen kann.

Es fehlte also nicht die Rechnung, sondern das Gedächtnis. Aus einer
Momentaufnahme ist nicht zu unterscheiden, ob eine werdende Verbindung seit
Wochen trägt oder gestern einmal aufblitzte — und genau das ist die Frage, die
Phase B (`persistence`) stellen will.

### Was jetzt da ist

`client/public/concept-gravitation.json`: eine Reihe von Tagespunkten. Jeder
Punkt hält, wie viele kuratierte Erkenntnisse jeden Begriff berühren und
welche Begriffspaare gemeinsam berührt werden, ohne schon eine Kante zu sein.

Der erste gemessene Stand (12.12.2026, `pnpm verify:concept-gravitation`,
353 kuratierte von 657 Einträgen):

| | |
|---|---|
| Begriffe im Netz | 52 eindeutig (50 Knoten, 3 Prinzip-Gruppen, 0 erhoben; eine Gruppe heißt wie ein Knoten) |
| davon berührt | 50 — zwei Begriffe hat der kuratierte Korpus nie berührt |
| Verbindungen | 134 kanonisch, 7 erhoben |
| werdende Verbindungen | 48 (ab 2 gemeinsamen Erkenntnissen) |
| stärkste Begriffe | `lm-verwandlung` 39 · `erkenntnis` 37 · `resonanzvernunft` 31 · `resonanz` 19 |
| stärkste werdende | `erkenntnis—sprache` 8 · `entfremdung—resonanzimperativ` 6 · `erkenntnis—raum` 6 |

### Vier Entscheidungen, die begründet gehören

**1. Basis ist der kuratierte Korpus, nicht alle Einträge.** Reifung mündet in
eine Erhebung in den Kanon, und dafür gilt dieselbe Regel wie für den
RAG-Rückkanal: nur Geprüftes wirkt zurück. Die Zahlen in
`resonanzen-node-density.json` (alle Einträge) sind deshalb bewusst andere und
bleiben, wie sie sind — die Heatmap der blinden Flecken fragt etwas anderes als
die Reifung.

**2. Ein Punkt pro Kalendertag, der heutige darf sich präzisieren.** Der
Rebuild läuft mehrmals täglich; ein Punkt pro Lauf wäre Rauschen und
Dateiwachstum ohne Erkenntnis. Jeder ältere Punkt ist eingefroren, und
`appendSnapshot` weigert sich, einen Snapshot einzufügen, der älter ist als der
jüngste Punkt (Uhr-Versatz, Lauf auf altem Checkout) — ein Test hält, dass
ältere Punkte Zeichen für Zeichen stehen bleiben.

**3. Bei Unlesbarkeit wird nicht geschrieben.** Diese Datei ist die einzige im
Korpus, die **kein Rebuild zurückholt**. Ist sie kaputt, gibt es eine
`::warning::` und der Build lässt sie in Ruhe, statt sie „zu reparieren", indem
er sie neu anlegt. Dasselbe bei null kuratierten Einträgen: ein Nullpunkt wäre
nicht die Messung „nichts kuratiert", sondern die Spur eines Laufs, dem der
Index fehlte — im Verlauf sehen beide gleich aus.

**4. Ein Punkt pro Zeile im JSON.** Ein neuer Tag ist damit genau eine
hinzugefügte Zeile im Diff. Durchformatiert wären es hundert, und der Verlauf
würde in den Guardian-Commits untergehen.

Ein Punkt wiegt beim heutigen Stand (52 Begriffe, 48 werdende Verbindungen)
etwa **1,9 KB**; ein Jahr täglicher Punkte also rund 700 KB. Das ist der Preis
und er ist genannt — wenn er einmal drückt, ist die Antwort nicht „kürzen",
sondern ältere Punkte zu verdichten (wöchentlich statt täglich), und das wäre
eine eigene Entscheidung mit eigener Begründung.

### Die Stelle, die es erfahren musste

Der Commit-Step von `validate-corpus.yml` addet eine **explizite Liste** von
Dateien plus einen Glob auf `client/public/resonanzen-*.json`. Der Verlauf
heißt nicht `resonanzen-*`, fällt also durch den Glob — er stand in der Liste
zu ergänzen, sonst hätte jeder Lauf ihn neu gebaut und der Commit ihn
vergessen. Ein Verlauf, der bei jedem Lauf von vorn beginnt, ist keiner.

Das ist zum sechsten Mal dasselbe Muster (vgl. CLAUDE.md #14, #16, #18, #19),
deshalb hält es hier ein Test: `scripts/__tests__/conceptGravitation.test.ts`
prüft, dass der Build genau diesen Pfad schreibt, der Workflow genau diesen
Pfad addet und den Mess-Lauf aufruft — und hält als dritte Zeile fest, *warum*
der Glob ihn nicht fängt.

### Wo die Rechnung liegt

`scripts/lib/concept-gravitation-utils.ts`: `computeGravitationSnapshot`,
`appendSnapshot`, `parseHistory`, `serializeHistory` — rein, ohne IO. Dazu
`advanceGravitation`, das entscheidet, **ob** geschrieben wird, und
`loadGravitationContext`, der einzige Teil mit Dateizugriff (die beiden
gewachsenen JSON-Schichten; die statischen Begriffe und Kanten kommen als
Argument herein, damit auch er prüfbar bleibt).

Die Entscheidung liegt absichtlich dort und nicht im Build: es sind die
Schutzregeln für die eine Datei, die niemand zurückbauen kann — die gehören
geprüft, nicht gehofft. `writeConceptGravitation` im Build macht nur noch IO
(lesen, schreiben, loggen), wie `writeConceptCandidates` seit Phase 0. 37 Tests
in `scripts/__tests__/conceptGravitation.test.ts`, davon neun allein auf die
Regeln: unlesbar → nicht überschreiben, null kuratiert → kein Nullpunkt,
gleicher Tag gleiche Zahlen → kein Schreiben, älterer Lauf → abgelehnt,
geändertes `minCo` → sichtbar, und jeder Fall mit einer Log-Zeile, damit es
keinen stillen Zustand gibt.

Build und `pnpm verify:concept-gravitation` rufen **dieselben** Funktionen auf,
aus dem Grund, der in Abschnitt 7 steht.

### Was Phase A **nicht** tut

Sie misst keine Reife. `degree`, `spread`, `persistence`, `distinctness`,
`evidence` sind Phase B, und sie brauchen eine Reihe: mit einem Punkt ist jede
`persistence` 1,0 und sagt nichts. Der Mess-Lauf sagt das von sich aus per
`::notice::`, solange weniger als drei Punkte da sind — damit niemand ein Maß
liest, das noch keine Grundlage hat.

Und sie zeigt nichts an. Die Landkarte rechnet weiter pro Render; eine Ansicht
des Verlaufs ist eine eigene Entscheidung, keine Folge dieser Datei.


---

## 9. Umsetzung Phase C (12.12.2026): verhindern vor erkennen

Phase C stand im Plan als Punkt 4 der Leitgedanken: „Ein erhobener Knoten sitzt
schon jetzt deterministisch an einem Anker-Begriff. Diese Anbindung soll beim
Erheben als Kante mitgeschrieben werden; die Validator-Regel ist das Netz
darunter, nicht der Mechanismus."

### Was war

`/api/admin/propose-concept` berechnet die Position eines neuen Begriffs aus
seinem `anchorId` — Winkel aus einem Hash der ID, Abstand aus dem Radius des
Ankers. Die Verwandtschaft war damit **eine Koordinate und sonst nichts**: im
Netz hing der erhobene Begriff ohne eine einzige Kante, war über die Adjazenz
nicht erreichbar, und `check-concept-graph` konnte das nur als `warning`
melden — zu Recht, denn die Regel kannte den Unterschied nicht.

### Was jetzt

**Die Kante entsteht im selben Vorgang.** Nach `acceptConceptNode` ruft die
Route `promoteEdge({ source: anchorId, target: cleanId })` mit einer Notiz, die
sagt, woher die Kante kommt, und der Evidenz des Gates. Der gerade geschriebene
Knoten steht explizit in `validIds` — der Raw-Cache kennt ihn noch nicht.

**Scheitert nur die Kante, wird das gesagt, nicht verschluckt.** Der Knoten
bleibt (er ist geschrieben), die Antwort trägt `anchorEdge: { ok: false, error }`,
und das Admin-Panel schreibt „ACHTUNG: die Anker-Kante … wurde NICHT
geschrieben … der Begriff hängt ohne Verbindung im Netz". Stillschweigen würde
genau den Zustand erzeugen, den der Wächter danach anschlägt — und ihn dem
Autor erst im CI zeigen.

**Die Regel unterscheidet jetzt zwei Arten von Einsamkeit.**

| | Regel | Stufe |
|---|---|---|
| handgesetzter Begriff ohne Kante | `isolated-node` | `warning` |
| **erhobener** Begriff ohne Kante | `isolated-promoted-node` | **`alarm`**, Exit 1 |

Die Asymmetrie ist die ganze Aussage. Ein handgesetzter Knoten ohne Kanten ist
eine offene Frage: ob er angebunden gehört, ist Begriffsarbeit, und die
entscheidet ein Mensch. Ein erhobener Knoten ohne Kanten ist keine Frage,
sondern ein abgebrochener Schreibvorgang — der Mechanismus kannte den Anker und
hat ihn nicht eingetragen. Der Alarm-Text sagt auch, wie es nachzutragen ist
(`/api/admin/promote-edge` gegen den `anchorId` des Knotens), statt nur „ist
isoliert" zu rufen.

### Dass es hält

`scripts/__tests__/concept-graph-utils.test.ts`, 7 neue Tests: der erhobene
Knoten ohne Kante ist Alarm und wird **nicht doppelt** gemeldet; der
handgesetzte bleibt Warnung; mit Anker-Kante ist er kein Befund; beide Arten
zugleich ergeben Alarm plus Warnung; und ohne Angabe erhobener Knoten verhält
sich alles wie vorher (ältere Aufrufer bleiben gültig).

Dazu zwei Tests, die den **Mechanismus** festhalten statt nur die Regel: dass
in der Route nach `acceptConceptNode` ein `promoteEdge` gegen den Anker folgt
und sein Ergebnis in der Antwort landet, und dass das Panel ein Scheitern
anzeigt. Sie lesen den Quelltext, weil die Route GitHub und Gemini braucht —
weniger schön als ein Lauf, aber mehr als nichts, und sie fangen genau den
Rückschritt, der hier zu befürchten ist: dass jemand die Kante wieder
herausnimmt oder ihr Scheitern verschweigt.

### Was Phase C **nicht** tut

Sie trägt die fehlenden Kanten bestehender erhobener Knoten nicht nach — es
gibt zurzeit keine (`concept-nodes.json` ist leer). Käme der Alarm je, wäre er
ein echter Befund und kein Altlastenrauschen.
---

## 10. Phase B — Reifegrade werdender Verbindungen (12.12.2026)

`client/public/concept-ripeness.json`, gerechnet von
`scripts/lib/concept-ripeness-utils.ts:computeEdgeRipeness`, geschrieben von
`build-resonanzen-index.ts:writeEdgeRipeness`. Grundlage ist der
Gravitations-Verlauf aus Phase A.

Die Frage: eine werdende Verbindung steht mit einer Zahl da — zwei Begriffe, N
gemeinsame kuratierte Erkenntnisse. Trägt sie, oder treffen sich nur zwei
häufige Begriffe so oft, wie der Zufall es vorsieht?

### Die sechs Maße

| Maß | Was es misst |
|---|---|
| `evidence` | Gelegenheiten, bei denen **beide** Begriffe gewählt wurden (bis 26.12.2026: kuratierte Einträge, die beide berühren — siehe Nachtrag unten) |
| `degree` | Zahl **verschiedener** weiterer Begriffe, die diese Einträge berühren |
| `spread` | Gleichmäßigkeit dieser Richtungen (normierte Entropie) |
| `endpointSpread` | dieselbe Rechnung über die `endpoint`-Felder |
| `persistence` | aufeinanderfolgende Tagespunkte **am Ende** der Reihe |
| `lift` | beobachtet / erwartet, mit erwartet = n(a)·n(b)/N |

Reif heißt: **alle sechs** Bedingungen halten. `missing` nennt sonst jede
fehlende einzeln, mit Zahl und Schwelle — eine Ablehnung ohne Grund wäre ein
stiller Zustand.

### Zwei Dinge, die anders sind als im Plan — und warum

**`lift` statt `distinctness`.** Der Plan (Abschnitt B) nennt als fünftes Maß
`1 − maxCosine`. Das ist das Maß eines *Begriffs-Kandidaten* und für ein
Begriffs-**Paar** nicht definiert: es gibt kein Embedding einer Kante. Die
Frage, die hier dieselbe Rolle spielt — ist das Zusammentreffen
überzufällig? —, beantwortet `lift`. Ein `lift` um 1 heißt: so oft, wie zwei
Begriffe dieser Häufigkeit sich ohnehin treffen würden.

**`spread` schneidet heute nichts.** Der Plan nennt `spread` „den Schutz gegen
die Fälschung". Gemessen am 12.12.2026 über 48 werdende Paare:

- verworfen hat `spread ≥ 0.5` **12 Paare — alle mit `degree` 1**, die
  `degree ≥ 3` schon verwirft. **Kein einziges** Paar fällt nur an `spread`.
- die 25 Paare über der `degree`-Schwelle liegen bei `spread` **0.890–1.000**.

Der Grund ist strukturell, nicht zufällig: bei `evidence` 2–8 erscheint jeder
Nachbar ein- bis zweimal, die Verteilung ist per Konstruktion fast
gleichmäßig. Normierte Entropie über drei Richtungen liegt selbst bei 4-zu-1-zu-1
noch bei 0.79; erst eine 18-zu-1-zu-1-Konzentration drückt sie unter 0.5 — und
so viel Evidenz hat heute kein Paar. Die Schwelle bleibt als Boden stehen, sie
wird beißen, wenn die Evidenzzahlen wachsen (ein Test hält diesen Fall fest).
Aber **heute ist sie kein Schutz**, und wer sich auf sie verlässt, verlässt
sich auf nichts.

Das ist dasselbe Muster wie Fallstrick #19 (`CONCEPT_CAND_DISTINCT_MIN` lag
unter dem Minimum der gemessenen Verteilung und ließ 353 von 353 durch) — hier
**vor** der Inbetriebnahme gemessen statt nach einem Jahr unbrauchbarer
Vorschläge.

### Was den Zweck des Plans tatsächlich erfüllt: `endpointSpread`

Dieselbe Messung zeigt die Bedingung, die trägt: **14 der 25** Paare über der
`degree`-Schwelle haben `endpointSpread` **genau 0.00** — ihre ganze Evidenz
kommt aus einem **einzigen** Endpoint, also aus einer Prompt-Schablone. Genau
die Fälschung, die der Plan fürchtete, nur an einer anderen Achse.

Die Daten haben dort eine Lücke: **0.00 → 0.81, nichts dazwischen.** Die
Schwelle 0.5 liegt in dieser Lücke, nicht auf einer runden Zahl am Rand der
Verteilung — dieselbe Begründungsform wie `NOUN_SHARE` 0.40 in Fallstrick #19.
Sie schneidet 4 der 10 Paare, die ohne die `persistence`-Bedingung reif wären,
darunter `antwort ↔ zwischen`: das stärkste Paar nach `evidence` (5), dessen
ganze Evidenz aus einem Endpoint kommt. `spread` hätte es durchgelassen.

### Stand der Messung (12.12.2026)

48 werdende Paare, 353 kuratierte Einträge, **ein** Punkt im Verlauf.

| Maß | min | p25 | Median | p75 | max |
|---|---|---|---|---|---|
| `degree` | 1 | 1 | 3 | 5 | 8 |
| `spread` | 0 | 0 | 0.98 | 1 | 1 |
| `endpointSpread` | 0 | 0 | 0.811 | 1 | 1 |
| `lift` | 1.34 | 3.25 | 8.02 | 11.21 | 22.06 |

**Reif: 0 von 48** — und das ist richtig, nicht ein Fehler. `persistence ≥ 3`
ist bei einem Punkt für keine Verbindung erfüllbar. Ohne diese Bedingung wären
**6** reif. Der Mess-Lauf sagt das von sich aus per `::notice::`, damit niemand
die Null als Befund liest.

### Was Phase B nicht tut

Sie erhebt nichts. Reife meldet der Rebuild als `::notice::` — erhoben wird
über `/api/admin/promote-edge`, von Hand. Der Satz aus Abschnitt B gilt
unverändert: *der Mechanismus kann einen Kandidaten reif machen und laut
melden; aber ein Begriff wird gesetzt, nicht extrahiert.*

Und sie rührt die **Begriffs**-Kandidaten nicht an. Die behalten ihre Maße aus
Phase 0, bis die Entscheidung über `pfad` (36 Einträge) und `prinzip` (13)
gefallen ist — ob das Begriffe sind oder Prompt-Schablonen-Moden. Diese
Entscheidung ändert, was in der Liste stehen soll, und sie ist nicht meine.

### Nachtrag 26.12.2026: Gelegenheiten statt Einträge

Bei einer Pfad-Analyse wählt der Leser Start und Ziel; die Begriffe dazwischen
sucht der Code entlang der vorhandenen Kanten, und `nodeIds` speichert alle.
Zählten sie, belegte das Netz sich selbst. Gemessen am Stand von `korpus-live`
(714 Einträge, 401 kuratiert → 265 Gelegenheiten):

| Verbindung | Einträge | Gelegenheiten |
|---|---|---|
| `erkenntnis ↔ sprache` | 9 | 3 |
| `denken ↔ echo` | 4 | 2 |
| `lm-verwandlung ↔ stimme` | 4 | 2 |
| `vernunft ↔ zwischen` | 3 | 2 |
| `bewusstsein ↔ dasein` | 4 | 1 |
| `denken ↔ resonanzvernunft` | 4 | 1 |
| `dasein ↔ resonanz` | 3 | 1 |

Reif vorher 7, nachher **0 von 54**. Die Regeln stehen im Kopf von
`concept-ripeness-utils.ts`. Die sieben schon **erhobenen** Kanten, mit demselben
Maß:

| Erhobene Kante | Einträge | Gelegenheiten |
|---|---|---|
| `erkenntnis ↔ lm-verwandlung` | 24 | 4 |
| `echo-kammer ↔ unverfuegbarkeit` | 5 | 3 |
| `antwort ↔ resonanz` | 4 | 1 |
| `bewusstsein ↔ moment` | 1 | 1 |
| `moment ↔ zwischen` | 2 | 0 |
| `stimme ↔ zwischen` | 2 | 0 |
| `klang ↔ zwischen` | 1 | 0 |

Null heißt: kein Leser hat die beiden gewählt, nur Pfade führten vorbei. Es
heißt **nicht**, dass die Kante falsch ist — das entscheidet der Begriff, nicht
die Zahl.

---

## 11. Phase D — der Automat für Kanten (28.12.2026)

Abschnitt D oben nennt die Bedingung: `promoteEdge` konnte `actor: "auto"`
längst, es fehlte der Aufrufer. Seit Phase B gibt es das Signal, seit dem
26.12.2026 zählt es Gelegenheiten statt Einträge, und der Admin-Bereich kennt
entfernte Kanten. Damit ist der Aufrufer vertretbar.

### Was gebaut ist

| Teil | Ort | Aufgabe |
|---|---|---|
| Regel | `server/lib/autoPromoteEdges.ts` (`planAutoPromotions`) | welche reifen Paare, in welcher Reihenfolge, wie viele |
| Route | `POST /api/admin/auto-promote-edges` (`preview` \| `apply`) | liest Reifegrade und Schicht, ruft `promoteEdge` |
| Schalter | `AUTO_PROMOTE_EDGE_MAX` in `/admin/settings` | Kanten je Lauf, **0 = aus** |
| Aufrufer | `scripts/auto-promote-edges.ts`, `.github/workflows/auto-promote-edges.yml` | täglich, 05:37 UTC |
| Anzeige | `/admin/health` → „Erhobene Kanten" | „automatisch erhoben" statt „erhoben" |

### Vier Entscheidungen, die begründet gehören

1. **Keine zweite Reife-Schwelle.** Der Automat erhebt, was `ripe: true` trägt,
   und rechnet nichts nach. Eine strengere Schwelle nur für ihn wären zwei
   Definitionen von „reif" an zwei Orten. Wer ihn vorsichtiger will, hebt
   `RIPENESS_*` — dann sieht auch der Mensch am Knopf dasselbe.
2. **Der Server schreibt, nicht der Rebuild.** Der Rebuild hätte die Kante
   direkt in `concept-edges.json` setzen können. Dann gäbe es eine zweite
   Stelle, die `removed` mitführen muss, und eine, die es vergessen kann.
3. **Ausgeliefert aus.** Ein Merge ändert am Netz nichts. Eingeschaltet wird
   im Admin-Bereich, deploy-frei, und genauso wieder aus. Solange der Schalter
   auf 0 steht, meldet der Lauf per `::notice::`, was wartet.
4. **Was er über das Paar hinaus verlangt, betrifft die Datei.** Zählung nach
   Gelegenheiten (`counting: "occasions"`) und höchstens 7 Tage alt. Ein Mensch
   am Knopf sieht eine alte Datei, ein Automat nicht. Eingeschaltet und
   gesperrt ist ein **roter** Lauf: grün ohne Wirkung wäre der Zustand aus
   CLAUDE.md #14.

### Was er nicht tut

- **Keine Knoten.** Ein Begriff wird gesetzt, nicht extrahiert (Abschnitt C).
- **Kein Zurückholen.** Bewusst Entferntes weist `promoteEdge` ab; `restore`
  kennt der Automat nicht.
- **Kein Zurücknehmen.** Fällt eine automatisch erhobene Kante später unter die
  Schwelle, bleibt sie stehen. Zurücknehmen ist eine Entscheidung mit Grund.

### Stand am 28.12.2026

Eine von 72 Verbindungen ist reif: `gelassenheit ↔ schweigen` (3 Gelegenheiten
aus 4 Einträgen, Lift 7,29, 14 Tagespunkte in Folge). Mit Schalter 1 erhöbe der
erste Lauf genau diese. 3 Gelegenheiten sind die Schwelle, nicht mehr.

### Dass es hält

`server/__tests__/autoPromoteEdges.test.ts` prüft die Regel und den Weg durch
die Route bis zum Schreiben, `scripts/__tests__/autoPromote.test.ts` den Lauf.
Drei Gegenproben am Code, jede mit zwei roten Tests: ohne die Regel für
Entferntes, mit wirkungsloser Datei-Sperre, mit einer Route, die den Schalter
übergeht.

### Offen

Nicht am Live-Server gelaufen. Der erste echte Lauf ist der Beleg.
