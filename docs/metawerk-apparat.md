# Begründungsgang: der Apparat des Metawerks

Stand: 19.12.2026 · M0, M1, M2, M3, M4, M5 und M6 · Bereich: `content/metawerk/apparat/`,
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
ein eigener Lauf mit Deckel. Was er schreibt, bleibt `raw`. M3 zeichnet den
Ableitungsgraphen und prüft ausgewählte Formeln mit Z3. Ein bestandener
Schluss heißt `gueltig-relativ-zu-praemissen`. Er heißt nie bewiesen wahr.
M4 ist die menschliche Prüfung: Status, Lesart, Stelle, Grundsatz. Die
Zweitstimme schreibt Einwände. Beides gibt nichts frei. M5 veröffentlicht
nur `aufgenommen`. M6 misst die Abdeckung aller fünf Spannungen, legt
Widerspruchskandidaten als unentschiedene Prüfbefunde vor und gleicht die
Literatur-Startliste aus `philosophyMap.ts` ab.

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
| E2 | Die Spalte heißt Begründungsgang. „Beweis“ nur für formal geprüfte Teile. Befunde heißen nie „bewiesen wahr“. | Ergebnis `gueltig-relativ` (M1), `gueltig-relativ-zu-praemissen` (bestätigte Z3-Prüfung), `nicht-gueltig`, `offen`. Status `bewiesen` ist keiner. |
| E3 | Argumentkarte für jedes Argument. Z3 nur für ausgewählte Kernargumente, und nur wo die Lesart bestätigt ist. Kein Lean. | `notation` ist `argumentkarte`, `aussagenlogik` oder `modallogik`. `z3` und `lean` sind keine Notation und keine Prüfart. `lesart_bestaetigt_von: null`, bis Markus die Lesart bestätigt. Ohne diesen Namen bleibt das Z3-Ergebnis `offen`. |
| E4 | Pilot ist Spannung 2, die vierfache Abgrenzung gegenüber Rosa in Teil V, 1.3. | Handgesetzte Thesen, ein Argument, Werkquellen. Zitate aus `werk-chunks.json`. |
| E5 | Grundsätze setzt Markus. Maschinen liefern nur Vorschläge mit wörtlichem Werkzitat. | `art: grundsatz` nur mit `herkunft: human-redaktion`. Ein Werkzitat als Prämisse warnt (`unbegruendete-praemisse`), bis es Grundsatz oder Folgerung ist. |
| E6 | M0–M1 ohne Modell und ohne API. | `model: keines`, wo nichts generiert wurde. DOI und ISBN werden lokal geprüft, nicht aufgelöst. |
| E7 | Zuerst nur das Repo. Start ist `raw` und `vorlaeufig: true`. Öffentlich wird in M5 nur `aufgenommen`. | `vorlaeufig` muss wahr bleiben. Der Export und die Seite zeigen nur `aufgenommen`. `raw` und `geprueft` bleiben im Repo. |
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
| `quelle` | `QLL-…`. Die Extraktion legt zu jeder neuen Werkstelle `QLL-werk-<chunkId>` an, `raw` und unbestätigt; eine vorhandene verwendet sie weiter. Bei Sätzen von Hand optional, ohne sie zeigt die Seite keinen Beleg. |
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
| `formalisierung` | optional. `notation: argumentkarte` ohne Formeln, oder `aussagenlogik` / `modallogik` mit `formeln`. `lesart`, `lesart_bestaetigt_von` |
| `befunde` | `PRF-…`, darf leer sein |
| `einwaende` | `EIN-…`, darf leer sein |
| Karte | Abschnitt `## Karte`, die lesbare Fassung der Struktur |

Die Schlussform **nennt das Muster** der Karte. Sie stellt nicht fest, dass
der Schluss gilt. Das tut erst ein Z3-Befund, und auch der nur relativ zu
den Prämissen und nur bei bestätigter Lesart.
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
| `pruefart` | `zitat-treue` · `zirkelschluss` · `zirkeldefinition` · `schema` · `literatur-kennung` · `referenz` · `extraktion` · `formale-gueltigkeit` · `grundsatz-konsistenz` · `kohaerenz` |
| `ergebnis` | `gueltig-relativ` · `gueltig-relativ-zu-praemissen` · `nicht-gueltig` · `offen` |
| `werkzeug`, `werkzeug_version` | was gelaufen ist. Bei Z3: `werkzeug: z3` und die genaue Build-Zeichenkette |
| `eingabe_hash` | 16 Hex, die ersten Zeichen von SHA-256 über die normalisierte Eingabe |
| `reproduzierbar` | nur `true` darf `gueltig-relativ` oder `gueltig-relativ-zu-praemissen` tragen oder `geprueft` / `aufgenommen` werden |
| `ziel` | eine Apparat-Referenz |
| `z3` | nur bei den beiden Z3-Prüfarten. Lesart, Rechnung, Hinweis, Formeln, bei einem ungültigen Schluss das Gegenmodell |
| `kohaerenz` | nur bei `pruefart: kohaerenz`. Art, Gegenstelle, die beiden Sätze, Hinweis, Übereinstimmung. `ergebnis` bleibt `offen`. |

