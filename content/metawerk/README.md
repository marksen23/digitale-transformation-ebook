# content/metawerk

Arbeitsbereich des Metawerks. Beschreibung, Formate und Befehle:
[`docs/metawerk.md`](../../docs/metawerk.md).

- `impulse/`: humane Impulse, unverändert (nie bearbeiten).
- `resonanzen/`: Resonanzen der Resonanzstelle (`human-made-resonanz`).
- `bestimmungen/<slug>/vN.md`: vorläufige Bestimmungen (`meta-verarbeitung`), jede Fassung eine eigene Datei.

Dateien hier werden nur über `pnpm metawerk …` angelegt und nur im
Frontmatter (`status`, `audit_trail`) per `pnpm metawerk review` geändert.
CI weist jede andere Änderung an bestehenden Dateien ab.
