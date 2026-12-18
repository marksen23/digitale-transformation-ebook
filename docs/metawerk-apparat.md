# Begründungsgang: der Apparat des Metawerks

Stand: 18.12.2026 · M0, M1 und M2 · Bereich: `content/metawerk/apparat/`,
`prompts/metawerk/apparatprinzipien.md`, `prompts/metawerk/apparat/`,
`scripts/metawerk/apparat/`

Der Begründungsgang ist die Spalte neben der Metawerk-Prosa. Die Prosa
bewegt sich in den fünf Spannungen und bleibt vorläufig. Der Apparat legt
offen, **worauf** ein Satz sich stützt: welche These, welche Prämisse,
welches wörtliche Zitat, welche Quelle, welcher Einwand. Er beweist in
dieser Phase nichts. Ein Befund, der besteht, ist **gültig relativ zu
Prämissen**, nie bewiesen wahr.

M0 ist diese Spezifikation. M1 ist das Datenmodell, der Validator und der
Pilot zu Spannung 2. Beides läuft ohne Modell und ohne API. M2 schlägt aus
demselben Pilot Thesen, Definitionen und Ausgangssätze vor. Der Aufruf ist
ein eigener Lauf mit Deckel. Was er schreibt, bleibt `raw`.

## Zwei Schichten

| | Prosa | Apparat |
|---|---|---|
| Regeln | `prompts/metawerk/formprinzipien.md` | `prompts/metawerk/apparatprinzipien.md` |
| Ort | `impulse/`, `resonanzen/`, `bestimmungen/`, `ausgaben/` | `content/metawerk/apparat/` |
| Anspruch | gefaltete, vorläufige Prosa | Argumentkarte, Zitat, Quelle |
| Prüfung | `pnpm metawerk validate` (Formprinzipien und Apparat) | `pnpm metawerk apparat validate` |

`formprinzipien.md` gilt hier nicht und wird von diesem Apparat nicht
geändert. Die Prosa zitiert den Apparat nicht im Fließtext. Der Apparat
schreibt die Prosa nicht fort.

## Entscheidungen

Festgehalten, weil der Validator sie erzwingt und nicht nur erwähnt.

| | Entscheidung | Folge im Bestand |
|---|---|---|
| E1 | Zwei Schichten. Prosa und Formprinzipien bleiben, wie sie sind. | Eigene Prinzipiendatei, eigener Ordner, eigene Prüfungen. |
| E2 | Die Spalte heißt Begründungsgang. „Beweis“ nur für formal geprüfte Teile. Befunde heißen nie „bewiesen wahr“. | Ergebnis `gueltig-relativ` / `nicht-gueltig` / `offen`. Status `bewiesen` ist keiner. |
| E3 | Argumentkarte für jedes Argument. Z3 erst in M3, für ausgewählte Kernargumente. Kein Lean. | `notation: argumentkarte`. `lesart_bestaetigt_von: null`, bis Markus die Lesart bestätigt. `z3` und `lean` sind Schemafehler. |
| E4 | Pilot ist Spannung 2, die vierfache Abgrenzung gegenüber Rosa in Teil V, 1.3. | Handgesetzte Thesen, ein Argument, Werkquellen. Zitate aus `werk-chunks.json`. |
| E5 | Grundsätze setzt Markus. Maschinen liefern nur Vorschläge mit wörtlichem Werkzitat. | `art: grundsatz` nur mit `herkunft: human-redaktion`. Ein Werkzitat als Prämisse warnt (`unbegruendete-praemisse`), bis es Grundsatz oder Folgerung ist. |
| E6 | M0–M1 ohne Modell und ohne API. | `model: keines`, wo nichts generiert wurde. DOI und ISBN werden lokal geprüft, nicht aufgelöst. |
| E7 | Zuerst nur das Repo. Start ist `raw` und `vorlaeufig: true`. Öffentlich wird in M5 nur `aufgenommen`. | `vorlaeufig` muss wahr bleiben. Kein Export, keine Seite. |
| E8 | Literatur nur mit DOI oder ISBN und von einem Menschen bestätigter Stelle. Startliste ist `philosophyMap.ts`. | Format und Prüfziffer immer, wenn eine Kennung dasteht. Pflicht werden sie erst bei `geprueft` / `aufgenommen`. Titel, die nicht in der Karte stehen, sind keine Quelle. |

## Objekttypen