`z3` und `lean` sind keine Prüfart. Ein Befund wird nicht korrigiert: ein
anderes Ergebnis ist eine neue ID.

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

`pnpm metawerk apparat review` wechselt den Status und bestätigt Lesart,
Stelle und Grundsatz. `pnpm metawerk review` kennt die Apparat-IDs nicht.
Der Actor muss ein Mensch sein: `system`, `metawerk-pipeline` und
`apparat-pilot` werden abgewiesen.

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
| `herkunft` (Grundsatz) | Fehler | `art: grundsatz` nur mit `herkunft: human-redaktion`. Den Status setzt dieselbe menschliche Prüfung wie bei jedem anderen Objekt. |
| `vorschlag` | Fehler | `vorschlag: ausgangssatz` nur bei `art: these`, `status: raw`, `herkunft: meta-rekonstruktion`. |
| `nie-vollendet` | Fehler | `vorlaeufig: true` |
| `zitat-treue` | Fehler | Jedes Werkzitat ist nach gefaltetem Whitespace ein Teilstring des Chunks in `werk-chunks.json`. Bei `werk-zitat` ist der Satz dieses Zitat. |
| `anker-fingerprint` | Fehler, oder Warnung wenn die ID fehlt und der Text eindeutig woanders steht | Fingerabdruck passt zum Chunk |
| `zirkelschluss` | Fehler | Kreis im Ableitungsgraphen: Kante von jeder Prämisse zur Folgerung. Fassungen mit gleichem Wortlaut sind derselbe Knoten, umformulierte sind verschiedene. |
| `zirkeldefinition` | Fehler | Kreis im Definitionsgraphen: Kante vom Definiens zu jedem `verwendete_termini`-Eintrag |
| `modalitaet` | Warnung | Nur bei `raw`: Das Zitat hält eine Aussage offen („kann“, „muss nicht“, „scheint“), der Satz nicht. Verwirft nichts, steht aber im Entwurfs-PR. Wortliste in `modalitaet.ts` |
| `unbegruendete-praemisse` | Warnung | Prämisse ist in ihrer geltenden Fassung weder `grundsatz` noch Folgerung eines nicht verworfenen Arguments |
| `befund-doppelt` | Fehler | Zwei formale Befunde (`formale-gueltigkeit`, `grundsatz-konsistenz`) mit gleicher Prüfart, gleichem Ziel, gleichem `eingabe_hash` und gleichem Werkzeug. Der spätere nach ID fällt. Auch ein verworfener zählt. |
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
pnpm metawerk apparat argumente --dry-run      # S3, Argumentkarten, kein Modell
pnpm metawerk apparat thesen                   # S1, schreibt raw (braucht einen Schlüssel)
pnpm metawerk apparat begriffe                 # S2, schreibt raw (braucht einen Schlüssel)
pnpm metawerk apparat argumente                # S3, schreibt raw (braucht einen Schlüssel)
pnpm -s metawerk apparat graph                 # JSON des Ableitungsgraphen, stdout
pnpm metawerk apparat graph --aus tmp/graph.json
pnpm metawerk apparat pruefen --dry-run        # Z3, nichts schreiben
pnpm metawerk apparat pruefen --schreiben      # legt PRF-…json an, jede Prüfung nur einmal
pnpm metawerk apparat review <REF> --status geprueft --actor <Name> --dry-run
pnpm metawerk apparat einwaende --ziel <ARG-…@vN> --dry-run
pnpm metawerk apparat export --dry-run         # M5, prüft, schreibt nicht
pnpm metawerk apparat export                   # nur aufgenommen, nach client/public
pnpm metawerk apparat abdeckung                # M6, alle fünf Spannungen, nur lesen
pnpm metawerk apparat kohaerenz --dry-run      # M6, Heuristik, nichts schreiben
pnpm metawerk apparat kohaerenz --schreiben    # raw-Befunde, ergebnis offen
pnpm metawerk apparat literatur-startliste     # M6, keyWorks gegen den Apparat
pnpm metawerk apparat literatur-check          # dasselbe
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
`--abschnitt` kennt seit M6 je Spannung einen Default: `teil-v-1.3`
(Pilot), `teil-vii-antwortfaehigkeit`, `teil-v-schattenlicht`,
`teil-vi-resonanzimperativ`, `teil-vii-relationale-ontologie`.
`--spannung` ohne `--abschnitt` wählt den Default dieser Spannung.
Ohne beide Flags bleibt `teil-v-1.3`. `--spannung` überschreibt die
Spannung des Abschnitts; ohne das Flag bleibt die Spannung des
Abschnitts.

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
Werkzitat. `art: grundsatz` schreibt dieser Lauf nicht. Den Grundsatz setzt
ein Mensch mit `pnpm metawerk apparat review <THS-…@vN> --grundsatz
--actor <Name>`: eine neue Fassung, `herkunft: human-redaktion`, ohne
`vorschlag`. Der Status dieser Fassung beginnt bei `raw`.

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

