# Metawerk: Resonanzstelle und Werkfortschreibung

Stand: 04.12.2026 · Prototyp · Bereich: `content/metawerk/`, `prompts/metawerk/`, `scripts/metawerk/`

Das Metawerk ist das Grundwerk der Resonanzvernunft, das sich aus der
Trilogie und ihren drei Kritiken fortschreibt und **nie vollendet** wird.
Dieser Prototyp macht die Fortschreibung zu einem wiederholbaren Prozess mit
zwei Diensten:

- **Resonanzstelle:** Ein humaner Impuls (Frage, Passage, Beobachtung) wird
  gegen Grundwerk, Begriffsnetz und geprüften Korpus gelegt und erzeugt eine
  vorläufige Resonanz: vorläufig, rückgebunden, öffnend.
- **Werkfortschreibung:** Aus geprüften Resonanzen entstehen schrittweise
  vorläufige Bestimmungen: versioniert, offen, formprinzipientreu.

Nichts davon ist an die öffentliche Seite angeschlossen. Alles Erzeugte
beginnt als `raw` und wird erst durch einen Menschen `geprueft` und
`aufgenommen`.

Der Begründungsgang ist eine zweite Schicht neben dieser Prosa. Er hat
eigene Regeln (`prompts/metawerk/apparatprinzipien.md`) und lässt
`formprinzipien.md` unberührt. Spezifikation:
[`docs/metawerk-apparat.md`](metawerk-apparat.md).

## Ablauf

```mermaid
flowchart TD
  H["Humaner Impuls<br/>(Frage · Passage · Beobachtung)<br/>herkunft: human-impuls<br/>unverändert gespeichert"] --> R
  subgraph RS["Resonanzstelle"]
    R["Rückbindung (deterministisch)<br/>BM25 über Werk-Chunks, Begriffsnetz,<br/>geprüften Korpus · optional Embeddings"] --> P1["Prompt: formprinzipien.md + spannungen.json<br/>+ resonanzstelle.md"]
    P1 --> M1["Modell (Gemini, Claude als Notnagel)<br/>oder --dry-run ohne Modell"]
    M1 --> G1{"Schutzwälle<br/>Form · Anker · Spannungen · Asymmetrie"}
    G1 -- "verletzt (bis 3 Versuche,<br/>Befunde als Korrektur)" --> M1
  end
  G1 -- "bestanden" --> RES["Resonanz RST-…<br/>herkunft: human-made-resonanz<br/>status: raw"]
  RES --> REV1{"Mensch prüft<br/>pnpm metawerk review"}
  REV1 -- verworfen --> X1["verworfen (bleibt erhalten)"]
  REV1 -- geprueft --> POOL
  K["Korpus approved/published<br/>+ bestätigte Erkenntnisse"] --> POOL["Geprüfter Pool"]
  subgraph WF["Werkfortschreibung"]
    POOL --> P2["Prompt: werkfortschreibung.md<br/>Fokus = am wenigsten abgedeckte Spannung"]
    P2 --> M2["Modell / --dry-run"]
    M2 --> G2{"Schutzwälle<br/>+ Grundlage geprüft<br/>+ Versionskette"}
    G2 -- verletzt --> M2
  end
  G2 -- bestanden --> B["Bestimmung BST-slug@vN<br/>herkunft: meta-verarbeitung<br/>vorlaeufig: true · status: raw"]
  B --> REV2{"Mensch prüft"}
  REV2 -- "geprueft / aufgenommen" --> NEXT["nächste Fassung vN+1<br/>(vN bleibt unverändert)"]
  NEXT --> P2
```

## Befehle

```bash
pnpm metawerk impuls --art frage --text "…" --von "Name"          # humaner Impuls, unverändert
pnpm metawerk impuls --aus-korpus <ID>                            # Leserfrage aus dem Korpus übernehmen
pnpm metawerk impuls --aus-werk <chunkId> --zitat "…"             # Passage aus dem Grundwerk (wörtlich geprüft)
pnpm metawerk resonanz --impuls IMP-… --dry-run                   # Prompt-Montage ohne Modell → tmp/metawerk/
pnpm metawerk resonanz --impuls IMP-… [--embed] [--backend auto|gemini|claude] [--hinweis "…"]
pnpm metawerk fortschreibung [--spannung <id>] [--thema "…"] [--slug <slug>] [--dry-run] [--hinweis "…"]
pnpm metawerk review RST-… --status geprueft --actor markus [--notiz "…"]
pnpm metawerk review BST-<slug>@v1 --status aufgenommen --actor markus
pnpm metawerk ausgabe                                             # zeigt den geprüften Werkstand (schreibt nichts)
pnpm metawerk ausgabe --anlass "…" --vorwort vorwort.md --actor markus  # erklärt ihn als Ausgabe A(N)
pnpm metawerk validate [--base origin/main]                       # alle Schutzwälle, auch Unveränderlichkeit
pnpm metawerk status                                              # Bestand, Prüf-Warteschlange, Spannungs-Abdeckung
pnpm metawerk kandidaten [--spannung <id>] [--limit n|0=alle] [--md <datei>]  # Leserfragen als Impuls-Kandidaten
pnpm metawerk pruefe-text <datei> --art resonanz --spannungen a,b # Formprüfung eines beliebigen Textes
```

