# Lessons

Regeln, die aus einer konkreten Korrektur entstanden sind. Jede Zeile hier
kostete einmal einen Fehler; sie steht da, damit er sich nicht wiederholt.

Kein Eintrag ohne Anlass. Eine Regel, die niemand gebrochen hat, gehört in die
Konventionen (CLAUDE.md), nicht hierher.

---

## 2026-12-12 — Eine SHA nie aus einer gekürzten zusammensetzen

**Was passierte.** Nach dem Merge von #179 lieferte die API-Antwort die SHA
gekürzt (`711939e7`). Für die Workflow-Abfrage brauchte ich die vollständige
und habe sie aus diesem Präfix plus dem Rest einer **anderen** SHA
(`7de3820b…`) gebildet. Die erfundene SHA existiert nicht, die Abfrage
`?head_sha=…` kam leer zurück, und mein Watcher las „keine laufenden
Workflows" als „alle fertig". Ich meldete dem Nutzer Vollzug, während der
Rebuild noch lief.

**Regel.** Eine vollständige SHA kommt aus `git rev-parse <ref>` oder aus einem
Feld, das sie vollständig enthält — niemals aus Textbausteinen. Gekürzte SHAs
sind zum Lesen da, nicht zum Weiterverarbeiten.

**Zweite Regel, die derselbe Fehler offenlegte: Stille ist kein Erfolg.** Ein
Watcher, dessen Abfrage ins Leere zeigt, sieht genauso aus wie einer, bei dem
alles fertig ist. Eine Beobachtung muss den Fall „ich finde nichts" von „nichts
mehr offen" unterscheiden und beim ersten hörbar abbrechen. Der neue Watcher
tut das (`WARNUNG: keine Läufe zu $SHA gefunden`).