Alle liegen unter `content/metawerk/apparat/`. Versionierte Typen bekommen
eine neue Fassung als neue Datei. Die anderen bekommen eine neue ID. Nichts
wird an Ort und Stelle umgeschrieben, außer `status` und `audit_trail`
(und Werkstellen-Anker nur mit einem neuen `korrektur`-Event).

### These `thesen/THS-<slug>/vN.md`

Der Satz, über den der Gang spricht.

| Feld | Werte |
|---|---|
| `art` | `grundsatz` · `these` · `folgerung` · `abgrenzung` |
| `vorschlag` | nur `ausgangssatz`, und nur dann: Kennzeichnung eines maschinellen Vorschlags. `art` bleibt `these`. |
| `satz` | der Satz, im Abschnitt `## Satz` |
| `zitat` | wörtlicher Ausschnitt, im Abschnitt `## Zitat`; bei `werk-zitat` identisch mit dem Satz |
| `werk_anker` | `werk:<chunkId>` |
| `quelle` | `QLL-…`, optional |
| `spannungen` | mindestens eine ID aus `spannungen.json` |
| `anker` | `werk:` und `begriff:` wie im Metawerk |

`art` ist hier die Satzart, nicht die Objektart. Die Objektart steht im
Ordner. Ein Grundsatz ohne `human-redaktion` ist ein Fehler: den setzt nur
ein Mensch.

### Definition `definitionen/DEF-<begriff>/vN.md`

| Feld | Werte |
|---|---|
| `begriff` | Knoten-ID aus `conceptGraph.ts`. Die ID der Datei ist `DEF-<begriff>`. |
| `definitionsart` | `nominal` · `real` · `abgrenzend` · `gebrauch` |
| `definiens` | Abschnitt `## Definiens` |
| `verwendete_termini` | `DEF-…@vN`. Daraus besteht der Definitionsgraph. |

Begriffe, die das Definiens benutzt und die selbst nicht definiert sind,
stehen nicht in der Liste. Die Liste ist der Graph, kein geratener
Wortschatz.

### Argument `argumente/ARG-<slug>/vN.md`

Die Argumentkarte.

| Feld | Werte |
|---|---|
| `praemissen` | `THS-…@vN`, mindestens eine |
| `folgerung` | `THS-…@vN` |
| `schlussform` | `deduktiv` · `abduktiv` · `transzendental` · `analogisch` |
| `formalisierung` | optional. `notation: argumentkarte`, `lesart`, `lesart_bestaetigt_von` |
| `befunde` | `PRF-…`, darf leer sein |
| `einwaende` | `EIN-…`, darf leer sein |
| Karte | Abschnitt `## Karte`, die lesbare Fassung der Struktur |

Die Schlussform **nennt das Muster** der Karte. Sie stellt nicht fest, dass
der Schluss gilt. Das täte erst ein Befund, und den gibt es in M1 nicht.
`lesart_bestaetigt_von: null` heißt: niemand hat diese Lesart bestätigt.

### Quelle `quellen/QLL-<id>.md`

| `typ` | Pflicht |
|---|---|
| `werk` | `werk_anker`, `herkunft: werk-zitat`, wörtliches `zitat` |
| `korpus` | `korpus_id` aus dem Resonanz-Index |
| `erkenntnis` | `erkenntnis_id` |
| `literatur` | `philosoph`, `titel`, `jahr` als keyWork in `philosophyMap.ts` |

Literatur im Status `geprueft` oder `aufgenommen` braucht zusätzlich eine
gültige `doi` oder `isbn`, `stelle.angabe`, `stelle.bestaetigt_von` und
`geprueft_von`. Vorher ist sie ein Eintrag der Startliste, kein Beleg.
DOI wird als nackte Kennung `10.<4–9 Ziffern>/<suffix>` geprüft, ISBN-10
und ISBN-13 an der Prüfziffer. Bindestriche sind erlaubt. Eine URL ist
keine Kennung. Ob die Kennung auf einen Katalog zeigt, prüft M1 nicht:
das wäre ein Netzaufruf.

### Einwand `einwaende/EIN-<id>.md`

`ziel` ist `THS-…@vN` oder `ARG-…@vN`. `art`: `gegen-praemisse`,
`gegen-schluss`, `gegen-deutung`, `gegen-zitat`. `rolle`: `gegenposition`,
`grenzfall`, `selbstkritik`. Der Text ist die Steelman-Fassung
(`## Steelman`). `herkunft` ist `human-redaktion` oder `modell-einwand`;
letzterer nennt das Modell und kommt in M1 nicht vor.