## M3: Ableitungsgraph und Z3

S3 zeichnet den Gang. S4 prüft Formeln, die schon dastehen. Beides schreibt
keine These um und bestätigt keine Lesart. `prompts/metawerk/formprinzipien.md`
und der handgesetzte Pilot bleiben, wie sie sind.

### S3 — Graph

`pnpm -s metawerk apparat graph` schreibt ein JSON-Objekt nach stdout. Die
Kurzzeile (Knoten, Kanten, Kreise, unbegründete Prämissen) geht nach stderr,
damit eine Pipe das JSON behält. `pnpm` ohne `-s` setzt seine eigene Zeile
davor. `--aus <datei>` schreibt dieselbe Datei noch einmal. Der Pfad darf
nicht unter `content/metawerk/apparat/` liegen: der Graph ist eine Sicht,
keine neue Quelle. Er enthält auch `raw`. Die öffentliche Seite liest ihn
nicht. Sie liest den Export aus M5.

| | |
|---|---|
| `art` | `ableitungsgraph` |
| `fassung` | `1` |
| Knoten | Thesen, Definitionen, Argumente, Quellen, Einwände, offene Punkte. Erwiderungen nicht. `id` ist `THS-…@vN` bzw. die blanke ID. `traegt` ist falsch, wenn der Status `verworfen` ist. |
| Kanten | `praemisse` (These → Argument), `folgerung` (Argument → These), `definitionsabhaengigkeit` (Definition → verwendeter Terminus), dazu `quelle`, `einwand`, `offen` |
| `zyklen` | dieselbe Rechnung wie der Validator: Prämisse → Folgerung, und Definition → Terminus. Verworfene Kanten fehlen. Bei einer Ableitung stehen die tragenden Argumente daneben. |
| `unbegruendetePraemissen` | E5, wie die Warnung `unbegruendete-praemisse` |
| `tiefen` | längster Weg von einer Wurzel. `0`, wenn nichts vorausgesetzt wird. `null`, wenn der Knoten in einem Kreis liegt oder von einem abhängt. `reichweite` zählt die verschiedenen Voraussetzungen, ohne den Knoten selbst. |

Die Reihenfolge der Dateien ändert das JSON nicht. Knoten stehen nach Art
in der festen Folge These, Definition, Argument, Quelle, Einwand, offener
Punkt, innerhalb der Art nach der ID. Kanten nach Art, Von, Nach.

### S3 — Argumentkarten

`pnpm metawerk apparat argumente` ist derselbe Lauf wie `thesen` und
`begriffe`: `--dry-run`, `--abschnitt`, `--chunks`, `--spannung`,
`--max-calls`, `--max-tokens`, `--backend`. Prompt
`prompts/metawerk/apparat/argumente-rekonstruktion.md`, `version` im
Frontmatter. Grenze `EXTRAKTION_GRENZEN.maxArgumente` = 4, im Prompt als
`{{MAX_ARGUMENTE}}`.

Das Modell nennt Slug, Prämissen, Folgerung, Schlussform und die lesbare
Karte. Die Pipeline setzt `status: raw`, `vorlaeufig: true`,
`herkunft: meta-rekonstruktion`, das Modell, die Anker der genannten Thesen
und

```yaml
formalisierung:
  notation: argumentkarte
  lesart: …
  lesart_bestaetigt_von: null
```