Ohne Schlüssel läuft alles außer dem Modell-Aufruf: `--dry-run` schreibt den
vollständigen System- und User-Prompt samt erlaubten Ankern und Grundlage
nach `tmp/metawerk/` (git-ignoriert). Mit Schlüssel nutzt die Pipeline die
vorhandenen Wrapper `server/lib/geminiText.ts` (Default `gemini-2.5-pro`,
überschreibbar mit `METAWERK_MODEL`) und `server/lib/claudeClient.ts` als
Notnagel. `--embed` mischt die vorhandenen Gemini-Embeddings
(`werk-chunks.json`, `resonanzen-embeddings.json`) in die Rückbindung.

Auf GitHub: Workflow **Metawerk** (`.github/workflows/metawerk.yml`,
manuell). Er erzeugt einen Entwurf mit den Repo-Secrets, prüft ihn und legt
einen **Draft-PR** an. Er schreibt nie nach `main`, veröffentlicht und merged
nichts. Starten lässt er sich erst, wenn die Datei auf `main` liegt. Die
Eingabe `hinweis` entspricht `--hinweis`.

Push und PR laufen über das optionale Repo-Secret `METAWERK_PAT`, sonst über
`GITHUB_TOKEN`. Das ist nicht Kosmetik: an einem PR, den `GITHUB_TOKEN`
anlegt, startet GitHub keine Workflows, `ci.yml` bleibt bei null Checks und
der PR sieht aus wie ein unfertiger Review (CLAUDE.md #18). Ohne das Secret
läuft der Workflow unverändert weiter und sagt es mit einer Warnung.

Ein **Prüfhinweis** ist Meta-Verarbeitung, kein humaner Impuls. Er steuert,
welche Spannung im Text sichtbar bleiben soll, wird dem Modell als eigener
Block gegeben (nicht in `<USER_INPUT>`, nicht als Quelle) und im `audit_trail`
als Event `hinweis` vermerkt: actor `metawerk-pipeline`, Notiz beginnt mit
„Meta-Verarbeitung, Prüfhinweis“. Er ändert weder Hash noch Status, steht
nicht im Fließtext und setzt keine Formprinzipien außer Kraft. Ohne Hinweis
bleibt der Prompt wie bisher leer an dieser Stelle.

## Woher die Impulse kommen

Die Kette hängt am humanen Impuls, und der ist der Engpass: Stand 05.12.2026
liegen 3 Impulse im Metawerk, während der Korpus **133 impuls-fähige
Leserfragen** trägt — 104 davon in `raw`-Einträgen, die niemand angesehen hat.
Die Rückbindung sieht sie nicht (`korpusDocs` filtert auf
`approved`/`published`, Schutz vor Echo-Verstärkung, richtig so), und nichts
sonst listet sie auf.

`pnpm metawerk kandidaten` schließt diese Lücke — als Gegenstück zu
`nextTension` am anderen Ende der Kette. Es liest nur und erzeugt nichts; je
Zeile steht der fertige `impuls --aus-korpus`-Befehl.

- **Nur Leserfragen.** Dieselben Endpoints wie `corpusHumanQuestion`
  (`dialog`, `chapter`, `passage`), keine Master-Synthesen, keine
  redaktionellen Anschlussfragen, keine verworfenen Einträge. Ein Impuls trägt
  `herkunft: human-impuls`; eine maschinengeschriebene Zeile als Impuls
  einzuspeisen wäre eine Falschzuschreibung, dieselbe Sorte Fehler, die
  `servedBy` im Korpus verhindert. Der Status des Eintrags geht in die Ordnung
  **nicht** ein: die Frage eines `raw`-Eintrags ist so menschlich wie jede
  andere, er wird nur mitgeführt.
- **Form.** 40–600 Zeichen, Fragezeichen, und der Satz, der es trägt, braucht
  ein Fragewort. Abgewiesen werden nummerierte Listenpunkte („3. Diese Triade
  erschließt …") und Prompts, die einen vorangehenden Text fortsetzen
  („Für das Verständnis …", „Dabei …") — beides eingefügte Textblöcke, keine
  Impulse. Die Längengrenze ist am Bestand gemessen (Median 168, p75 201,
  p90 491 Zeichen).
- **Ordnung.** Erst: berührt die Frage überhaupt eine Spannung, die noch keine
  Bestimmung abdeckt. Dann **Fokus** — wenige Spannungen heißt zugespitzt.
  Dann die Belegstärke in den offenen Spannungen, dann die ID, damit die Liste
  zwischen Läufen stabil bleibt. Nicht nach der *Zahl* der Spannungen und nicht
  nach Länge: im ersten Lauf (05.12.2026) stand ein langer, vager Textblock auf
  Rang 1, weil er mehr Schlüsselwörter traf. Die Regression ist in
  `scripts/__tests__/metawerkKandidaten.test.ts` festgenagelt.
- **Grenze.** Die Zuordnung zur Spannung ist eine Wortliste über Frage-Text und
  Begriffs-Anker des Eintrags. Sie findet, worüber jemand *mit den Wörtern des
  Werks* gefragt hat — nicht, ob die Frage gut ist. Das Ergebnis ist eine
  Leseliste zum Auswählen, kein Urteil.

Die Rechnung liegt in `scripts/metawerk/lib/kandidaten.ts` (reine Logik, ohne
IO), die Ausgabe in `cli.ts:cmdKandidaten`.

## Formate

| Art | Pfad | herkunft | Status | content_hash |
|---|---|---|---|---|
| Impuls | `content/metawerk/impulse/IMP-YYYYMMDD-XXXXXX.md` | `human-impuls` | keiner (unveränderlich) | `sha256("" + "\n---\n" + text)` |
| Resonanz | `content/metawerk/resonanzen/RST-YYYYMMDD-XXXXXX.md` | `human-made-resonanz` | `raw → geprueft → aufgenommen`, `verworfen` | `sha256(impuls + "\n---\n" + vorbemerkung + "\n\n" + text)` |
| Bestimmung | `content/metawerk/bestimmungen/<slug>/vN.md` | `meta-verarbeitung` (oder `human-redaktion`) | wie oben, dazu immer `vorlaeufig: true` | `sha256(titel + "\n---\n" + vorbemerkung + "\n\n" + text)` |
| Ausgabe | `content/metawerk/ausgaben/A<N>.md` | `human-redaktion` | keiner (unveränderlich) | `sha256(titel + "\n---\n" + anlass + "\n\n" + vorwort)` |

Der Hash folgt der Korpus-Konvention (`sha256(prompt + "\n---\n" + response)`, 16 Hex).
Jede Datei trägt `audit_trail` wie der Korpus (`created` mit Hash, dann
`status-changed` mit `from`/`to`/`actor`). Dazu kommen:

- `spannungen`: IDs der bestimmenden Spannungen, in denen sich der Text bewegt (mindestens eine).
- `anker`: `werk:<chunkId>` und `begriff:<nodeId>` (bei Resonanzen auch `korpus:<id>`), höchstens 6 bzw. 8.
- `grundlage` (nur Bestimmungen): die geprüften Resonanzen, aus denen die Fassung entstand (`korpus:`, `erk:`, `rst:`).
- `offene_fragen`: Metadaten für die Kuratierung, nie im Fließtext.
- `schutzwall`: Fassung von Formprinzipien, Spannungen und Prompt, Zahl der Versuche, verbleibende Warnungen.
- `vorgaenger` (Bestimmungen ab v2): `BST-<slug>@v(N-1)`; bei Ausgaben ab A2: `MWA-A(N-1)`.
- `anlass` + `grundlage_korpus` (nur Ausgaben): der Grund der Ausgabe und der
  Korpus-Stand, aus dem das Metawerk gespeist wurde (`commit`, `kuratiert`).

## Wie die Festlegungen umgesetzt sind

Die verbindlichen Texte stehen wörtlich in
`prompts/metawerk/formprinzipien.md` und `prompts/metawerk/spannungen.md`
(+ Register `spannungen.json`). Beide Prompts betten sie ein. Die Prüfung
liegt in `scripts/metawerk/lib/guardrails.ts` (Text) und
`scripts/metawerk/lib/schema.ts` (Datensatz).

| Festlegung | Prompt | Maschinelle Prüfung | Datenfeld | Menschlich |
|---|---|---|---|---|
| 1 Gefaltete Prosa | Schreibregeln: Nebensätze, Einschübe, kein Merksatz | Ø Wörter/Satz ≥ 22 (Bestimmung 24), höchstens 15 % (12 %) Sätze unter 10 Wörtern, kein Einzelsatz-Absatz unter 18 Wörtern; zusammengezogene Wörter („dasEcho“) verboten, 2–6 (3–8) Absätze, 1200–4800 (1800–6500) Zeichen | — | Ob sich der Satz wirklich faltet und wieder öffnet |
| 2 Sichtbare Vorläufigkeit | „hier zeigt sich“, „bleibt offen“, „was sich entzieht“ | mindestens 2 (3) Vorläufigkeitsmarker; Gewissheitsfloskeln („zweifellos“, „offensichtlich“) verboten | `offene_fragen` nur als Metadaten | Offenheit lebt in der Prosa |
| 3 Bewegung ohne Aufhebung | keine Synthese, keine Vollendung | „Synthese“, „aufgehoben“, „Aufhebung“, „Vollendung“ verboten (außer verneint: „ohne Aufhebung“); unverneintes „dialektisch/Dialektik“ nur Warnung (Hinweis auf Aufhebung); letzter Absatz ohne Schlussgeste („So …“, „Damit …“), außer er öffnet selbst; **Fortschreibung ab v2** (`lib/fortschreibung.ts`): höchstens 30 % wörtlich übernommene Sätze, 4-Wort-Shingle-Jaccard ≤ 0,3, keine Kopie eines Vorgängerabsatzes (besonders des Schlussabsatzes), die offene Frage der Vorgängerfassung muss wiederkehren (nur Warnung, da lexikalisch) | Status ohne Endzustand | — |
| 4 Sparsame Genealogie | Anker nur als Spannungsmoment | kein „wie X zeigt“, „vgl.“, „siehe“, Abschnitts-/Teil-/Seitenverweis, keine Kennungen im Text; höchstens 3 (4) Namen der Tradition; Rosa höchstens einmal; höchstens 6 (8) Anker; nur Anker aus der erlaubten Liste | `anker` | — |
| 5 Begrenzte Herkunftsmarkierung | Herkunft nur in der Vorbemerkung | im Fließtext verboten: „KI“, „künstliche Intelligenz“, „Modell“, „Sprachmodell“, „Gemini“, „Claude“, „LLM“, „Prompt“, „generiert“, „Verfahren“; Vorbemerkung Pflicht, ≤ 320 Zeichen, benennt die maschinelle Herkunft | `vorbemerkung` (eigener Abschnitt), `herkunft`, `model` | — |
| 6 Verzicht auf Schließungsformen | keine Listen, Merksätze, Fazit | keine Listenzeilen, Überschriften, Fett-Etiketten, Zählwörter („Erstens“); „Fazit“, „Kernaussage“, „Merke“, „zusammenfassend“, „letztlich“, „somit ist“ u. a. verboten | — | — |
| Nie vollendet | „Das Metawerk ist nie vollendet“ | Status nur `raw/geprueft/aufgenommen/verworfen`; „final“ u. ä. abgewiesen; `vorlaeufig: true` Pflicht | `status`, `vorlaeufig` | `aufgenommen` bleibt vorläufig, neue Fassungen jederzeit |
| Humaner Input bleibt human | Impuls in `<USER_INPUT>` gerahmt | Impuls-Hash; Resonanz trägt den Impuls wörtlich; Impuls-Dateien dürfen sich nie ändern (`validate --base`) | `herkunft: human-impuls`, `eingereicht_von`, `ausgewaehlt_von`, `quelle` | Wer den Impuls gab |
| Human Made vs. Meta-Verarbeitung | in beiden Prompts benannt | `herkunft` passt zur Art (Resonanz → `human-made-resonanz`, Bestimmung → `meta-verarbeitung`) | `herkunft` | — |
| Kopplung über das Begriffsnetz | erlaubte Begriffe im Prompt | mindestens ein `begriff:`- und ein `werk:`-Anker, jeder Anker muss auflösen (Begriffsnetz `conceptGraph.ts`, `werk-chunks.json`, Korpus-Index) | `anker` | — |
| Fünf bestimmende Spannungen | Register im System-Prompt; Werkfortschreibung mit Fokus-Spannung | mindestens eine Spannung; jede deklarierte Spannung ist im Text sichtbar (Schlüsselwörter bzw. bei der epistemologischen Wendung mindestens eine der vier Bewegungen) **und** über ihre Begriffe/Werkstellen angebunden; `status`/`validate` melden, welche noch von keiner Bestimmung abgedeckt ist; die Fortschreibung wählt ohne Angabe die am wenigsten abgedeckte | `spannungen` | Ob die Spannung bewegt oder nur genannt wird |
| Asymmetrie (Mensch erlebt, Maschine prozessiert) | Schreibregel | der Maschine kein Erleben/Fühlen/Wollen/Verstehen/Absicht (außer nah verneint: „versteht nicht“) | — | — |
| Keine Destruktion, keine Systemarchitektur, keine Autorenstimme | Begründung über Kant, Hegel, Heidegger, Nietzsche | „widerlegt“, „Destruktion“, „Architektonik“, „Lehrsatz“, „ich behaupte“, „meines Erachtens“, Autorname verboten | — | — |
| Versionierung und Offenheit | Vorgängerregel: fortschreiben, nicht ersetzen | Versionskette lückenlos, `vorgaenger` korrekt, bestehende Fassungen und `audit_trail` unveränderlich (`validate --base`), Fortschreibung nur von geprüfter Vorfassung | `version`, `vorgaenger`, `content_hash`, `audit_trail` | Prüfung jeder Fassung |
| Nur Geprüftes wird fortgeschrieben | Grundlage ausdrücklich „geprüft“ | Grundlage nur Korpus `approved/published`, bestätigte Erkenntnisse, Metawerk-Resonanzen `geprueft/aufgenommen` | `grundlage` | — |

Was die Maschine nicht prüfen kann, bleibt dem Review: ob ein Satz sich
faltet statt nur lang zu sein, ob eine Spannung bewegt statt bloß erwähnt
wird, ob die Vorläufigkeit echt ist oder zur Floskel wird.

### Wenn die Schutzwälle dreimal ablehnen

Der Erzeugungsschritt versucht es dreimal (`--versuche n`) und hängt nach
jedem abgelehnten Entwurf eine Korrektur an den Prompt. Am 05.12.2026
scheiterte ein Lauf (Actions-Run `47542914198`) genau daran, dass diese
Korrektur zu kurz griff. Das Muster im Log war aufschlussreich:

| Versuch | Befund |
|---|---|
| 1 | `vorlaeufigkeit`: 2 Marker < 3 |
| 2 | `schliessung`: „abschließende“ · `genealogie`: 9 Anker > 8 |
| 3 | `vorlaeufigkeit`: 2 Marker < 3 · `genealogie`: 9 Anker > 8 |

Jeder Versuch behob, was ihm vorgehalten wurde, und riss dabei auf, was der
vorige eingehalten hatte. Zwei Ursachen, beide behoben:

- **Die Korrektur hatte kein Gedächtnis.** `befundeAlsKorrektur` nannte nur
  die Befunde des letzten Entwurfs; eine Regel, die ein Entwurf einhielt,
  fiel aus dem Prompt und war im nächsten wieder frei. Seitdem sammelt
  `sammleBefunde` (`scripts/metawerk/lib/guardrails.ts`) die Befunde über
  alle Versuche, und der Korrekturtext trägt eine **Halte-Liste**: Regeln,
  die der letzte Entwurf einhielt, die frühere aber verletzten, stehen
  weiter da — ohne ihre veralteten Zahlen.
- **Eine geprüfte Regel stand in keinem Prompt.** Die Vorläufigkeitsmarker
  nannten ihre Untergrenze nie — und der Prüfer zählt nur seine eigenen
  Wendungen, nicht Offenheit überhaupt. Beides steht jetzt in beiden
  Dienst-Prompts: `{{MIN_VORLAEUFIGKEIT}}` (aus `LIMITS[art]`, kann also
  nicht driften) und die gezählten Wendungen als Beispielliste. Ein Test
  prüft, dass jedes genannte Beispiel vom Prüfer tatsächlich gezählt wird,
  damit Prompt und Prüfer zusammenbleiben.
- **Die Anker-Obergrenze stand an der falschen Stelle** (korrigiert
  12.12.2026). Hier stand, sie nenne sich „seit immer" — das war halb wahr
  und darum irreführend: `höchstens {{MAX_ANKER}}` stand im **ANKER**-
  Abschnitt, aber die Zeile des **Ausgabeformats** unter `=== ANKER ===`
  sagte nur „Ein Anker pro Zeile, nur aus der erlaubten Liste". Das Modell
  liest sie beim Schreiben des Blocks, und `genealogie: 9 Anker > 8` kam in
  drei Läufen in Folge. Jetzt trägt die Format-Zeile die Grenze ebenfalls.
  `promptLimitVars` (`pipeline.ts`) ist die einzige Stelle, die `LIMITS` an
  Platzhalter bindet; drei Tests halten Prüfergrenze, gerenderte Zahl und
  die Zurückweisung bei genau eins darüber zusammen. Eine Regel kann im
  Prompt stehen und die Stelle doch nicht erreichen, die sie erfüllt —
  deshalb prüft der Test die Format-Zeile, nicht die Datei.

Die Formprinzipien selbst (`prompts/metawerk/formprinzipien.md`, wörtlich
festgelegt) blieben unberührt: geändert wurden nur die Dienst-Prompts
(`version` 3 → 4, am 12.12.2026 weiter auf 6 bzw. 7). Das ist wichtig, weil eine höhere
`formprinzipien_version` ältere Texte nur noch mit Warnungen messen würde
(`validate.ts`) — eine Prompt-Version tut das nicht.

Scheitert ein Lauf trotzdem: die Entwürfe liegen in `tmp/metawerk/`, im CI
als Artefakt `metawerk-entwuerfe-<run_id>`. Sie sind zu lesen, bevor man an
den Schwellen dreht — eine Ablehnung kann heißen, dass der Schutzwall zu eng
ist, und sie kann heißen, dass der Text wirklich schließt.

Der Fix selbst war zunächst nicht belegbar: `metawerk.yml` checkte fest
`ref: main` aus, eine Änderung an Prompts, Schutzwällen oder Pipeline ließ
sich also erst *nach* dem Merge laufen lassen. Seitdem baut der Workflow den
Ref, auf dem der Dispatch sitzt, und trennt wie `validate-corpus.yml`:

- **Dispatch auf `main`** — Entwurf erzeugen, Schutzwälle, Draft-PR.
- **Dispatch auf jedem anderen Ref** — derselbe Entwurf, zusätzlich als
  Artefakt `metawerk-pruef-<run_id>`. Der Draft-PR wird von `origin/main`
  geschnitten und enthält nur `content/metawerk`, nicht die Commits des
  Refs. Ein `::notice::` sagt das im Log. So lässt sich eine Änderung an
  Prompt oder Pipeline belegen, ohne sie mit dem Entwurf zu vermischen.

Der Step „Build-Basis nennen" loggt `[base] ref=… sha=…` und holt `main`
flach nach, weil `metawerk validate --base origin/main` die Vergleichsbasis
auch auf einem Branch braucht — `actions/checkout` holt nur den eigenen Ref.

## Warum die Form anders sein muss

Die klassischen Begründungsversuche zeigen, wogegen sich die Form des
Metawerks richtet. Kant baut eine Architektonik der reinen Vernunft, Hegel
ein System, in dem jede Bewegung aufgehoben wird, Heidegger eine Destruktion
der Tradition, Nietzsche philosophiert mit dem Hammer und spricht als
unverwechselbare Autorenstimme. Das Metawerk übernimmt keine dieser Gesten:
keine Destruktion (Abgrenzungen bleiben Spannung, nichts wird „widerlegt“),
keine Systemarchitektur (keine Gliederung, keine Vollendung, kein
Endstatus), keine reine Autorenstimme (es spricht aus dem Zwischen von
humanem Impuls und maschineller Antwort, nicht als „ich behaupte“). Das
Grundwerk selbst trägt diese Spannung: Teil VII sagt, die dritte Kritik
„vollende die Architektur“, und nennt im selben Atemzug die offene Aufgabe
einer vierten Kritik. Das Metawerk setzt bei der Aufgabe an, nicht bei der
Vollendung.

## Prüfen und Aufnehmen

1. Ein Entwurf kommt als `raw` (lokal oder als Draft-PR aus dem Workflow).
2. Lesen. Dann `pnpm metawerk review <ID> --status geprueft --actor <Name>`
   oder `--status verworfen`. Der Befehl ändert nur `status` und hängt ein
   Audit-Event an; der Text bleibt Byte für Byte.
3. Geprüfte Resonanzen fließen in den Pool der Werkfortschreibung.
4. Eine geprüfte Bestimmung kann `aufgenommen` werden. Sie bleibt vorläufig:
   die nächste Fortschreibung legt `vN+1` an, `vN` bleibt unverändert.
5. Wer selbst eine Fassung schreibt, legt sie als neue Version mit
   `herkunft: human-redaktion` an (Prototyp: von Hand, gleicher Validator).

CI (`ci.yml`) führt bei jedem PR `pnpm metawerk validate --base HEAD^1` aus:
Formprinzipien, Anker, Status-Gate, Hashes und die Unveränderlichkeit aller
bestehenden Dateien. Dazu prüfen die Vitest-Dateien
`scripts/__tests__/metawerk*.test.ts` die Schutzwälle, die Spezifikation
(jedes Zitat steht im Grundwerk, jeder Begriff im Begriffsnetz) und den
echten Bestand. (Hier stand eine Anzahl; sie war nach zwei Monaten falsch.
`pnpm test` zählt genauer.)

## Ausgaben: der erklärte Werkstand

Eine Fassung ist nachvollziehbar, ein **Werkstand** war es bis Dezember 2026
nicht: die Seite zeigt je Thema die jüngste veröffentlichte Fassung, und wenn
A auf v3 steht und B noch auf v1, ist dieser Zustand eine Mischung, die
niemand so verantwortet hat. Eine Ausgabe verantwortet sie.

Sie kopiert keinen Text, sondern zeigt auf Fassungen, die schon unveränderlich
daliegen:

```yaml
id: MWA-A1
nummer: 1
herkunft: human-redaktion
actor: Markus
vorgaenger: null
anlass: <warum es diese Ausgabe gibt — mindestens 40 Zeichen>
bestimmungen: [BST-<slug>@v1, …]   # je Thema genau eine Fassung
resonanzen:   [RST-…]
impulse:      [IMP-…]
grundlage_korpus: { commit: <sha>, kuratiert: <N> }
```

Darunter steht `# <Titel>` und das **Vorwort**: Prosa, von einem Menschen.
Ohne `--anlass` und `--vorwort` legt die CLI nichts an. Das ist Absicht — eine
automatisch erzeugte Ausgabe wäre Buchhaltung, eine Ausgabe, die sagt *warum*
sie nötig wurde, ist selbst Teil des Werks. Plan und Begründung:
[`docs/metawerk-ausgaben.md`](metawerk-ausgaben.md).

Fünf Regeln erzwingt `validateAusgabe` (`scripts/metawerk/lib/schema.ts`):

1. **Nie geändert.** Nicht nur der Text, die ganze Datei: der `audit_trail`
   trägt allein das `created`-Event, und `compareRevision` lässt an einer
   bestehenden Ausgabe keine Änderung durch (wie bei humanen Impulsen).
2. **Nur `geprueft`/`aufgenommen` darf gelistet werden** — dieselbe Linie wie
   `PUBLISH_STATUSES` in `marksen23/resonanzvernunft`. Wer sie ändert, muss
   beide Repos anfassen.
3. **Jede gelistete Referenz existiert**, Fassung inklusive
   (`BST-<slug>@v<N>` → `bestimmungen/<slug>/v<N>.md`).
4. **Die Kette ist lückenlos**: `nummer` fortlaufend ab 1, `vorgaenger` =
   A(N−1), keine Ausgabe verschwindet (ein Löschen meldet der Validator).
5. **Je Thema genau eine Fassung** in einer Ausgabe.

`pnpm metawerk ausgabe` ohne Argumente liest den Stand und schreibt nichts: je
Thema die jüngste geprüfte Fassung, die geprüften Resonanzen, deren Impulse —
und ausdrücklich, was fehlt (Themen ohne geprüfte Fassung, Spannungen ohne
Bestimmung in dieser Ausgabe). Das gehört ins Vorwort, nicht ins Schweigen.

**Zurückdrehen** heißt hier nicht löschen, sondern A(N+1), die auf die ältere
Fassung zeigt, mit einem `anlass`, der sagt warum
(`--bestimmungen BST-a@v1,BST-b@v2` setzt die Liste selbst). Die Rücknahme
wird sichtbar statt rückgängig — dieselbe Haltung wie das fehlende `final` und
die Anlagerung im Begriffsnetz.

## Anschluss an das Vorhandene

- **Erkenntnisse / Fortschreibung (#95):** Bestätigte Kernsätze
  (`resonanzen-erkenntnisse.json`) gehören zum geprüften Pool der
  Werkfortschreibung (`erk:<id>`). Die Druckseite `/fortschreibung` bleibt,
  wie sie ist.
- **RAG-Politik:** Wie `werkRetrieval.ts` zieht die Rückbindung nur
  kuratierte Einträge (`approved`/`published`), ohne Übersetzungen. `raw`
  fließt nie zurück (Schutz vor Echo-Verstärkung).
- **Auto-Kuratierung / Erkenntnis-Regeneration:** bleiben unberührt. Das
  Metawerk schreibt nicht in `content/resonanzen/` und nicht in
  `client/public/`.
- **Prompt-Safety:** `wrapUntrusted` und `UNTRUSTED_RULE` aus
  `server/lib/promptSafety.ts` rahmen Impuls und Korpus-Text.

## Grenzen des Prototyps und offene Punkte

- Die Rückbindung ist ohne Schlüssel rein lexikalisch (BM25 mit leichtem
  Stemming). Mit `--embed` kommt die semantische Nähe dazu.
- Die Formprüfung arbeitet mit Wortlisten und Satzstatistik. Sie fängt
  Oberflächenformen der Schließung, nicht jede Glättung. Schwellen stehen in
  `LIMITS` und sollten nach den ersten echten Läufen nachjustiert werden.
  Der erste Modell-Lauf (04.12.2026, nach #125) ist nach drei Versuchen an
  den Schutzwällen gescheitert, nicht an fehlenden Schlüsseln. Zwei typische
  Fehlalarme: „Damit bleibt die Bestimmung offen…“ galt als Schlussgeste;
  „vollendete Entitäten“ galt als Vollendung des Werks. Außerdem wurden
  zusätzlich genannte Spannungen ohne ihre Anker abgelehnt, weil die
  Resonanzstelle nur die Fokus-Anker erlaubte. Die Korrektur liegt in einem
  eigenen PR (Schlussabsatz nur ohne Öffnung, engeres Vollenden-Muster,
  alle Spannungsanker erlaubt, fehlende Pflichtanker werden ergänzt).
  Die Entwürfe des ersten Laufs liegen nicht im Repo; künftige Fehlschläge
  sichern `tmp/metawerk/` als Workflow-Artefakt. Mehrere Läufe dürfen sich
  nicht mehr gegenseitig in der Warteschlange abbrechen. Der zweite Lauf
  (nach #127) hat drei Resonanzen und eine Bestimmung als `raw` erzeugt
  (#128–#131). Daraus folgen zwei weitere Schutzwälle: unverneintes
  „dialektisch*“ als Warnung (etwa „dialektischen Gegenhalt“ in #130) und
  ein Fehler für zusammengezogene Wörter („dasEcho“ in #128). Die
  epistemologische Wendung gegenüber Rosa muss als eine ihrer vier
  Bewegungen hörbar sein, nicht nur durch den Namen; Rosa höchstens einmal.
  Die vier Entwürfe selbst bleiben unverändert; die neuen Prüfungen gelten
  für künftige Läufe. Warnungen allein lehnen einen Entwurf nicht ab, stehen
  aber im Korrekturprompt, wenn ein Fehler einen erneuten Versuch auslöst.
- Das Verbot von „KI“ und „Modell“ im Fließtext ist streng: Es zwingt, über
  die Maschine als Gegenüber zu sprechen. Wenn das zu eng ist, ist das eine
  Entscheidung für eine neue Fassung der Formprinzipien.
- Werk-Anker sind Chunk-IDs (`sha1(text)`); ändert sich der Buchtext, ändern
  sich die IDs, und der Spezifikations-Test schlägt an.
- Nicht an die Seite angeschlossen. Vorschlag: eine Leseseite `/metawerk`,
  die nur `aufgenommen`e Bestimmungen mit Vorbemerkung und Versionsverlauf
  zeigt, sowie Leser-Impulse nach dem Muster des bestehenden Vorschlags-Wegs
  (`/api/vorschlag`, #109: einreichen, ablegen, menschlich prüfen).


## Werkstellen-Anker und Neuschnitt des Grundwerks

`werk:<id>` ist `sha1(Chunk-Text)`. Wird `werk-chunks.json` neu geschnitten (z. B. nach `pnpm build:ebook` oder einem Lauf von validate-corpus), verschwinden IDs, obwohl die Stelle im Grundwerk steht — `validate` und CI würden rot.

Darum trägt jeder Datensatz zu jedem `werk:`-Anker einen **Text-Fingerabdruck** (optionales Frontmatter-Feld `anker_fingerprints`, abwärtskompatibel):

```yaml
anker_fingerprints:
  werk:4bf95981164b:
    fp: 10627224d5dff45c      # sha256 des normalisierten Chunk-Textes (16 Hex)
    anfang: der mensch wird durch die begegnung …   # erste 12 Wörter, normalisiert
```

- Fehlt eine ID, sucht `validate` den Chunk mit gleichem `fp` (oder, wenn kein Chunk mehr identisch ist, den **eindeutigen** Chunk, der mit `anfang` beginnt) und meldet eine **Warnung** mit der neuen ID. Löst weder ID noch Fingerabdruck auf, bleibt es ein **Fehler**.
- `pnpm metawerk validate --fix-anchors` stellt solche Anker um, ergänzt fehlende Fingerabdrücke und hängt je Datensatz ein `korrektur`-Event (actor `metawerk-pipeline`, unveränderter `content_hash`) an. Text, Status und Hash bleiben; `compareRevision` erlaubt Änderungen an `anker`/`anker_fingerprints` nur zusammen mit einem neuen `korrektur`-Event.
- Neu erzeugte Resonanzen und Bestimmungen schreiben die Fingerabdrücke selbst.
- `prompts/metawerk/spannungen.json` führt pro Werk-Anker ein `zitat`; `metawerkSpec.test.ts` prüft, dass es im Chunk steht. Nach einem Neuschnitt dort die Chunk-ID per Zitat nachziehen.


### Fortschreibungs-Schutzwall (ab Bestimmung v2)

Eine Fortschreibung soll weiterbewegen, nicht abschreiben. Der Lauf Rosa v2 (#161, verworfen am 11.12.2026) übernahm v1 zu über 60 % wörtlich, ohne dass eine Regel anschlug. `lib/fortschreibung.ts` prüft deshalb rein lexikalisch gegen die Vorgängerfassung:

| Prüfung | Maß | Schwelle | Wirkung |
|---|---|---|---|
| Abschrift | Wortanteil in (fast) wörtlich übernommenen Sätzen (3-Shingle-Jaccard ≥ 0,7 zu einem Vorgängersatz) | > 30 % | Fehler |
| Ähnlichkeit | Jaccard der 4-Wort-Shingles, Gesamttext | > 0,3 | Fehler |
| Absatzkopie | 3-Shingle-Jaccard eines Absatzes zu einem Vorgängerabsatz | ≥ 0,6 (Schlussabsatz gesondert gemeldet) | Fehler |
| Aufnahme der Offenheit | Anteil der Schlüsselwörter (≥ 6 Zeichen, ohne Funktionswörter) aus Schlussabsatz und offenen Fragen von vN-1, die in neu geschriebenen Sätzen wiederkehren | < 30 % | Warnung |

Die Aufnahme der Offenheit bleibt Warnung, weil eine Wortprobe Aufnahme nicht beweist; als Fehler würde sie Fortschreibungen ablehnen, die die Frage mit anderen Worten aufnehmen. Bei jedem Fehler gehen die Warnungen mit in die Korrekturrunde, zusammen mit dem Hinweis „Schreibe fort statt zu wiederholen“.

Eichung: Rosa v1 → v2 (#161): 60 % übernommen, Jaccard 0,71, Schlussabsatz 0,95 ähnlich, Aufnahme der Offenheit 4 % → fällt durch. Schattenlicht v1 → v2 (main): 0 % übernommen, Jaccard 0,0025, keine Absatzkopie, Aufnahme 51 % → besteht. Beide Fälle sind Tests (`metawerkFortschreibung.test.ts`, Fixture des verworfenen Textes).