### Erwiderung `erwiderungen/ERW-<id>.md`

`einwand` zeigt auf `EIN-…`. Text im Abschnitt `## Erwiderung`. Herkunft
`human-redaktion` oder `meta-rekonstruktion`.

### Befund `befunde/PRF-<id>.json`

Ein Lauf einer Prüfung, nicht ein Urteil über die Sache.

| Feld | Werte |
|---|---|
| `pruefart` | `zitat-treue` · `zirkelschluss` · `zirkeldefinition` · `schema` · `literatur-kennung` · `referenz` · `extraktion` |
| `ergebnis` | `gueltig-relativ` · `nicht-gueltig` · `offen` |
| `werkzeug`, `werkzeug_version` | was gelaufen ist |
| `eingabe_hash` | 16 Hex, der Hash der geprüften Eingabe |
| `reproduzierbar` | nur `true` darf `gueltig-relativ` tragen oder `geprueft` / `aufgenommen` werden |
| `ziel` | eine Apparat-Referenz |

`z3` ist hier kein Wert. Ein Befund wird nicht korrigiert: ein anderes
Ergebnis ist eine neue ID.

### Offener Punkt `offen/OPP-<id>.md`

`frage` (mit Fragezeichen), `thesen` als `THS-…@vN`, `spannungen`. Eine
offene Stelle ist keine These und kein Schluss.

## Gemeinsame Metadaten

Wie im Metawerk, mit der Herkunft des Apparats.

| Feld | Regel |
|---|---|
| `status` | `raw` → `geprueft` → `aufgenommen`, oder `verworfen`. Kein Sprung von `raw` nach `aufgenommen`. Kein `final`, kein `bewiesen`. `aufgenommen` darf nach `verworfen`, nicht in einen Endzustand. |
| `vorlaeufig` | immer `true` |
| `herkunft` | `werk-zitat` · `human-redaktion` · `meta-rekonstruktion` · `modell-einwand`, je Typ eingeschränkt (siehe Prinzipien und `HERKUNFT_FUER`) |
| `model` | `keines`, wenn kein Modell gesprochen hat. `werk-zitat` und Befunde in M1 sind immer `keines`. |
| `content_hash` | `sha256(prompt + "\\n---\\n" + response)`, 16 Hex, wie der Korpus. These: Zitat vor dem Trenner, Satz danach. Die übrigen Texte: leerer Prompt, Text danach. Befund: die Prüffelder. |
| `audit_trail` | erstes Event `created` mit Hash. Danach nur `status-changed` (menschlicher Actor; `system`, `metawerk-pipeline` und `apparat-pilot` zählen nicht) oder `korrektur` mit neuem Hash und Notiz. Der Trail wächst, er wird nicht umgeschrieben. |
| `anker_fingerprints` | zu jedem `werk:`-Anker `fp` (sha256 des normalisierten Chunk-Textes, 16 Hex) und `anfang` (erste zwölf normalisierten Wörter). Dieselbe Rechnung wie im Metawerk. |
| `apparatprinzipien_version` | Fassung von `apparatprinzipien.md`. Weicht sie ab, ist das eine Warnung. |

`content_hash` deckt den Text. Anker und Fingerabdruck stecken nicht im
Hash: eine nachgezogene Chunk-ID ändert den Satz nicht. Sie braucht trotzdem
ein `korrektur`-Event, sobald die Datei schon auf der Basis liegt.

## Status

```mermaid
flowchart LR
  raw --> geprueft
  raw --> verworfen
  geprueft --> aufgenommen
  geprueft --> verworfen
  geprueft --> raw
  aufgenommen --> verworfen
  verworfen --> raw
```

`aufgenommen` bleibt `vorlaeufig: true`. Eine Rücknahme ist `verworfen`,
keine Löschung. Verworfene Argumente und Definitionen tragen nicht mehr im
Graphen: sie begründen keine Prämisse und schließen keinen Kreis.

Einen Review-Befehl für den Apparat gibt es in M4. Bis dahin gilt die
Audit-Regel; `pnpm metawerk review` kennt die Apparat-IDs noch nicht.

## Prüfregeln

`pnpm metawerk apparat validate` und, mitlaufend, `pnpm metawerk validate`.
Fehler beenden mit Exit 1. Warnungen nicht. In CI (`.github/workflows/ci.yml`)
läuft bei einem Pull Request beides mit `--base HEAD^1`.