Eine Formel schreibt dieser Lauf nicht. Einen Grundsatz auch nicht. Eine
Prämisse muss eine These dieses Abschnitts sein (dieselbe Spannung oder
ein Chunk des Abschnitts). Was einen Kreis mit dem Bestand oder mit einem
früheren Kandidaten desselben Laufs schließt, fällt (`zirkelschluss`).
Dieselbe Prämissenmenge und dieselbe Folgerung fallen als `dublette`.
„Bewiesen“ und das Wort „wahr“ in Karte oder Lesart fallen
(`beweis-wort`). Das Protokoll ist ein Befund `pruefart: extraktion`,
`dienst: argumente`, dieselben Token-Felder wie in M2
(`tokens_quelle: schaetzung`).

`.github/workflows/metawerk.yml` kennt den Dienst `apparat-argumente`. Er
öffnet einen Draft-PR, merged nicht, und bricht ohne Modell-Schlüssel ab.
Neue Secrets legt er nicht an.

### S4 — Z3

Abhängigkeit: `z3-solver@5.5.0` (devDependency, exakt gepinnt). Das Paket
liefert Z3 5.5.0 als WebAssembly. Es gibt kein Systempaket `z3`, keinen
`apt`-Schritt und keinen Netzabruf zur Laufzeit. Dieselbe Fassung läuft in
`pnpm test` und in `.github/workflows/ci.yml` (Node 24, `pnpm install
--frozen-lockfile`). Der Server auf Render importiert das Paket nicht.

`werkzeug` ist `z3`. `werkzeug_version` ist `getFullVersion()` dieser
Fassung, heute `5.5.0.0 a73b5d76aeb833b3e5a7cc4be0d5d4a300994b6c z3-5.5.0`.
Sie ändert sich nur mit dem Paket.

Jeder Aufruf von `pruefen` prüft zuerst Modus Ponens (`P`, `P → Q` ⊢ `Q`).
Ist das nicht unerfüllbar, bricht der Lauf ab: der Solver ist nicht der
erwartete. Danach die Akten.

#### Formelsyntax