Das ist dasselbe Muster, das dieses Repo an fünf anderen Stellen gesammelt hat
(CLAUDE.md #14, #16, #18, #19): ein Mechanismus, der im Fehlerfall schweigt,
statt zu schreien. Nur dass ich es diesmal selbst gebaut habe.

## 2026-12-12 — Eine Aufzählung von Namen altert, ein Muster nicht

**Was passierte.** Der `paths`-Trigger von `validate-corpus.yml` listete
einzelne Dateien auf. Der Workflow wuchs, die Liste nicht: 5 von 12
ausgeführten Skripten und 8 von 9 importierten Modulen fehlten. Vier Commits
änderten Build-Logik und lösten null Läufe aus; für einen davon stand in
CLAUDE.md #17 eine Anleitung, den Workflow von Hand nachzustarten — die
Handarbeit ersetzte einen fehlenden Pfad.

**Regel.** Wo eine Liste beschreibt, was ein Mechanismus tut, nimm ein Muster
(`scripts/build-*.ts`, `scripts/lib/**`) und stelle einen Test daneben, der die
**Deckung** prüft, nicht die Liste. Der Test muss am alten Zustand fehlschlagen
— sonst ist er Dekoration. Hier nachgestellt: 2 Tests rot mit genau den 5 + 8
Namen.

**Und:** eine Anleitung zur Handarbeit ist ein Symptom. Wenn die Doku sagt
„danach von Hand nachstarten", ist die Frage nicht, ob der Satz stimmt, sondern
warum die Handarbeit nötig ist.
---

## 2026-12-12 — Einen Wächter prüft man, indem man ihn brechen lässt

**12.12.2026, Phase B.** Der neue Test `corpusArtifacts.test.ts` hat zwei
Zusicherungen. Die erste habe ich gegengeprüft (Eintrag aus der add-Liste
entfernt → rot, gut). Die zweite — „nichts in `READ_ONLY` wird tatsächlich
geschrieben" — habe ich ebenfalls gegengeprüft, und sie blieb **grün**. Sie
konnte gar nicht fehlschlagen: in

```
path\.join\([^)]*["']([^"']+)["']
```

ist `[^)]*` gierig, verschluckt den Pfad mitsamt öffnendem
Anführungszeichen, und das erste `["']` landet auf dem **schließenden**. Die
Fundstelle war der Dateitext danach. Die Menge der „geschriebenen" Artefakte
bestand aus Interface-Fragmenten, und der Vergleich lief gegen nichts.

Ein grüner Test sagt zwei Dinge, die man nicht verwechseln darf: *die Regel
hält* — oder *die Prüfung greift nicht*. Von außen sehen beide gleich aus.

**Regel:** Zu jeder neuen Zusicherung gehört ein Lauf, in dem sie rot ist.
Nicht als Nachweis der Korrektheit, sondern als Nachweis, dass sie überhaupt
etwas prüft. Konkret: die Bedingung absichtlich verletzen, roten Lauf samt
Meldung ansehen, zurücknehmen. Erst dann zählt grün.

Zweitens, kleiner: in einer Regex über Quelltext ist `[^x]*` vor einem
Trennzeichen fast immer falsch — faul (`*?`) quantifizieren und das Ende
mit-verankern.

Das ist die Schwester der ersten Lehre in dieser Datei. Dort hieß es „Stille
ist kein Erfolg" (keine Workflow-Läufe ≠ fertig); hier heißt es: ein grüner
Wächter ist kein Beweis, solange er nie rot war.

---

## 2026-12-23 — Ein Checkout ist keine Auskunft über den Korpus

Beim Nachsehen, was Phase B nach elf Tagen urteilt, stand in
`client/public/concept-gravitation.json` ein Verlauf, der am 18.12. endete.
Fünf Tage alt, obwohl `validate-corpus` am 22. und 23.12. grün gelaufen war.
Der naheliegende Schluss — der Verlauf ist stehengeblieben, Phase A tot —
war falsch. Seit #195 leben die Daten auf `korpus-live`; dort standen 11
Punkte und 401 kuratierte Einträge, und die Live-Seite lieferte genau die
aus. `main` hielt nur den Stand des zuletzt gemergten Sync-PRs, und #198
stand offen.

**Regel:** Korpus-Fragen gegen `korpus-live` prüfen, nie gegen den lokalen
Checkout. Der Checkout zeigt, was zuletzt nach `main` gemergt wurde — eine
Momentaufnahme der Synchronisation, keine des Korpus.

### Und zweimal daneben, bevor das stimmte

Auf dem Weg dahin habe ich zwei Befunde fast gemeldet, die keine waren.

`jq '.points | length'` gab **0** zurück — die Datei heißt den Schlüssel
`snapshots`. Einen Satz lang sah es aus, als sei genau die eine Datei
verloren, die kein Rebuild zurückholt. Dasselbe danach mit `.edges`
(heißt `emerging`) und `.measures` (die Maße liegen flach am Eintrag).

jq liefert für einen unbekannten Pfad `null`, und `null | length` ist `0`.
Ein falscher Pfad und ein leerer Datensatz sind im Ergebnis
ununterscheidbar — wie grüner Wächter und nie geprüfter Wächter weiter oben.

**Regel:** Bevor eine Messung zum Befund wird, einmal `keys_unsorted` auf den
Datensatz. Eine `0` aus einer Abfrage, deren Form ich nicht geprüft habe, ist
kein Messwert, sondern eine unbeantwortete Frage.

Dazu, kleiner: `grep "errorHandler"` fand `apiErrorHandler` nicht, weil die
Groß­schreibung in der Mitte steht. Ich hatte daraus schon geschlossen, es
gebe keinen globalen Error-Handler, und wollte einen bauen — es gab ihn seit
demselben Tag. Bei Bezeichnern case-insensitiv suchen (`grep -i`) oder am
Wortstamm (`Error.?Handler`).

## 2026-12-23 — Ein Glob, der eine Unterscheidung trifft, trifft auch eine Lücke

Beim Bau des Spiegel-Syncs `main → korpus-live` musste ich wissen, welche
Pfade auf `korpus-live` entstehen. Die bestehende Datenliste wirkte
vollständig. Sie war es nicht: `concepts-embeddings.json` und
`philosophers-embeddings.json` schreibt der Rebuild dort, aber der Glob
`client/public/concept-*` trifft sie nicht — `concepts-` hat ein `s` vor dem
Bindestrich. Die Unterscheidung war **Absicht** und stand sogar als
Kommentar daneben („nicht concepts-*"). Genau deshalb fiel sie niemandem
auf: sie sah nach einer getroffenen Entscheidung aus, nicht nach einer Lücke.

Der Fehler wäre still gewesen. Ein Code-Sync hätte die frischen Vektoren mit
`main`s Stand überschrieben — aber **erst beim nächsten erhobenen Begriff**,
weil Embedding-Reuse die Dateien sonst nicht neu schreibt. Am Tag der
Messung waren beide Fassungen identisch; ein Vergleich hätte „passt" gesagt.

Zwei Lehren:

1. **Eine bewusste Ausnahme in einem Muster ist kein Beweis, dass ihr Fall
   bedacht wurde.** Der Kommentar erklärte, warum `concepts-*` nicht
   mitgeführt wird — nicht, wo die Datei stattdessen steht. Sie stand
   nirgends.
2. **Gegen eine Lücke hilft kein Vergleich, sondern eine Regel.** Dass die
   Dateien an dem Tag gleich waren, sagte nichts. Der Wächter prüft jetzt
   nicht zwei Listen gegeneinander, sondern: jeder Pfad, den ein
   `korpus-live`-Workflow nennt, muss als Datenpfad gelten oder mit Grund als
   nur-gelesen markiert sein. Das ist dieselbe Form wie
   `corpusArtifacts.test.ts` — Voreinstellung „gehört dazu", Ausnahme braucht
   Begründung.

Und eine Methodennotiz: vor dem Schreiben des Workflows habe ich gemessen,
was die vier `korpus-live`-Workflows committen. Das war kein Umweg, das war
der Fund. Hätte ich die Liste aus der bestehenden übernommen, wäre der
Spiegel-Sync mit eingebautem Datenverlust in Betrieb gegangen.

## 2026-12-24 — Eine Probe, die den geprüften Teil auslässt, ist keine

Der Spiegel-Sync hat zwei Sicherungen: er stagt nur das Komplement der
Datenpfade, und er bricht ab, falls doch ein Datenpfad im Commit steht. Der
`dry_run`-Modus sollte beides vorführen, bevor zum ersten Mal auf
`korpus-live` geschrieben wird.

Tat er nicht. Der Ausstieg stand **vor** der Abbruch-Prüfung, der
Trockenlauf bewies also nur die Zusammensetzung (71 Pfade) und ließ genau
den Schutzwall aus, dessentwegen man einen Trockenlauf macht. Aufgefallen
ist es mir beim Lesen des Laufprotokolls, nicht beim Schreiben des
Workflows — und auch nicht meinem eigenen Test, der nur verlangte, dass die
Prüfung vor dem *Push* steht. Vor dem Push stand sie. Nur war sie im
Trockenlauf nie erreicht.

Die Lehre ist nicht „Reihenfolge beachten". Sie ist: **wer einen
Probemodus baut, muss sagen, was er beweisen soll, und das dann prüfen.**
Ich hatte für den Schutzwall einen Test und für den Trockenlauf einen Modus,
aber keine Zusage, dass der Modus den Wall durchläuft. Der Test prüft das
jetzt — dass die Prüfung vor dem Ausstieg steht, nicht nur vor dem Push.

Dasselbe Muster wie die Fallstricke #14/#16/#18/#19/#20: eine Regel
existiert, wird geprüft, aber die Stelle, die sie erfüllen soll, erfährt es
nicht. Hier war die Stelle der eigene Probemodus.

## 2026-12-25 — „Tampering oder nachträgliche Edit?" war beides nicht

Zwölf Einträge meldeten `content-hash-mismatch`. Die Meldung des Validators
nennt als Verdacht Manipulation oder nachträgliche Bearbeitung — und beides
traf nicht zu. Die Hashes waren unter einem Parser-Fehler berechnet worden,
den #196 behoben hat: ein `/m` im Frage-Regex ließ `$` schon am Ende der
ersten Zeile greifen, mehrzeilige Fragen wurden abgeschnitten.

Was mich zum Fund führte, war nicht Nachdenken, sondern eine Probe: alle
zwölf gegen den **alten** Parser rechnen. 12 von 12 gingen auf, 0 unter dem
neuen. Vorher hatte ich drei Zeilenumbruch-Varianten durchprobiert — alle
widerlegt. Die Vermutung „abschließender Zeilenumbruch" war plausibel,
begründet und falsch.

Drei Lehren:

1. **Die Formulierung eines Prüfers ist eine Hypothese, kein Befund.**
   „Tampering?" stand zwölfmal da und war zwölfmal falsch. Hätte ich den
   Hashes geglaubt statt sie nachzurechnen, hätte ich entweder Alarm
   geschlagen oder — schlimmer — sie „repariert" und damit die einzige Spur
   gelöscht, die der Mechanismus erzeugt.
2. **Ein Code-Problem repariert man nicht in den Daten.** Die zwölf Hashes
   auf den aktuellen Inhalt nachzuziehen hätte die Warnungen sofort
   stillgelegt. Es hätte auch die neue Extraktion als Wahrheit
   festgeschrieben und die Prüfung für diese Einträge dauerhaft entwertet.
3. **Sagen, wo die Messung endet.** Bei 8 der 12 ist die Ursache belegt (das
   Strip-Skript schrieb den Hash unter dem alten Parser, der audit_trail
   zeigt es). Bei den 4 `dialog`-Einträgen weiß ich, dass der heutige
   Code-Pfad sie nicht erzeugt haben kann, aber nicht, welcher es war. Das
   steht so in Fallstrick #22 — als offene Stelle, nicht als Erklärung.

Methodennotiz: der lokale Klon ist flach (50 Commits), `git log -S` meldete
deshalb den ältesten vorhandenen Commit als „Einführung" einer Zeile, die
Monate älter ist. Für Herkunftsfragen die API nehmen, nicht den Checkout —
dieselbe Lehre wie am 23.12. („ein Checkout ist keine Auskunft").

## Ein Kommentar ist eine Behauptung, die nichts prüft (25.12.2026)

`.dockerignore` schloss `scripts` aus und begründete es: „Nicht Teil von
build:frontend / build:server." Als der Server anfing, von dort zu
importieren, blieb der Satz stehen und wurde falsch. 15 Image-Builds
scheiterten, fünf Tage lang, unbemerkt — weil `pnpm check` und `pnpm test`
das ganze Repo sehen und der Build-Kontext nicht.

**Regel für mich:** Wenn ich eine Datei ausschließe, filtere oder
auswähle und *begründe*, warum etwas nicht gebraucht wird, gehört neben
die Begründung ein Test, der sie hält. Sonst altert sie lautlos, und zwar
genau dann, wenn jemand etwas Vernünftiges tut (hier: Logik nicht
duplizieren).

**Zweitens:** Ein Fix, der eine Ausnahme einträgt (`!scripts/lib/x.ts`),
macht den Lauf grün und die Begründung dauerhaft falsch. Der Fix, der den
Code dorthin legt, wo die Begründung stimmt (`shared/`), macht beides
richtig. Bei der Wahl zwischen „Regel aufweichen" und „Sache an den
richtigen Ort legen" ist Letzteres fast immer die tragfähigere.

**Drittens, zum Messen:** Ich habe den Docker-Kontext nachgebaut (tar mit
den Ausschlüssen, node_modules verlinkt) und dieselbe Dockerfile-Zeile
laufen lassen — alter Import rot, neuer grün. Ohne Docker im Container war
das der einzige Weg, den Fix wirklich zu belegen statt ihn zu behaupten.

**Nebenbefund derselben Art:** `scripts/lib/frontmatter.test.ts` stand in
keiner vitest-Include-Liste. Zehn Tests, die die CRLF-Robustheit
„festsperren" sollten, liefen seit ihrer Entstehung nie. Ein Test, der
nicht läuft, ist ein Kommentar.

## Was zur Laufzeit eine andere Sprache ist, gehört von ihr geprüft (25.12.2026)

Ein `run:`-Block in einem Workflow ist kein YAML-Text. Er ist ein
Shell-Skript, das in YAML wohnt. Dreizehn Tage lang konnte der
Metawerk-Lauf keinen Entwurf abliefern, weil in einer Warn-Meldung ein
deutsches `„` mit einem geraden `"` geschlossen wurde: die Zeichenkette
endete mitten im Satz, die folgende `)` kippte den Parser, und der Schritt
starb vor seinem ersten Befehl.

**Regel für mich:** Wenn ich Prosa in ein `run:`, ein `-c`, ein
`--eval`-Argument oder einen Heredoc schreibe, prüfe ich sie mit dem
Werkzeug, das sie später liest — `bash -n`, nicht Augenmaß. Und wo so
etwas im Repo steht, gehört ein Test daneben, der alle solchen Blöcke
durchgeht.

**Zweitens, über meine eigene Messung:** Mein erster Scan zählte gerade
Anführungszeichen und fand **nichts** — ihre Zahl war gerade (vier). Eine
Heuristik, die plausibel klingt, ist kein Beleg. Erst `bash -n` auf dem
echten Muster reproduzierte den CI-Fehler Byte für Byte.

**Drittens, das Unangenehmste:** Die Zeile kam mit dem Commit, der
Fallstrick #18 beheben sollte — also an genau der Stelle, um die es ging.
Ein Fix ist kein Freibrief. Gerade der Code, der eine Lücke schließt,
verdient denselben Beleg wie der, der sie gerissen hat.

**Viertens, zur Sichtbarkeit:** Aufgefallen ist es nur, weil jemand den
Workflow endlich wieder startete. Ein `workflow_dispatch` ohne Zeitplan
sammelt stillen Verfall — bei so einem Workflow ist ein Wächter im PR-Gate
nicht Luxus, sondern der einzige Melder.

## Ein grüner Lauf ohne Ergebnis ist ein Befund, keine Antwort (25.12.2026)

`apparat-thesen` lief durch, legte seinen PR an und enthielt null Thesen. Es
wäre bequem gewesen, das als „das Modell hat nichts Brauchbares gefunden" zu
melden. Acht Zurückweisungen mit **demselben** Grund sind aber kein Zufall:
bei einem Modell, das sich vergreift, erwartet man eine Mischung.

**Regel für mich:** Wenn ein Schutzwall alles verwirft, prüfe ich zuerst den
Schutzwall. Konkret: existieren die genannten IDs? Liegen sie im Bereich?
Erst wenn beides ja ist, war es das Modell. Hier existierten alle acht und
lagen alle im Fenster — der Prüfer hatte unrecht, nicht das Modell.

**Zweitens:** Die Ursache lag zwischen zwei Teilen desselben Mechanismus. Der
Prompt zeigt `[werk:<id>]`, die Nachschlage-Map kennt nur `<id>`. Wo ein
Programm einem Modell etwas zeigt und die Antwort danach prüft, gehören
Anzeige und Prüfung zusammengehalten — sonst bestraft man das Modell dafür,
genau gelesen zu haben.

**Drittens, zum Glück des Piloten:** Dieselbe Stelle hatte am 18.12. sechs
Thesen geliefert. Nicht, weil sie funktionierte, sondern weil das Modell das
Präfix damals wegließ. Ein gelungener Lauf ist kein Beleg für einen
Mechanismus, wenn sein Gelingen von der Laune der Ausgabe abhängt.

## 26.12.2026 — Eine Regel, die sich selbst im Weg stand

**Vorfall.** Die 14 Thesen des Begründungsgangs sollten auf `aufgenommen`. Der
Schritt scheiterte 14-mal und schrieb nichts: Der Veröffentlichungs-Wächter
verlangt ein Artefakt mit den neuen Einträgen, erzeugt wird es aber erst nach
der Prüfung, die den Statuswechsel schon zurückgerollt hat.

**Was ich falsch gemacht habe, und zwar dreimal:**

1. **Ich habe „keine Übergangs-Beschränkung" behauptet**, nachdem ein `grep` in
   `review.ts` nichts fand. Die Regel stand in `lib/schema.ts` (`TRANSITIONS`).
   Eine Suche, die nichts findet, belegt nichts — sie sagt nur, dass ich an der
   falschen Stelle gesucht habe. Vor einer Aussage über „es gibt keine Regel"
   gehört die Suche nach der *Fehlermeldung*, nicht nach dem Begriff.

2. **Ich habe „rücknehmbar" gesagt, bevor ich es geprüft hatte.** Von
   `aufgenommen` führt nur ein Weg weg: `verworfen`. Der Rückweg schreibt also
   eine Verwerfung in den Audit-Trail, die inhaltlich nie stattfand. Das ändert
   die Entscheidung, die Markus auf meine Auskunft hin getroffen hat. Bei einer
   Aussage über Umkehrbarkeit zuerst die Tabelle lesen.

3. **Mein erster Wächter schlug am alten Stand nicht an.** Der Test rief
   `fuehreReview` mit einem Ziel auf, das es nicht gibt — die Funktion brach
   beim Planen ab, bevor sie schrieb oder nachzog. Er prüfte eine Strecke, die
   er nie betrat, und war trotzdem grün. Erst ein Zähler (`nachgezogen === 1`)
   machte sichtbar, dass der Hebel überhaupt betätigt wurde. **Ein Gegenbeweis,
   der nicht fehlschlägt, ist kein Beweis, sondern ein Hinweis auf einen Test,
   der am Gegenstand vorbeiläuft.**

**Regel für künftige Wächter:** Jeder Test, der ein Rollback oder einen
Seiteneffekt prüft, braucht eine Zusicherung, dass der geprüfte Pfad wirklich
durchlaufen wurde. Sonst bestätigt er Abwesenheit mit Abwesenheit.

**Regel für Mechanismen:** Wo eine Prüfung einen abgeleiteten Stand misst, muss
das Ableiten in denselben Schreibvorgang — und die abgeleitete Datei in denselben
Schnappschuss. Siehe CLAUDE.md → Fallstrick #26.

**Nachtrag, selber Tag: „veröffentlicht" ist nicht „sichtbar".** Nachdem die 14
Thesen auf `aufgenommen` standen, hielt ich den Auftrag für erfüllt und pushte.
Die Seite zeigte nichts — Thesen erscheinen nur innerhalb eines Arguments, und
das eine Argument war `raw`. Gefunden hat es die Playwright-Prüfung in CI, nicht
mein Testlauf: Der Seiten-Test arbeitet mit einem leeren Fixture, die 1023
Vitest-Tests waren also grün. **Wer eine Fläche ändert, die ein Mensch ansieht,
sieht sie vor dem Push einmal selbst an.** In diesem Container geht das mit einer
Playwright-Konfiguration auf `/opt/pw-browsers/chromium` — die Projekt-Version
erwartet eine Browser-Binärdatei, die hier nicht liegt, und das Scheitern sieht
aus wie 16 kaputte Tests, ist aber nur ein fehlender Browser.

## 26.12.2026 — Ein Test, der einen Tag beschreibt, bricht am nächsten

Der Apparat-Lauf `apparat-argumente` lieferte drei Argumente über den acht
freistehenden Thesen. CI wurde rot — nicht am Lauf, sondern an zwei Tests:

- `metawerkApparat.test.ts` → „warnt genau bei den **fünf** Werkzitaten"
  (`expected 9 to equal 5`)
- `metawerkApparatGraph.test.ts` → „liest den Pilot: **ein** Argument"
  (`expected 4 arguments to equal ['ARG-vierfache-abgrenzung-rosa@v1']`)

Beide prüften keine Eigenschaft, sondern einen **Stand**: die Lage am
18.12.2026, als es ein Argument und fünf unbegründete Prämissen gab. Das
vierte Argument machte sie falsch, obwohl nichts kaputt war. Viertes und
fünftes Vorkommen derselben Sorte an einem Tag — die drei anderen
(`metawerkApparatExport`, `begruendungsgang`) froren den Pilot ebenso ein.

**Die Lehre ist nicht „keine Zahlen in Tests".** Eine Zahl, die aus der
geprüften Rechnung stammt, ist richtig — `apparatSchwelle.test.ts` blieb an
beiden Tagen grün, weil es seine Zahl aus dem echten Export ableitet. Falsch
ist die **hingeschriebene** Zahl: sie behauptet, was heute zufällig gilt, und
verwechselt den Zustand mit der Regel.

Umgestellt auf die Regel, am Bestand gezählt: Gewarnt wird jede Prämisse ohne
Grundsatz-Rang und ohne tragendes Argument — und eine getragene **nicht**. Der
Graph bildet jedes Argument ab, eine Kante je Prämisse. Beide Tests schlagen
an, wenn man die Warnung abschaltet (nachgestellt), und beide haben eine
Untergrenze (`toBeGreaterThan(0)`), damit sie nicht leer grün werden, wenn der
Bestand einmal keine Argumente trägt.

## 26.12.2026 — Ich habe einen Befehl empfohlen, den es so nicht gab

Den ganzen Tag habe ich Markus denselben Satz gesagt und ihn in CLAUDE.md
geschrieben: die sechs Pilot-Thesen bekämen ihren Beleg zurück mit
`pnpm metawerk apparat review QLL-werk-… --stelle --actor …`. Beim fünften Mal
hat er es verlangt — und alle fünf Aufrufe antworteten
`✗ Eine Stelle bestätigt man an einer Literaturquelle`.

**Der Befehl konnte das nie.** `planeStelle` verlangte `typ === "literatur"`.
Ich hatte die Aktion im CLI-Hilfetext gesehen, den Zweck plausibel gefunden und
nie geprüft, ob sie für den Typ gilt, über den ich rede. Das ist dieselbe
Nachlässigkeit, die dieses Repo elfmal als Fallstrick dokumentiert hat — nur
diesmal von mir, in einem Dokument, das andere Sessions als Wahrheit lesen.

**Die Regel für mich:** Ein Befehl, den ich jemandem nenne, ist erst dann eine
Auskunft, wenn ich ihn gegen sein echtes Ziel laufen lassen habe — notfalls mit
`--dry-run`. Vorher ist er eine Vermutung, und die gehört als Vermutung
gekennzeichnet.

Der Befund dahinter war echt und hat eine Reparatur verdient (E8 verlangt die
bestätigte Stelle für jede Quelle, der Export behandelt `werk` eigens, nur der
schreibende Weg schloss den Typ aus). Aber gefunden habe ich ihn nicht durch
Nachdenken, sondern weil ein Befehl scheiterte, den ich fünfmal empfohlen hatte.

## 26.12.2026 — Dreimal verriegelt, dreimal „nur noch ein Handgriff"

Die fünf Werkstellen öffentlich zu bekommen, hat heute drei Anläufe gebraucht,
und vor jedem habe ich Markus gesagt, es fehle nur noch sein Wort:

1. `--stelle` wies Werkquellen ab (`typ !== "literatur"`), obwohl E8 sie verlangt.
2. Die Bestätigung trägt eine neue ID, die Thesen die alte — der Export strich
   den Beleg, den die Bestätigung gerade erzeugt hatte.
3. Der Leck-Fund hielt den fortgeschriebenen Nachweis des Originals für einen
   Austritt nicht-öffentlichen Texts.

Jedes Mal sah es nach dem letzten Schritt aus, und jedes Mal lag dahinter ein
Riegel, den niemand gesehen hatte, weil **niemand den Weg je zu Ende gegangen
war**. Die drei Riegel sind kein Zufall: sie liegen an den drei Stellen, an denen
ein append-only-Apparat und eine Veröffentlichungsschwelle sich berühren —
Schreiben, Referenzieren, Prüfen.

**Die Regel für mich:** „Jetzt fehlt nur noch X" ist eine Behauptung über einen
Weg, den ich nicht gegangen bin. Wo ein Trockenlauf möglich ist, gehört er vor
den Satz. Wo nicht, gehört der Satz als Vermutung gekennzeichnet.

## 26.12.2026 — Ich habe Fallstrick #24 in meinem eigenen Wächter wiederholt

Beim Schreiben des Hinweis-Tests habe ich einen Testnamen mit öffnendem `„` und
schließendem geraden `"` gesetzt — exakt der Fehler, dessen Behebung in #24
steht, den ich kurz zuvor gelesen und in CLAUDE.md zitiert hatte. esbuild brach
ab, der Wächter lief gar nicht erst.

Die Lehre ist nicht „Vorsicht bei Anführungszeichen". Die stand schon da und hat
nichts genützt. Sie ist: **einen Fallstrick zu kennen, schützt nicht vor ihm.**
Was schützt, ist der Lauf — hätte ich den Test nicht sofort ausgeführt, wäre eine
Datei mit null laufenden Tests im Commit gelandet und hätte grün ausgesehen
(derselbe Nebenbefund wie `frontmatter.test.ts` in #23). Ein Test, den ich
geschrieben, aber nicht laufen sehen habe, ist kein Wächter, sondern ein Text.


## 26.12.2026 — Ein grüner Wächter ist noch kein Wächter: ich habe wieder Text statt Ausführung gemessen

Der Test, der sicherstellen sollte, dass die Admin-Seite die Reifegrade wirklich
liest, suchte `loadConceptRipeness` im **ganzen Dateitext**. Als ich zum
Gegenbeweis jeden Aufruf aus der Seite entfernte, blieb er grün: die Import-Zeile
nennt den Namen ja weiter. Der Wächter maß meine Verdrahtungs*absicht*, nicht die
Verdrahtung.

Das ist dieselbe Sorte Fehler wie am Vortag im Sync-Gate (#18), wo mein erster
Entwurf den Compose-Schritt fand, weil dessen Kommentare `pnpm test` erwähnen.
Zweimal in zwei Tagen, in zwei verschiedenen Sprachen (YAML-Block, TSX-Import).

Die Lehre ist schärfer als „genauer hinsehen": **wer Quelltext als Zeichenkette
prüft, prüft Erwähnungen, nicht Ausführung.** Erwähnungen stehen auch dort, wo
nichts passiert — in Importen, Kommentaren, Typen, totem Code. Ein solcher Test
braucht entweder einen Schnitt, der die nicht-ausführenden Teile wegnimmt (hier:
Import-Zeilen raus, dann auf `name(` prüfen), oder er muss den Code wirklich
laufen lassen.

Und: **der Gegenbeweis ist der Wächter des Wächters.** Beide Male hat nicht das
Nachdenken den Fehler gefunden, sondern das Kaputtmachen. Ein Test, den ich nicht
habe fehlschlagen sehen, weiß ich nicht, ob er etwas prüft.

## 26.12.2026 — Ich habe auf den Screenshot geschaut und den Fehler nicht gesehen

In #250 stand bei jeder unreifen Zeile „es fehlt:" und dahinter nichts. Das Bild
lag vor mir, ich habe es verschickt und „genau das Beabsichtigte" dazu
geschrieben. Gezählt hatte ich die Plaketten, nicht gelesen, was in ihnen steht.

Ursache: `missing` im Artefakt ist `"evidence 2 < 3"`, mein Typ sagte
`RipenessCondition[]`, und meine Fixtures hatte ich nach dem Typ gebaut statt nach
der Datei. TypeScript prüft einen `as`-Cast auf JSON nicht.

Regel: **Fixtures für ein Artefakt aus dem Artefakt nehmen.** Und beim Ansehen
einer Seite den Text jeder neuen Stelle lesen, nicht ihr Vorhandensein zählen.

## 26.12.2026 — Empfohlen, sieben Verbindungen zu erheben, ohne zu fragen, woher die Belege kommen

Alle sechs Maße hielten, also empfahl ich zu erheben. Alle sieben trugen
Belege aus Zwischenstationen von Pfad-Analysen, drei überwiegend — Begriffe, die der Code
entlang der vorhandenen Kanten gefunden hatte. Aufgefallen ist es erst beim
Auflisten der einzelnen Belege, nicht an den Maßen.

Regel: **Vor einer Empfehlung die Belege selbst ansehen, nicht nur ihre Zahl.**
Beim Berichten passierte es gleich noch einmal: ich schrieb „fünf überwiegend",
gemeint waren die fünf unter der Schwelle. Und bei jeder Zählung fragen, ob das Gezählte von dem abhängt, was es belegen soll.

## 27.12.2026 — Der Commit, der den CI-Skip einbaut, übersprang seine eigene CI

Die Commit-Nachricht von #267 zitierte die Marke zum Überspringen wörtlich.
GitHub liest sie überall in der Nachricht, also lief kein einziger Check, und
der PR stand trotzdem auf `clean`. Beim Squash wäre sie nach `main` gewandert
und hätte dort CI und Code-Sync verhindert.

Regel: **Steuerzeichen in Commit-Nachrichten und PR-Titeln umschreiben, nie
zitieren.** Und `clean` ist kein Grün: vor dem Mergen die Checks zählen.

## 28.12.2026 — Eine Kontrastzahl geschätzt und eine Tastenliste erfunden

Beim Extrahieren des Design-Systems schrieb ich für `ThemenBalance` im hellen
Theme „2.1:1". Gemessen waren es 1,77:1. Und die Karte der Tastenkürzel zeigte
J, K und ⌘K, die in `readerShortcuts.ts` nicht stehen; die Liste war aus dem
Gedächtnis plausibler Reader-Shortcuts, nicht aus der Datei. Beides fiel erst
beim Gegenprüfen auf, nicht beim Schreiben.

Regel: **Jede Zahl, die in einer Dokumentation steht, kommt aus einer Messung im
selben Arbeitsgang, und jede Aufzählung aus der Datei, die sie beschreibt.** Eine
Zahl, die „ungefähr stimmt", ist in einem Design-System eine falsche Zahl.

## 31.12.2026 — Eine Regex-Ersetzung erzeugte Text, der wie Code aussieht

Beim Umstellen von 207 Hex-Stellen auf `SEMANTIC.wachstum`/`SEMANTIC.warnung`
lief ein Durchgang über Template-Literale und ersetzte den Hex auch in einer
Bedingung darin: aus `` `1px solid ${ok ? "#7ab898" : c.border}` `` wurde
`"${SEMANTIC.wachstum}"` in Anführungszeichen, eine Zeichenkette, die nichts
interpoliert und als Text in die CSS-Eigenschaft geschrieben worden wäre.
`pnpm check` war grün, 12 Stellen waren falsch. Aufgefallen ist es nur, weil
ich die ungewöhnlichen Diff-Kontexte gezielt angesehen habe.

Regel: **Nach einer maschinellen Ersetzung den Diff nach dem Muster absuchen,
das die Ersetzung selbst erzeugt, nicht nur nach dem, das sie entfernen
sollte.** Und: ein Fehler, den der Typcheck nicht sieht, bekommt einen eigenen
Wächter (`themeLiterals.test.ts` prüft jetzt auf `"${SEMANTIC.…}"` in Quoten).