| Regel | Schwere | Was geprüft wird |
|---|---|---|
| `schema` | Fehler | Pflichtfelder, Enums, ID-Format, leerer Text, `z3`/`lean`, Ergebnis „bewiesen“/„wahr“ |
| `pfad` | Fehler | Dateiname ist die ID und, wo versioniert, `vN` |
| `hash` | Fehler | `content_hash` passt zum Text |
| `audit` / `status-gate` | Fehler | Trail, erlaubte Übergänge, menschlicher Actor |
| `herkunft` | Fehler | Herkunft passt zum Typ; Grundsatz nur `human-redaktion`; Werkzitat ohne Modell. Ein Extraktionsprotokoll (`pruefart: extraktion`) nennt das Modell; die übrigen Befunde tragen `keines`. |
| `grundsatz` | Fehler | `art: grundsatz` nur mit Status `raw`. Den Grundsatz setzt Markus; die Prüfung, die ihn weiterreicht, ist M4. |
| `vorschlag` | Fehler | `vorschlag: ausgangssatz` nur bei `art: these`, `status: raw`, `herkunft: meta-rekonstruktion`. |
| `nie-vollendet` | Fehler | `vorlaeufig: true` |
| `zitat-treue` | Fehler | Jedes Werkzitat ist nach gefaltetem Whitespace ein Teilstring des Chunks in `werk-chunks.json`. Bei `werk-zitat` ist der Satz dieses Zitat. |
| `anker-fingerprint` | Fehler, oder Warnung wenn die ID fehlt und der Text eindeutig woanders steht | Fingerabdruck passt zum Chunk |
| `zirkelschluss` | Fehler | Kreis im Ableitungsgraphen: Kante von jeder Prämisse zur Folgerung. Versionen sind verschiedene Knoten. |
| `zirkeldefinition` | Fehler | Kreis im Definitionsgraphen: Kante vom Definiens zu jedem `verwendete_termini`-Eintrag |
| `unbegruendete-praemisse` | Warnung | Prämisse ist weder `grundsatz` noch Folgerung eines nicht verworfenen Arguments |
| `doi` / `isbn` | Fehler | Format bzw. Prüfziffer, sobald das Feld gesetzt ist |
| `literatur-kennung` | Fehler | `geprueft`/`aufgenommen` ohne gültige DOI oder ISBN, oder ohne `geprueft_von` |
| `literatur-stelle` | Fehler | `geprueft`/`aufgenommen` ohne bestätigte `stelle` |
| `startliste` | Fehler | Literatur, deren philosoph/titel/jahr kein keyWork in `philosophyMap.ts` ist |
| `referenz` | Fehler | referenzierte ID existiert; These und Werkquelle zeigen auf denselben Chunk |
| `version` | Fehler | Kette `v1…vN` lückenlos, `vorgaenger` stimmt |
| `unveraendert` | Fehler | gegen `--base`: Text und Felder einer bestehenden Datei, außer `status` und `audit_trail`; `anker`, `anker_fingerprints`, `werk_anker` nur mit neuem `korrektur`-Event. Befunde geben auch dann keinen Inhalt frei. Gelöschte Fassungen sind ein Fehler. |
| `apparatprinzipien` | Warnung | Datensatz nennt nicht die aktuelle Fassung der Prinzipien |
| `spannungen` | Fehler | genannte Spannung steht im Register |

„Wörtlich“ heißt: Whitespace wird zu einem Leerzeichen gefaltet, sonst bleibt
jedes Zeichen. Ein Halbgeviertstrich im Chunk muss im Zitat ein
Halbgeviertstrich sein. Kleinbuchstaben werden nicht angeglichen.

Ein Kreis durch nur verworfene Argumente oder Definitionen zählt nicht.
Eine Prämisse, deren These fehlt, ist ein Referenzfehler und keine
zusätzliche Warnung.

## Unveränderlichkeit

Dieselbe Regel wie bei Resonanzen und Bestimmungen, auf alle acht Typen
ausgedehnt. Eine Quelle, deren Stelle unter derselben ID stillschweigend
wechselt, wäre eine gefälschte Bestätigung. Versionierte Typen bekommen
`vN+1`. Die anderen bekommen eine neue ID. Der Vergleich läuft über
`git diff --base`, in CI gegen `HEAD^1`.