Kanonische Operatoren: `¬ ∧ ∨ → ↔ □ ◇`. Eingabe auch als ASCII: `!` `~`,
`&` `/\` `&&`, `|` `\/` `||`, `->` `=>`, `<->` `<=>`, `[]`, `<>`. Atome
sind `[A-Za-z][A-Za-z0-9]*`. `¬`, `□` und `◇` binden am stärksten, dann
`∧`, dann `∨`, dann `→` (rechtsassoziativ), dann `↔`. Klammern nur, wo die
Bindung sie braucht: `P → Q → R` ist `P → (Q → R)`, `(P → Q) → R` bleibt
geklammert, `(P → Q) ∧ Q` bleibt geklammert, `P ∧ Q ∨ R` nicht.

`aussagenlogik` weist `□` und `◇` ab. `modallogik` lässt sie zu.

#### Was Z3 rechnet

Gültigkeit eines Arguments mit `formeln`: die Behauptung
`Prämissen ∧ ¬Folgerung`. Unerfüllbar heißt `gueltig-relativ-zu-praemissen`.
Erfüllbar heißt `nicht-gueltig`, und der Befund trägt das Gegenmodell.
`unknown` oder die Zeitgrenze (5 Sekunden) heißt `offen`. Es gibt keinen
Wert „bewiesen“ und keinen Wert „wahr“.

Aussagenlogik ist eine Belegung der Atome. Das Gegenmodell ist
`{ "art": "aussagenlogik", "belegung": { "P": false, "Q": true } }`,
Schlüssel alphabetisch. Die Bejahung des Nachsatzes `(P → Q) ∧ Q ⊢ P`
liefert `P` falsch und `Q` wahr.

Modallogik ist System **K**, als Kripke-Modell kodiert. Eine Sorte `World`,
eine Zugänglichkeit `R`, je Atom ein Prädikat `Atom(welt)`, eine freie
Auswertungswelt `w0`.

| Formel an `w` | Z3 |
|---|---|
| Atom `P` | `P(w)` |
| `¬ φ`, `∧`, `∨`, `→`, `↔` | die aussagenlogischen Verknüpfungen |
| `□ φ` | `∀u. R(w, u) → φ(u)` |
| `◇ φ` | `∃u. R(w, u) ∧ φ(u)` |

K setzt weder Reflexivität noch Symmetrie. `□P ⊢ P` ist deshalb nicht
gültig: eine Welt, an der `P` falsch ist und von der kein Zugang ausgeht,
erfüllt `□P` und nicht `P`. Das Gegenmodell heißt

```json
{
  "art": "modallogik",
  "welten": ["w0"],
  "auswertungswelt": "w0",
  "zugang": [],
  "belegung": { "P": { "w0": false } }
}
```

`w0` ist die Auswertungswelt. Weitere Welten heißen `w1`, `w2`, … in der
Reihenfolge, in der Z3 den Rest des Universums nennt. Der Zugang ist
lexikographisch sortiert. Bevor ein `nicht-gueltig` steht, wertet der Lauf
das Modell noch einmal in TypeScript aus: die Prämissen müssen gelten, die
Folgerung nicht. Sonst bleibt das Ergebnis `offen`.

#### Lesart (E3)

`z3.lesart` ist `bestaetigt` nur, wenn `lesart_bestaetigt_von` ein nicht
leerer Name ist. Dann ist `ergebnis` die Rechnung. Ist das Feld `null`,
bleibt `ergebnis: offen`. `z3.rechnung` trägt trotzdem, was Z3 gerechnet
hat, und `z3.hinweis` sagt, dass die Lesart unbestätigt ist und der Befund
nicht zählt. Eine bestätigte Ungültigkeit und ein bestätigter Widerspruch
beenden `pruefen` mit Exit 1. Eine unbestätigte Rechnung nicht.

#### Grundsatzmenge

Z3 prüft die Grundsätze mit gesetztem `formel`-Objekt
(`notation`, `ausdruck`, `lesart`, `lesart_bestaetigt_von`). Andere Thesen
zählen nicht. Eine leere Menge ist nichts zu prüfen, kein Befund. Die
Menge ist erfüllbar oder nicht. Unerfüllbar und bestätigt: `pruefart:
grundsatz-konsistenz`, `ergebnis: nicht-gueltig`, kein Gegenmodell — der
Widerspruch ist der Befund, nicht eine Belegung. Erfüllbar und bestätigt:
`gueltig-relativ-zu-praemissen`, der Hinweis sagt, dass die Menge
gemeinsam erfüllbar ist und damit nicht festgestellt ist. Steht bei einem
beteiligten Grundsatz `lesart_bestaetigt_von: null`, gilt dieselbe
Lesart-Regel: `ergebnis` bleibt `offen`. Enthält die Menge eine
modallogische Formel, laufen alle Formeln über das Kripke-Modell;
aussagenlogische Atome werden an `w0` gelesen.

`formel` an einer These, die kein Grundsatz ist, ist ein Schemafehler.

#### Hash und Befund

`eingabe_hash` sind die ersten 16 Hexzeichen von SHA-256 (UTF-8) über den
kanonischen Text. Dieselbe Breite wie die übrigen Apparat-Hashes, damit der
Validator eine Regel behält. Für einen Schluss:

```text
formale-gueltigkeit
aussagenlogik
lesart-bestaetigt:ja
praemissen:
P
P → Q
folgerung:
Q
```

Die Lesart-Zeile gehört dazu: dieselbe Formel mit und ohne Bestätigung ist
ein anderer Befund. Für die Grundsatzmenge stehen die Zeilen sortiert nach
der Referenz: `THS-…@vN aussagenlogik bestaetigt P`. Dieselbe Eingabe, zweimal
gerechnet, ergibt denselben Hash und, beim selben Zeitstempel, dieselbe ID
`PRF-gueltigkeit-…` bzw. `PRF-konsistenz-…`.

`reproduzierbar` ist wahr, wenn Z3 `sat` oder `unsat` gesagt hat. Bei
`unknown` ist es falsch, und `gueltig-relativ-zu-praemissen` darf dann
nicht stehen. `content_hash` deckt die Prüffelder, nicht den Anhang `z3` —
wie das Extraktionsprotokoll. Der Anhang ist über die Unveränderlichkeit
trotzdem eingefroren.

`pnpm metawerk apparat pruefen` schreibt nichts. `--dry-run` auch nicht;
beides zusammen ist ein Fehler. `--schreiben` legt die `PRF-…json` unter
`befunde/` an, aber nur für Prüfungen, die der Bestand noch nicht trägt:
Die ID eines Befunds trägt den Zeitstempel des Laufs, ein zweiter Lauf legte
sonst jeden Befund ein zweites Mal an, und der Apparat kann nichts löschen.
Was schon da ist, nennt der Lauf mit ID und Status („Befund steht schon im
Bestand“). Dieselbe Regel (`befundSchluessel` in `schema.ts`) hält die
Validierung als `befund-doppelt`. CI ruft `--dry-run`. Der Pilot hat keine Formel, der Lauf
meldet das und endet mit Exit 0, nachdem der Selbsttest Z3 wirklich
aufgerufen hat.

## Phase M4

Menschliche Prüfung und Zweitstimme. Kein Merge, keine automatische
Freigabe.

### Review

```bash
pnpm metawerk apparat review <REF> --status geprueft|aufgenommen|verworfen|raw --actor <Name> [--notiz "…"] [--dry-run]
pnpm metawerk apparat review <ARG-…@vN> --lesart --actor <Name> [--dry-run]
pnpm metawerk apparat review <THS-…@vN> --lesart --actor <Name> [--dry-run]
pnpm metawerk apparat review <QLL-…> --stelle --actor <Name> --angabe "…" [--dry-run]
pnpm metawerk apparat review <THS-…@vN> --grundsatz --actor <Name> [--dry-run]
```

`--actor` ist Pflicht. Leer und jede Kennung aus `MASCHINEN_ACTOR`
(`system`, `metawerk-pipeline`, `apparat-pilot`) werden abgewiesen, auch
im Dry-Run. Genau eine Aktion. `--dry-run` zeigt den Plan und schreibt
keine Datei.

Der Status wechselt an der bestehenden Datei. Der Validator lässt an
einer bestehenden Fassung nur `status` und ein angehängtes `audit_trail`
zu. `raw` geht nicht nach `aufgenommen`. `aufgenommen` setzt niemand
außer diesem Befehl, und nur aus `geprueft`, und nur mit einem Menschen.

Lesart und Grundsatz ändern Felder, die der Validator an der alten
Fassung festhält. Deshalb entsteht `@vN+1` mit `vorgaenger`, neuem
`created`-Event und `status: raw`. Die alte Fassung bleibt Byte für Byte.
Bei einem Argument setzt die neue Fassung `lesart_bestaetigt_von`. Bei
einer These mit `formel` (ein Grundsatz, sonst ist die Formel ein
Schemafehler) setzt sie dasselbe Feld an der Formel. `--grundsatz` nimmt
die jüngste Fassung, setzt `art: grundsatz` und `herkunft:
human-redaktion` und streicht `vorschlag`. `model` bleibt stehen: der
Wortlaut stammt vom Modell, gesetzt hat ihn ein Mensch. Eine Maschine
bleibt bei `vorschlag: ausgangssatz`.

Argumente zeigen weiter auf `@vN`, denn auch sie sind unveränderlich.
Prüfung, Graph, Export, Abdeckung, Z3 und die Läufe lesen deshalb den
geltenden Stand (`scripts/metawerk/apparat/fassungen.ts`): Eine Fassung wird
von der jüngsten abgelöst, die denselben Wortlaut hat und nicht verworfen
ist. Im Export löst nur eine Fassung ab, die selbst `aufgenommen` ist. Ein
umformulierter Satz löst nichts ab. Er ist ein anderer Satz, und ein
Argument bekommt ihn nur über eine eigene neue Fassung. Bei Argumenten zählt
der Schluss: Prämissen, Schlussform und Folgerung. Eine berichtigte Karte
löst die alte also ab.

Eine Literaturstelle unter derselben ID umzuschreiben wäre eine
gefälschte Bestätigung. `--stelle` legt `QLL-<id>-bestaetigt` an, mit
`stelle.bestaetigt_von`. Die alte Quelle bleibt die unbestätigte
Startliste.

Schreibt der Wechsel einen Bestand, den `apparat validate` nicht
durchlässt, wird er zurückgenommen. Die Dateien liegen danach wieder so
wie vorher.

### Zweitstimme (S5)

```bash
pnpm metawerk apparat einwaende --ziel <ARG-…@vN|THS-…@vN> [--backend auto|claude|gemini] [--dry-run] [--max-calls n] [--max-tokens n]
```

Prompt: `prompts/metawerk/apparat/einwaende-kritik.md`. Die Rolle sucht
das stärkste Gegenargument, versteckte Prämissen, Begriffsverschiebungen
und Strohmänner, und formuliert den Einwand als Steelman. Der Lauf
schreibt `einwaende/EIN-<slug>.md` mit `status: raw`, `vorlaeufig: true`,
`herkunft: modell-einwand`. Einwände sind im Schema nicht versioniert:
die ID ist die Fassung, keine `@vN`-Datei. Das Ziel setzt die Pipeline,
nicht das Modell. Das Argument, auf das der Einwand zeigt, wird nicht
umgeschrieben.

Derselbe Deckel wie die Extraktion (`budget.ts`: `APPARAT_MAX_CALLS`,
`APPARAT_MAX_TOKENS`, sonst 2 Aufrufe und 8000 Tokens). Dasselbe
Laufprotokoll: ein Befund `PRF-…` mit `pruefart: extraktion` und
`protokoll.dienst: einwaende`. `auto` nimmt Claude, wenn der Schlüssel
da ist, sonst Gemini. Tests übergeben einen Mock. `--dry-run` ruft kein
Modell und schreibt nichts in den Apparat.

Der Workflow `.github/workflows/metawerk.yml` hat den Dienst
`apparat-einwaende`. Er öffnet einen Draft-PR. Er merged nicht und setzt
keinen Status außer `raw`.

## M5: Veröffentlichung

E1, E2 und E7. Die Prosa bleibt, wo sie ist. Öffentlich wird nur, was ein
Mensch auf `aufgenommen` gesetzt hat. Der handgesetzte Pilot bleibt `raw`.
Kein Skript und kein Workflow setzt diesen Status.

`pnpm metawerk apparat export` schreibt
`client/public/metawerk-apparat.json`. Dieselbe Datei, zweimal gerechnet,
ist dasselbe JSON: feste Schlüsselfolge, Listen nach der ID, kein
Zeitstempel. `--dry-run` prüft den Bestand und die schon geschriebene Datei,
gibt die Zusammenfassung aus und schreibt nicht. Weicht die Datei ab, fehlt
sie, oder enthält der Export etwas, das nicht aufgenommen ist, endet der
Lauf mit Exit 1.

Gegen den heutigen Bestand ist das Artefakt gültig und leer: 0 Einträge,
Exit 0. Kein Satz des Piloten, keine ID, kein `apparat-pilot`.

### Was hindurch darf

| | |
|---|---|
| Status | nur `aufgenommen`. `raw`, `geprueft` und `verworfen` fehlen. |
| Vorschlag | `vorschlag: ausgangssatz` fehlt, auch bei `aufgenommen`. Ein Grundsatz ist das nicht. |
| Quelle (E8) | nur mit bestätigter Stelle (`stelle.bestaetigt_von`). Literatur zusätzlich mit DOI oder ISBN und `geprueft_von`. Eine Startliste ohne Stelle bleibt draußen, auch wenn jemand den Status schon gesetzt hat. |
| Befund | kein `pruefart: extraktion`, kein Protokoll, kein `audit_trail`. Z3 (`formale-gueltigkeit`, `grundsatz-konsistenz`) nur bei `z3.lesart: bestaetigt` und `reproduzierbar: true`. |
| Rahmen | jede formale Prüfung trägt `rahmen: gültig relativ zu Prämissen`. Trägt die Rechnung, steht dasselbe in `kennzeichnung`. Sonst `nicht gültig`. Nie „bewiesen“, nie „wahr“. |

Eine Referenz, deren Ziel nicht in dieser Menge liegt, wird gestrichen.
Das Argument bleibt, wenn es selbst aufgenommen ist. Seine Prämissen,
seine Folgerung, seine Einwände und seine Befunde nennen dann nur noch,
was ebenfalls aufgenommen ist. Dasselbe gilt für Definitions-Termini,
Thesen-Quellen, Ziele von Einwänden und Erwiderungen, offene Punkte.
Die gestrichene ID steht in der Zusammenfassung als Zahl, nicht im JSON.

`pnpm metawerk apparat validate` liest die committete Datei und vergleicht
sie mit dieser Rechnung. Dasselbe tut `pnpm metawerk validate`, weil der
Apparat dort mitläuft. CI ruft zusätzlich `export --dry-run`. Ein
nachträglich hineingeschriebenes `raw` oder ein Extraktionsprotokoll ist
ein Fehler (`leak` oder `veroeffentlichung`), kein Warnhinweis.

### Seite

`/begruendungsgang` lädt nur diese Datei. Solange nichts aufgenommen ist,
steht dort ein Leerzustand: keine Fehlermeldung, kein Satz aus dem
privaten Bestand. Sind Einträge da, zeigt die Seite die Argumentkarte
(Prämissen, Schlussform, Folgerung, Grundsätze), das Badge „gültig relativ
zu Prämissen“, die Einwände, die bestätigten Stellen und die offenen
Punkte. Die Metawerk-Prosa zitiert die Seite nicht, und die Seite schreibt
die Prosa nicht fort.

## Was M5 nicht tut

Keine Freigabe. `aufgenommen` setzt kein Skript und kein Workflow. Den
Review-Befehl gibt M4, nicht der Export. Keine Lesart, die der Export bestätigt,
keine Stelle, die er erfindet, kein Grundsatz, den er setzt. Der Pilot
bleibt `raw`. Tests und CI rufen kein Sprachmodell. `export --dry-run`
schreibt keine Datei. `formprinzipien.md` bleibt unberührt. Die Prosa
unter `impulse/`, `resonanzen/`, `bestimmungen/` und `ausgaben/` auch.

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

## Was M3 nicht tut

Kein Lean. Keine Formel aus dem Modell. Keine bestätigte Lesart, kein
Grundsatz, kein Merge. Z3 läuft nicht über den ganzen Bestand, nur über
Argumente mit `aussagenlogik` oder `modallogik` und über Grundsätze mit
`formel`. Tests und CI rufen kein Sprachmodell. `pruefen --dry-run`
schreibt keine Datei. `formprinzipien.md` und der handgesetzte Pilot
bleiben, wie sie sind.

## Was M4 nicht tut

Keine automatische Freigabe. Weder Review noch Zweitstimme noch der
Workflow setzen `aufgenommen` von sich aus. Kein Sprachmodell in Tests
oder in `ci.yml`. Keine Änderung an `formprinzipien.md`. Der handgesetzte
Pilot (`ARG-vierfache-abgrenzung-rosa@v1` und seine Thesen) wird nicht
angefasst. Die Zweitstimme bestätigt keine Lesart, keine Stelle und
keinen Grundsatz. Z3 bleibt die Prüfung aus M3; M4 ruft es nicht auf
und ändert seine Regeln nicht. Kein Merge.

## Phase M6

Kohärenz, Abdeckung aller fünf Spannungen, Literaturpflege-Startliste.
Kein Auto-Publish. Der Pilot bleibt `raw`.

### S6 — Abdeckung

```bash
pnpm metawerk apparat abdeckung [--spannung id] [--json]
```

Deterministisch, ohne Modell. Je Spannung aus `spannungen.json`: vorhandene
Bestimmungen (jüngste Fassung, ohne verworfene), Thesen, Definitionen
(über die Begriffe der Spannung), Argumente, Einwände, offene Punkte,
Literaturverweise und die Lücken. Spannung 2 trägt den Pilot. Die anderen
vier dürfen Lücken zeigen: das ist der Bericht, kein Fehler.

Graph, Review, Export und Validierung lesen den ganzen Apparat, nicht nur
Spannung 2. Die Extraktion nimmt `--spannung` und den zugehörigen
Abschnitt.

### S6 — Kohärenz

```bash
pnpm metawerk apparat kohaerenz [--dry-run] [--schreiben] [--spannung id] [--json]
```

Prüft Thesen gegen `werk-chunks.json` und den kuratierten Korpus
(`approved` / `published`). `raw` ist keine Rückkopplung.

Ohne Schlüssel und mit `--dry-run`: eine reproduzierbare Heuristik
(eine Seite verneint ein Inhaltswort, das die andere bejaht). Mit Schlüsseln und
ohne `--dry-run`: zwei Anbieter in der Richter-Rolle, Gemini und Claude,
soweit vorhanden. Die Übereinstimmung steht im Protokoll. Ein Kandidat
wird dadurch nicht entschieden.

`--schreiben` legt `PRF-kohaerenz-…json` an: `status: raw`,
`vorlaeufig: true`, `pruefart: kohaerenz`, `ergebnis: offen`,
`model: keines`. Der Validator weist ein anderes Ergebnis zurück.
`--dry-run` schreibt nichts. CI ruft `--dry-run`.

### Literatur-Startliste (E8)

```bash
pnpm metawerk apparat literatur-startliste [--json]
pnpm metawerk apparat literatur-check [--json]
```

Gleicht jedes keyWork aus `client/src/data/philosophyMap.ts` gegen
`content/metawerk/apparat/quellen/` ab: fehlend, ungeprüft, geprüft.
`QLL-rosa-resonanz-2016` bleibt ungeprüft: keine DOI, keine ISBN, keine
Stelle. Der Lauf erfindet keine Kennung und keine Stelle. `geprueft_von`
und `stelle.bestaetigt_von` setzt nur ein Mensch. Ungeprüfte Literatur
besteht `validate` nicht, sobald jemand `geprueft` setzt.

## Was M6 nicht tut

Keine Freigabe. Kein DOI-Lookup, keine erfundene ISBN, keine erfundene
Stelle. Kein Widerspruch, den die Maschine entscheidet. `raw` fließt
nicht zurück. Keine Änderung an `formprinzipien.md`. Der Pilot
(`ARG-vierfache-abgrenzung-rosa@v1` und seine Thesen) bleibt unberührt.
Tests und CI rufen kein Sprachmodell. Kein Merge.
