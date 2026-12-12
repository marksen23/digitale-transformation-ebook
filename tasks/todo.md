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

- [ ] `scripts/verify-concept-candidates.mjs`: Verteilung von `1−maxCosine`
      über die kuratierten Einträge (Quantile), Kollisions- und
      Funktionswort-Anteil der aktuellen Liste. Rein messend, wie
      `verify-concept-voice.mjs`; läuft im `validate-corpus`-Rebuild advisory.
- [ ] `DISTINCT_MIN` auf ein begründetes Quantil umstellen (Wert aus der
      Messung, nicht geraten) — oder, wenn die Messung zeigt, dass der
      Vorfilter nichts beitragen kann, ihn **ersatzlos streichen** und nur die
      Centroid-Distinktheit behalten. Welches von beiden, entscheidet die Zahl.
- [ ] Labels gegen den Kanon prüfen (Begriffs-IDs, Labels, Wortteile, **plus**
      dynamische Knoten) → `belongsTo` statt Vorschlag.
- [ ] Datengetriebene Stoppwort-Schwelle (Dokumentfrequenz) gegen `deine`,
      `bedeutet`, `scheint`.
- [ ] Kandidaten nach Label deduplizieren (`triade` zweimal).
- [ ] Tests in `scripts/__tests__/` auf der reinen Logik (Kollision, Stoppwort,
      Dedupe, Quantil) — Rechnung nach `scripts/lib/`, damit sie ohne IO läuft.
- [ ] `ConceptCandidatesPanel.tsx`: `belongsTo`-Fälle getrennt zeigen, nicht
      als neue Begriffe.

### Phase 0b — zwei kleine, belegte Schulden (billig, unabhängig)

- [ ] Anker-Obergrenze in der Ausgabe-Format-Zeile beider Dienst-Prompts
      wiederholen. `genealogie: 9 Anker > 8` kam in **drei** Läufen in Folge,
      obwohl „höchstens 8" im Prompt steht — dasselbe Muster wie
      `minVorlaeufigkeit` (Fallstrick #16). Mit Test, dass beide Zahlen aus
      `LIMITS` stammen.
- [ ] CLAUDE.md-Zahlen entstauben: „135 kuratiert (Stand 2026-06-22)" — es sind
      **353**. Das Dokument hält seine eigene Lehre nicht (vgl. den Absatz über
      die Test-Anzahl). Zahl nennen oder weglassen, nicht veralten lassen.

### Phase A — Gravitation akkumulieren

- [ ] `client/public/concept-gravitation.json`, append-only: was heute
      `LandkartePage.tsx:150` pro Render neu rechnet und vergisst, wird ein
      Verlauf. Ohne das kann nichts „reifen", weil nichts sich sammelt.
- [ ] Im `validate-corpus`-Rebuild fortschreiben, nie überschreiben.

### Phase B — Reifegrade messen

- [ ] Fünf Maße je werdender Verbindung/Begriff: `degree`, `spread`,
      `persistence`, `distinctness`, `evidence`. Reif ab `degree ≥ 3`.
- [ ] `::notice::` im Rebuild, sobald etwas reif ist — das Signal, nicht die
      Tat (Muster aus #119).

### Phase C — Schutzwall unter dem Erhebungsweg

- [ ] Anker-Kante beim Erheben eines Knotens mitschreiben
      (`/api/admin/propose-concept`).
- [ ] Regel `isolated-promoted-node` als **Fehler** (dynamische Knoten),
      `isolated-node` bleibt `warning` (handgesetzte).

### Danach, erst wenn A1 existiert

- [ ] Ausgaben-Plan Schritt 3: Routen `/ausgaben/`, `/ausgaben/<A>/` im Repo
      `marksen23/resonanzvernunft` (Astro). Das Repo hängt nicht an dieser
      Session — muss attachiert werden.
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

(wird nach der Umsetzung gefüllt)