Neue Dateien sind frei. Geänderte Dateien dürfen den Körper nicht anfassen
und das Audit nur verlängern.

## Pilot: Spannung 2

Teil V, Abschnitt 1.3, vier Abgrenzungen gegenüber Rosa, dazu die
Schlusszeile des Abschnitts. Alles `status: raw`, `vorlaeufig: true`,
`model: keines`. Die Lesart des einen Arguments bleibt unbestätigt.

| These | Satzart | Chunk |
|---|---|---|
| `THS-rosa-qualitaet-einer-beziehung@v1` | these | `567ba07a0bfc` |
| `THS-resonanz-ist-beziehungsgeschehen@v1` | abgrenzung | `567ba07a0bfc` |
| `THS-neue-resonanzachsen@v1` | abgrenzung | `4a9c00c7f2bf` |
| `THS-bedingungen-der-moeglichkeit@v1` | abgrenzung | `68bec796a2be` |
| `THS-verschiebung-zur-antwortfrage@v1` | abgrenzung | `7639b78b292d` |
| `THS-rosa-ausgangspunkt-nicht-horizont@v1` | folgerung | `9445a26ea0db` |

`ARG-vierfache-abgrenzung-rosa@v1` nimmt die ersten fünf als Prämissen und
die sechste als Folgerung. Schlussform `deduktiv`: das ist das Muster der
unbestätigten Lesart des „damit“ im Werk, kein geprüfter Schluss. Die fünf
Prämissen sind Werkzitate, keine Grundsätze. Der Validator warnt deshalb
fünfmal `unbegruendete-praemisse`. Das ist E5, kein Defekt. Die Warnung
fällt, wenn Markus eine Prämisse als Grundsatz setzt oder ein anderes
Argument sie als Folgerung ausweist.

Werkquellen zeigen auf dieselben Chunks. `QLL-rosa-resonanz-2016` ist der
Startlisten-Eintrag Hartmut Rosa, *Resonanz*, 2016, aus `philosophyMap.ts`:
ohne DOI, ohne ISBN, ohne bestätigte Stelle, Status `raw`. Kein Beleg.
`OPP-gestaltung-und-unverfuegbarkeit` hält die Frage offen, die der Gang
nicht schließt: wie Gestaltbarkeit der Bedingungen und Unverfügbarkeit
zusammenstehen, wenn Rosa Ausgangspunkt bleibt und nicht Horizont wird.

## Befehle

```bash
pnpm metawerk apparat validate                 # nur der Apparat
pnpm metawerk apparat validate --base origin/main
pnpm metawerk validate                         # Prosa und Apparat
pnpm metawerk validate --base HEAD^1           # wie CI bei einem Pull Request
pnpm metawerk apparat thesen --dry-run         # S1, Prompt und Kontext, kein Modell
pnpm metawerk apparat begriffe --dry-run       # S2, dasselbe
pnpm metawerk apparat thesen                   # S1, schreibt raw (braucht einen Schlüssel)
pnpm metawerk apparat begriffe                 # S2, schreibt raw (braucht einen Schlüssel)
```

Fehler: Exit 1. Warnungen bleiben im Log und halten den Lauf nicht auf.
`--dry-run` braucht keinen Schlüssel. Ein echter Lauf ohne
`GEMINI_API_KEY` und ohne `ANTHROPIC_API_KEY` bricht ab, bevor er etwas
schreibt.

## M2: Thesen, Begriffe, Ausgangssätze

S1 und S2 für den Pilot, Spannung 2, Teil V, 1.3. Der Abschnitt ist nicht
eine eingefrorene Liste von Chunk-IDs. `chunksFuerAbschnitt` sucht den
ersten Satz („Der Begriff der Resonanz, der das vorliegende Konzept
trägt“) und den letzten („Rosa bleibt damit ein entscheidender
Ausgangspunkt …“) in `part: teil5`. Die fünf handgesetzten Pilot-Chunks
liegen dazwischen. `--chunks id,id` setzt die Liste selbst.
`--abschnitt` kennt bisher `teil-v-1.3`. `--spannung` überschreibt die
Spannung des Abschnitts; ohne das Flag bleibt
`epistemologische-wendung-rosa`.

### Ablauf

