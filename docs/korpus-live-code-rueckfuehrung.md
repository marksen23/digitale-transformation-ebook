# Code-Rückführung nach `korpus-live`

Vorschlag, Stand 23.12.2026. **Entschieden am 23.12.2026: Variante A.**
Umgesetzt in `.github/workflows/sync-code-to-korpus-live.yml` mit der
geteilten Pfadliste `.github/scripts/korpus-datenpfade.sh`; was bei der
Umsetzung zusätzlich gemessen wurde, steht in Abschnitt 5.

Seit #195 (18.12.2026) ist das Repo auf zwei lange lebende Branches geteilt:
`main` trägt den Code, `korpus-live` die Daten. Die Richtung
`korpus-live → main` hat ein Verfahren (`sync-korpus-live.yml`, täglicher
Pull Request). Die Gegenrichtung hat keines. Dieses Dokument misst, was das
kostet, und schlägt ein Verfahren vor.

---

## 1. Befund, gemessen

### 1.1 Der Code auf `korpus-live` ist stehengeblieben

Gemeinsamer Vorfahr beider Branches ist `42a42f4` (#192, 18.12.). Seitdem:
**13 Commits nur auf `main`**, 228 nur auf `korpus-live`. Im Code-Anteil
fehlen `korpus-live` **5874 Zeilen in 56 Dateien**, darunter:

| fehlt auf `korpus-live` | Wirkung |
|---|---|
| `scripts/lib/frontmatter.ts` (#196) | der Rebuild parst Frontmatter mit dem alten Parser |
| `scripts/validate-resonanzen.ts` + `scripts/lib/validate-resonanzen-utils.ts` (#196) | der nächtliche Validator kennt die Fehlalarm-Korrekturen nicht |
| `server/routes/admin/helpers.ts` (#196) | `content_hash`-Quoting fehlt |
| `server/middleware/apiErrors.ts` (#203) | — (nur Render-Laufzeit, dort unkritisch) |
| `scripts/metawerk/apparat/*` (#197, #200) | — (läuft nicht auf diesem Branch) |

Der Rebuild liest seine Skripte aus dem ausgecheckten Ref
(`actions/checkout ref: korpus-live`, dann `pnpm tsx scripts/…`). Was auf
`main` behoben wurde, wirkt dort also nicht.

### 1.2 Die Rückführung wurde bereits von Hand gemacht

`3bc55f8` auf `korpus-live`, 19.12. 22:42, von Markus:
„ci(korpus-live): sync validate-corpus and regenerate-erkenntnisse workflows
from main" — zwei Workflow-Dateien, kopiert. Deshalb ist
`validate-corpus.yml` zwischen beiden Branches identisch, während
`sync-korpus-live.yml` auf `korpus-live` **ganz fehlt**: sie war nicht unter
den zwei kopierten Dateien.

Der Bedarf ist also nicht hypothetisch. Er wurde einmal händisch, teilweise
und ohne Wiederholung gedeckt.

### 1.3 Die Gegenrichtung dreht Reparaturen zurück

`sync-korpus-live.yml` ersetzt die Datenbäume **vollständig**
(`git rm -rq content/resonanzen` + `git checkout origin/korpus-live -- …`).
Eine auf `main` vorgenommene Daten-Reparatur überlebt den nächsten Sync
daher nicht. Belegt an #196:

```
content/resonanzen/raw/analyse/existenz+wirklichkeit/2026-12-16-MXPWA2E6-E55CD847.md
  #196 reparierte:  content_hash: "1371952213581e14"
  heute auf main:   content_hash: 1.371952213581e+26   ← zurückgedreht durch #198
  heute korpus-live: content_hash: 1.371952213581e+26
```

Gleiches für `…/graph-chat/2026-11-16-MWJ1CYQJ-00F93C04.md` (`.inf` statt
`"67488783e3172707"`). `validate-resonanzen` meldet beide als
`content-hash-mismatch` — als **Warnung**, nicht als Fehler, also
nicht blockierend. Die Reparatur ist weg, der Hinweis darauf nicht.

### 1.4 Was ein Merge täte

Gemessen in einem Wegwerf-Worktree (`git merge origin/main` auf
`korpus-live`, nicht committet):

```
Konflikte gesamt: 57
  davon Datenpfade: 57
  davon Code:        0
```

**Der Code mergt konfliktfrei.** Alle Konflikte liegen in generierten
Artefakten und Korpus-MDs, die beide Seiten seit dem Vorfahr angefasst
haben — Letzteres nur, weil der Sync main's Datenbäume überschrieben hat.

---

## 2. Die Zwangsbedingung, die die Lösung bestimmt

Bei einem `push`-Event führt GitHub die Workflow-Datei **des gepushten
Branches** aus. Die vier Daten-Workflows (`validate-corpus`,
`daily-history-snapshot`, `regenerate-erkenntnisse`,
`fix-orphan-leitmotive`) laufen auf `korpus-live` — ihre Definitionen
müssen also **dort** liegen und dort aktuell sein. Kein Trick zur Laufzeit
ändert das: die Datei ist gelesen, bevor der erste Schritt läuft.

**Folge: irgendeine Code-Rückführung nach `korpus-live` ist nicht optional.**
Sie ist die Voraussetzung dafür, überhaupt etwas an diesen Workflows ändern
zu können.

---

## 3. Optionen

### A — Spiegel-Verfahren: ein Code-Sync `main → korpus-live` *(empfohlen)*

Ein Workflow, symmetrisch zum bestehenden: checkout `korpus-live`, Baum von
`main` überlagern, die Datenpfade von `korpus-live` zurückholen, committen,
**direkt pushen** (kein Pull Request — `korpus-live` ist ohnehin ein
Bot-Branch, auf den Live-Append und Rebuild täglich direkt schreiben).

- **Beleg für Machbarkeit:** 0 Code-Konflikte (1.4).
- **Umfang:** alles, was *kein* Datenpfad ist — als Komplement, nicht als
  Namensliste. Eine Liste der zu kopierenden Dateien altert (CLAUDE.md #20);
  das Komplement der ohnehin gepflegten Datenpfad-Liste altert nicht.
- **Eine Liste, zwei Richtungen:** `sync-korpus-live.yml` definiert die
  Datenpfade bereits. Beide Workflows sollten dieselbe Quelle lesen, und ein
  Test hält sie zusammen — sonst driften die zwei Listen auseinander, was
  genau das Muster wäre, das dieses Repo fünfmal dokumentiert hat.
- **Takt:** täglich, plus `workflow_dispatch`. Nicht bei jedem Push auf
  `main`, sonst rennt der Code-Sync dem Rebuild in die Concurrency-Gruppe.
  **Überholt am 26.12.2026:** er läuft jetzt bei jedem Push auf `main`. Der
  Einwand galt, solange derselbe Push auch direkt einen Rebuild startete —
  und genau der lief mit altem Code (CLAUDE.md #27). Jetzt startet nur noch
  der Push des Syncs auf `korpus-live` einen Rebuild.
- **Grenze:** `korpus-live` behält eine Kopie des Codes. Drift wird
  *verhindert*, nicht *unmöglich*.

### B — Echter Merge mit fester Konfliktregel

`git merge origin/main` auf `korpus-live`, alle Konflikte in Datenpfaden
zugunsten von `korpus-live` auflösen.

- **Pro:** git führt Buch, was übernommen wurde; keine Pfadliste nötig.
- **Contra:** die pauschale Regel ist genau das, was in der Gegenrichtung
  den Schaden aus 1.3 angerichtet hat. Sie verliert jede Daten-Reparatur der
  anderen Seite, nur spiegelverkehrt.
- Als Grundlage für A einmalig sinnvoll, als Dauerverfahren nicht.

### C — Code zur Laufzeit von `main` holen

Im Rebuild nach dem `reset --hard origin/korpus-live` ein
`git checkout origin/main -- <Code-Pfade>` einschieben und diese Pfade nie
committen (die `git add`-Liste nennt ohnehin nur Datenartefakte).

- **Pro:** Für `scripts/**`, `shared/**` wäre Drift damit *konstruktiv*
  unmöglich statt periodisch behoben.
- **Contra:** löst das Problem **nicht ganz** — die vier Workflow-Dateien
  selbst müssen trotzdem auf `korpus-live` aktuell sein (Abschnitt 2). C
  verkleinert die Kopie von „aller Code" auf „vier Dateien", entfernt sie
  nicht. Und C lässt sich erst ausrollen, *nachdem* A oder B einmal gelaufen
  ist.
- Sinnvoll als zweiter Schritt auf A, nicht als Ersatz.

### D — `korpus-live` kurzlebig machen (nach jedem Sync auf `main` zurücksetzen)

**Verworfen, mit Messung.** `korpus-live` nimmt laufend Live-Append-Commits
entgegen: 228 Commits in 5 Tagen, also rund 45 pro Tag. Ein Reset würde mit
diesen Schreibvorgängen rennen und Commits verlieren, die zwischen
Sync-Schnappschuss und Reset gelandet sind. Das Fenster ist nie leer.

---

## 4. Empfehlung

**A als Verfahren, C als späterer zweiter Schritt** — und daneben eine Regel
für die Gegenrichtung, ohne die der Schaden aus 1.3 wiederkommt:

> **Korpus-Daten werden auf `korpus-live` repariert, nicht auf `main`.**
> `main` ist für Datenpfade lesend. Wer dort eine Datei anfasst, verliert die
> Änderung beim nächsten Sync.

Das ist keine Konvention, die man hoffen muss: ein Test kann prüfen, dass die
Datenpfad-Liste in beiden Sync-Richtungen dieselbe ist, und `ci.yml` kann
warnen, wenn ein Pull Request gegen `main` Datenpfade anfasst, ohne vom
Sync-Branch zu kommen.

### Schrittfolge

1. **Einmalige Aufholung** (B, von Hand oder per Dispatch): `main`s Code-Stand
   nach `korpus-live`, Datenkonflikte zugunsten von `korpus-live`. Danach
   fährt der nächtliche Rebuild den aktuellen Validator und Parser.
2. **Die zwei verlorenen Hashes** aus #196 auf `korpus-live` wiederherstellen
   (dort sind sie nie angekommen), damit `validate-resonanzen` zwei Warnungen
   weniger meldet.
3. **Workflow `sync-code-to-korpus-live.yml`** nach Muster A, täglich +
   Dispatch, mit geteilter Datenpfad-Liste und Wächter-Test in
   `scripts/__tests__/korpusLiveBranch.test.ts`.
4. **`SYNC_PR_TOKEN`** setzen, damit der Sync-PR Checks bekommt
   (Fallstrick #18) — sonst landet der nächste Datenstand wieder ungeprüft
   auf `main`, wie am 23.12. geschehen.
5. **Optional C:** Code-Overlay im Rebuild, sobald 1–3 stehen.

### Was das nicht löst

Die Frage, ob die Teilung überhaupt die richtige Form ist. Ihr Grund war
Deploy- und CI-Last (Fallstrick #6, #21). Ein Repo mit zwei lange lebenden
Branches über demselben Baum braucht in **beide** Richtungen ein Verfahren;
bisher gibt es eines in einer Richtung und eine Handkopie in der anderen.
Alternativen — Daten in ein eigenes Repository, oder Artefakte gar nicht
versionieren — sind größer als dieser Vorschlag und hier nicht bewertet.

---

## 5. Was die Umsetzung zusätzlich ergab (23.12.2026)

Variante A ist gebaut. Drei Befunde, die beim Bauen anfielen und im
Vorschlag oben noch nicht stehen konnten:

### 5.1 Zwei Artefakte standen in keiner Sync-Liste

`build-search-index.ts` schreibt im Rebuild auf `korpus-live`
`client/public/concepts-embeddings.json` und
`client/public/philosophers-embeddings.json`, und der Commit-Step addet
beide. Die Datenpfad-Liste erfasste sie nicht: ihr Glob trifft
`concept-*`, nicht `concepts-*` — die Unterscheidung ist Absicht, damit der
Glob die Begriffs-Embeddings nicht mitführt, aber dadurch fielen sie durch.

Folgen in beide Richtungen: nach `main` flossen sie nie zurück, und ein
naiver Code-Sync hätte sie als Code behandelt und `korpus-live`s frische
Vektoren mit `main`s Stand überschrieben. Gemessen waren beide Fassungen an
dem Tag **identisch** — Embedding-Reuse schreibt sie ohne Begriffsänderung
nicht neu (Fallstrick #9). Beim nächsten erhobenen Begriff wäre das anders
gewesen. Beide stehen jetzt in `DATA_FILES`.

Der Wächter dagegen ist kein Listenabgleich, sondern eine Regel: jeder
Pfad, den ein `korpus-live`-Workflow nennt, muss als Datenpfad gelten oder
mit Grund in `NUR_GELESEN` stehen
(`scripts/__tests__/korpusLiveBranch.test.ts`).

### 5.2 Es gibt eine dritte Liste, und sie bleibt getrennt

`validate-corpus.yml` führt ein eigenes `DATA_GLOBS`/`CODE_GLOBS`-Gate. Es
beantwortet eine **andere** Frage — welcher Branch für eine geänderte Datei
einen Rebuild auslösen darf — und nicht, welche Pfade auf `korpus-live`
leben. Beide stufen `content/i18n/**` und `client/public/ebook_structured.json`
als Code ein, widersprechen sich also nicht. Sie zusammenzulegen wäre
Scheineleganz: zwei Fragen, zwei Antwortmengen.

### 5.3 Ein Streu-File, das nur auf korpus-live existiert

`.claire/worktrees/competent-feynman/client/src/components/enkidu/AnalyticsScreen.tsx`
— eine einzelne Datei, die der `pre-score`-Commit `74452fa` der Admin-API
versehentlich mitschrieb. Auf `main` gibt es sie nicht. Der Code-Sync
entfernt sie, weil sie ein Code-Pfad ohne Entsprechung auf `main` ist. Das
ist Aufräumen, kein Datenverlust.

### 5.4 Probelauf gegen die echten Branches

In einem Wegwerf-Worktree, nichts gepusht: **71 Code-Pfade** würden sich
ändern, **0 Datenpfade**, eine Löschung (5.3). Darunter die vier
#196-Dateien, deretwegen das Ganze nötig war, und `sync-korpus-live.yml`
selbst, die auf `korpus-live` bis heute fehlt. `validate-corpus.yml`
erscheint nicht im Diff — sie ist byte-identisch, wie in 1.2 gemessen.

### 5.5 Was offen bleibt

- `SYNC_PR_TOKEN` (Schritt 4) ist nicht gesetzt. Ohne das Secret startet der
  Code-Push keinen Rebuild; der neue Code wirkt ab dem nächsten
  Daten-Commit, also binnen Stunden.
- Die zwei `content_hash`-Reparaturen aus #196 (Schritt 2) sind Datenpfade
  und wandern mit diesem Sync **nicht** mit. Sie gehören auf `korpus-live`
  repariert.
- Variante C (Code-Overlay zur Laufzeit) bleibt als zweiter Schritt offen.
