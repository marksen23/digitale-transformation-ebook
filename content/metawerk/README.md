# content/metawerk

Arbeitsbereich des Metawerks. Beschreibung, Formate und Befehle:
[`docs/metawerk.md`](../../docs/metawerk.md).

- `impulse/`: humane Impulse, unverändert (nie bearbeiten).
- `resonanzen/`: Resonanzen der Resonanzstelle (`human-made-resonanz`).
- `bestimmungen/<slug>/vN.md`: vorläufige Bestimmungen (`meta-verarbeitung`), jede Fassung eine eigene Datei.
- `ausgaben/A<N>.md`: erklärte Werkstände — Manifest auf geprüfte Fassungen plus Vorwort (`human-redaktion`), unveränderlich.
- `apparat/`: Begründungsgang (Thesen, Definitionen, Argumente, Quellen, Einwände, Erwiderungen, Befunde, offene Punkte). Eigene Regeln, siehe [`docs/metawerk-apparat.md`](../../docs/metawerk-apparat.md). Prüfen mit `pnpm metawerk apparat validate`. Status, Lesart, Stelle und Grundsatz setzt `pnpm metawerk apparat review` mit einem menschlichen `--actor`.

Dateien hier werden nur über `pnpm metawerk …` angelegt und nur im
Frontmatter (`status`, `audit_trail`) per `pnpm metawerk review` geändert.
Für den Apparat gilt dasselbe: nach dem Anlegen ändern sich nur `status`
und `audit_trail`, Werkstellen-Anker nur mit einem `korrektur`-Event.
CI weist jede andere Änderung an bestehenden Dateien ab.
