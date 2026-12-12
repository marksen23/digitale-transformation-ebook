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