```mermaid
flowchart TD
  A["Werkabschnitt + Begriffsnetz<br/>conceptGraph.ts und concept-nodes.json"] --> P["Prompt<br/>prompts/metawerk/apparat/"]
  P --> D{"--dry-run?"}
  D -- ja --> T["Bericht nach tmp/metawerk<br/>kein Aufruf, keine Datei"]
  D -- nein --> B{"Deckel"}
  B -- voll --> X["Abbruch, Protokoll, Exit 1"]
  B -- offen --> M["Gemini 2.5 Pro<br/>Claude, wenn Gemini keinen Schlüssel hat"]
  M --> F["JSON prüfen<br/>Zitat wörtlich? Dublette? Kreis?"]
  F -- "ganze Antwort ungültig, ein Versuch übrig" --> M
  F -- "Kandidat fällt" --> R["verworfen, mit Grund"]
  F -- "Kandidat bleibt" --> S["Datei, status raw<br/>vorlaeufig true<br/>herkunft meta-rekonstruktion"]
  R --> L["PRF-…json"]
  S --> L
```

S1 (`apparat thesen`) liest die Chunks und schlägt Thesen vor. Jede trägt
ein wörtliches Zitat, die Chunk-ID und den Fingerabdruck, den der
Validator schon für Werkstellen kennt (`fingerprintFor`). Ein Zitat, das
nach gefaltetem Whitespace kein Teilstring des genannten Chunks ist, wird
verworfen. Dieselbe Prüfung wie `zitat-treue`, vor dem Schreiben. Ein
Satz oder ein Zitat, das eine bestehende These schon hat, wird nicht
noch einmal angelegt. `art: grundsatz` aus dem Modell wird verworfen.

S2 (`apparat begriffe`) schlägt Definitionen vor. Die Beschreibungen
kommen aus `conceptGraph.ts` (Knoten und Prinzip-Gruppen) und aus
`concept-nodes.json`. `verwendete_termini` wird zu `DEF-…@v1`, aber nur
wo die Definition in diesem Lauf bleibt oder schon im Bestand steht.
Was einen Kreis schließen würde, fällt (`zirkeldefinition`), danach zeigt
kein Terminus ins Leere. Dieselben Definitionen prüft
`pnpm metawerk apparat validate`.

Ausgangssätze sind der zweite Teil von S2. Sie sind Vorschläge. Die Datei
trägt `art: these` und `vorschlag: ausgangssatz`, dazu das wörtliche
Werkzitat. `art: grundsatz` schreibt dieser Lauf nicht. Ein Grundsatz mit
einem anderen Status als `raw` ist ein Fehler (`grundsatz`), bis M4 die
Prüfung dafür hat.

Jede geschriebene Datei: `status: raw`, `vorlaeufig: true`,
`herkunft: meta-rekonstruktion`, `model` ist das Modell, das geantwortet
hat. Der Actor im Audit ist `metawerk-pipeline`. Nicht `werk-zitat`:
das verlangt `model: keines` und einen Satz, der das Zitat selbst ist.
Hier hat ein Modell gesprochen. Das Zitat bleibt wörtlich, der Satz darf
es fassen.

### Prompts

`prompts/metawerk/apparat/thesen-extraktion.md` und
`begriffe-extraktion.md`, je mit `version` im Frontmatter. Sie binden
`apparatprinzipien.md` ein. Die Zahlen „höchstens N“ im Ausgabeformat
sind `EXTRAKTION_GRENZEN` in `scripts/metawerk/apparat/extraktion.ts`:
8 Thesen, 6 Definitionen, 4 Ausgangssätze. Was darüber liegt, fällt als
`deckel-anzahl`.

### Deckel und Protokoll

Pro Lauf, nicht pro Tag. Default 2 Aufrufe und 8000 Tokens.
`--max-calls` und `--max-tokens` setzen ihn für diesen Lauf,
`APPARAT_MAX_CALLS` und `APPARAT_MAX_TOKENS` für die Umgebung. Die Flagge
geht vor. `0` Aufrufe heißt: kein Modell.

`server/lib/aiBudget.ts` ist das Tageskontingent der Leser-KI. Es kennt
den Apparat nicht und ist ohne Env unbegrenzt. Der Lauf hat deshalb
einen eigenen Deckel. Gezählt wird `estimateTokens` von dort (Länge durch
4). Die Wrapper in `scripts/metawerk/lib/llm.ts` geben keine getrennten
Provider-Zahlen zurück. Das Protokoll sagt `tokens_quelle: schaetzung`.

