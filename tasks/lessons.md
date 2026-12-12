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
