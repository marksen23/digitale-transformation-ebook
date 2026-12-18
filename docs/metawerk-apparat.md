# Begründungsgang: der Apparat des Metawerks

Stand: 18.12.2026 · M0 und M1 · Bereich: `content/metawerk/apparat/`,
`prompts/metawerk/apparatprinzipien.md`, `scripts/metawerk/apparat/`

Der Begründungsgang ist die Spalte neben der Metawerk-Prosa. Die Prosa
bewegt sich in den fünf Spannungen und bleibt vorläufig. Der Apparat legt
offen, **worauf** ein Satz sich stützt: welche These, welche Prämisse,
welches wörtliche Zitat, welche Quelle, welcher Einwand. Er beweist in
dieser Phase nichts. Ein Befund, der besteht, ist **gültig relativ zu
Prämissen**, nie bewiesen wahr.

M0 ist diese Spezifikation. M1 ist das Datenmodell, der Validator und der
Pilot zu Spannung 2. Beides läuft ohne Modell und ohne API.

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
| `pruefart` | `zitat-treue` · `zirkelschluss` · `zirkeldefinition` · `schema` · `literatur-kennung` · `referenz` |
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
| `herkunft` | Fehler | Herkunft passt zum Typ; Grundsatz nur `human-redaktion`; Werkzitat ohne Modell |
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
```

Fehler: Exit 1. Warnungen bleiben im Log und halten den Lauf nicht auf.

## Spätere Phasen

Nicht gebaut. Hier, damit M1 nicht stillschweigend in sie hineinwächst.

| Phase | Was sie tut | Was sie nicht tut |
|---|---|---|
| M2 | Vorschläge: aus einer Werkstelle eine These mit wörtlichem Zitat, `herkunft: werk-zitat`, `status: raw`. Die Zitattreue wird vor dem Schreiben geprüft; schlägt sie fehl, entsteht keine Datei. | Keinen Grundsatz. Keine bestätigte Lesart. |
| M3 | Z3 für ausgewählte Kernargumente, nur wo `lesart_bestaetigt_von` gesetzt ist. Ergebnis höchstens `gueltig-relativ`. | Kein Lean. Kein Z3 für den ganzen Bestand. |
| M4 | `pnpm metawerk apparat review`: Statuswechsel und die menschliche Bestätigung von Lesart, Stelle und Grundsatz. | Keine automatische Freigabe. |
| M5 | Veröffentlichung. Nur `aufgenommen` verlässt das Repo. | `raw` und `geprueft` bleiben privat. |
| M6 | Literaturpflege: bestätigte DOI oder ISBN und Stellen zu den keyWorks aus `philosophyMap.ts`. Die Prüfregeln dafür laufen schon. | Keine Kennung ohne Menschen, keine Stelle ohne `bestaetigt_von`. |

## Was M0–M1 nicht tut

Kein Modellaufruf, kein Embedding, kein DOI-Lookup, kein Schreibbefehl außer
den Dateien, die der Pilot ist. Keine Änderung an `formprinzipien.md`. Kein
Merge in `main` durch diese Phase. Der Pilot ist handgesetzt
(`audit_trail.actor: apparat-pilot` beim Anlegen) und wartet auf Prüfung.