Liegt schon die Eingabe über dem Deckel, gibt es keinen Aufruf, ein
Protokoll und Exit 1. Ein ungültiges JSON darf einmal wiederholt werden,
wenn der Deckel das noch hergibt. Danach wird die Antwort verworfen.

Jeder echte Lauf schreibt `befunde/PRF-<dienst>-<zeit>-<hash>.json`,
`pruefart: extraktion`, `ergebnis: offen`, `reproduzierbar: false`.
Darin: Modell, Tokens Eingabe und Ausgabe, `eingabe_hash` (16 Hex über
Dienst, Prompt-Fassung, Abschnitt, Spannung, Chunk-Texte), die
angenommenen Referenzen und die verworfenen Kandidaten mit Grund
(`schema`, `zitat-treue`, `dublette`, `chunk-unbekannt`,
`grundsatz-von-maschine`, `begriff-unbekannt`, `begriff-schon-definiert`,
`zirkeldefinition`, `deckel-anzahl`, `modell`). Der Hash des Befunds
deckt die Prüffelder. Das Protokoll hängt daran und ist über die
Unveränderlichkeit mit eingefroren. Ein anderes Ergebnis ist eine neue
ID.

`--dry-run` schreibt den Bericht nach `tmp/metawerk/` (git-ignoriert):
Abschnitt, Chunks, Budget, geschätzte Eingabe, System- und User-Prompt.
Keine Datei unter `content/metawerk/`, kein Aufruf.

### Workflow

`.github/workflows/metawerk.yml`, `workflow_dispatch`, Dienst
`apparat-thesen` oder `apparat-begriffe`. Eingaben: `abschnitt`
(Default `teil-v-1.3`), `max_calls`, `max_tokens`. Der Lauf öffnet einen
Draft-PR mit den `raw`-Dateien und dem Protokoll, von `origin/main`
geschnitten, nur `content/metawerk`. Er merged nicht. Ohne
`GEMINI_API_KEY` (und ohne `GEMINI_API_KEYS`, `GEMINI_API_KEY_FALLBACK`,
`ANTHROPIC_API_KEY`) bricht er mit `::error::` ab. Neue Secrets legt er
nicht an. Modell ist Gemini 2.5 Pro (`METAWERK_MODEL`), Claude, wenn
kein Gemini-Schlüssel da ist und `ANTHROPIC_API_KEY` gesetzt ist.

Der erste echte Lauf: Actions → Metawerk → Run workflow → Dienst
`apparat-thesen`, Abschnitt `teil-v-1.3`. Danach, getrennt,
`apparat-begriffe`. Der Draft-PR ist die Prüfung. Lokal dasselbe mit
`pnpm metawerk apparat thesen`, ohne Push.

## Spätere Phasen

Nicht gebaut. Hier, damit M2 nicht stillschweigend in sie hineinwächst.

| Phase | Was sie tut | Was sie nicht tut |
|---|---|---|
| M3 | Z3 für ausgewählte Kernargumente, nur wo `lesart_bestaetigt_von` gesetzt ist. Ergebnis höchstens `gueltig-relativ`. | Kein Lean. Kein Z3 für den ganzen Bestand. |
| M4 | `pnpm metawerk apparat review`: Statuswechsel und die menschliche Bestätigung von Lesart, Stelle und Grundsatz. | Keine automatische Freigabe. |
| M5 | Veröffentlichung. Nur `aufgenommen` verlässt das Repo. | `raw` und `geprueft` bleiben privat. |
| M6 | Literaturpflege: bestätigte DOI oder ISBN und Stellen zu den keyWorks aus `philosophyMap.ts`. Die Prüfregeln dafür laufen schon. | Keine Kennung ohne Menschen, keine Stelle ohne `bestaetigt_von`. |

## Was M0–M1 nicht tut

Kein Modellaufruf, kein Embedding, kein DOI-Lookup, kein Schreibbefehl außer
den Dateien, die der Pilot ist. Keine Änderung an `formprinzipien.md`. Kein
Merge in `main` durch diese Phase. Der Pilot ist handgesetzt
(`audit_trail.actor: apparat-pilot` beim Anlegen) und wartet auf Prüfung.

## Was M2 nicht tut

Keinen Grundsatz, keine bestätigte Lesart, kein Z3, kein Merge. Tests und
CI rufen kein Modell. Der echte Extraktionslauf ist der Workflow, und der
öffnet einen Entwurf. `formprinzipien.md` und der handgesetzte Pilot
bleiben, wie sie sind.
