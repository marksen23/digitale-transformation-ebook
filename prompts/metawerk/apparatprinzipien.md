---
kind: metawerk-spec
spec: apparatprinzipien
version: 1
stand: 2026-12-18
quelle: Festlegung Markus Oehring (Entscheidungen E1–E8, Phase 1, M0)
---

# Prinzipien des Begründungsgangs (verbindlich)

Diese Datei ist die eine Quelle für den Apparat. Sie ist nicht
`formprinzipien.md`. Die Prompts der Resonanzstelle und der
Werkfortschreibung betten sie nicht ein. Eine Änderung hier ist eine neue
Version (`version` hochzählen). Datensätze nennen in
`apparatprinzipien_version`, unter welcher Fassung sie stehen. M0 und M1
rufen kein Modell und kein Netz.

## Prinzipien

1. **Zwei Schichten.** Die Metawerk-Prosa und `formprinzipien.md` bleiben
   unverändert. Der Begründungsgang ist ein eigener Apparat mit eigenen
   Regeln. Er kommentiert das Werk, er schreibt es nicht fort.
2. **Begründungsgang, nicht Beweis.** Die Spalte heißt Begründungsgang.
   „Beweis“ steht nur für formal geprüfte Teile, und die gibt es in M0–M1
   nicht. Ein Befund ist gültig relativ zu Prämissen. Er heißt
   `gueltig-relativ`, `nicht-gueltig` oder `offen`. „Bewiesen wahr“ ist
   kein Ergebnis.
3. **Argumentkarte vor Formalisierung.** Jedes Argument hat eine Karte:
   Prämissen, Folgerung, Schlussform. Z3 folgt erst in M3 und nur für
   ausgewählte Kernargumente. Lean ist ausgeschlossen. Solange niemand die
   Lesart bestätigt hat, bleibt `lesart_bestaetigt_von` null. Eine
   Bestätigung ist noch kein Befund.
4. **Pilot am Werk.** Der erste Gang ist Spannung 2: die vierfache
   Abgrenzung gegenüber Rosa in Teil V, 1.3. Die Zitate stehen wörtlich in
   `werk-chunks.json`.
5. **Grundsätze setzt ein Mensch.** Markus setzt die Ausgangssätze selbst.
   Maschinen liefern nur Vorschläge mit wörtlichem Werkzitat
   (`herkunft: werk-zitat`). Ein Werkzitat ist kein Grundsatz. Eine Prämisse,
   die keines von beiden ist und auch keine Folgerung eines anderen
   Arguments, bleibt eine Warnung.
6. **Ohne Modell.** M0 und M1 kommen ohne KI-Modell und ohne API-Aufruf aus.
   Wo kein Modell gesprochen hat, steht `model: keines`. Ein
   `modell-einwand` nennt das Modell, das ihn geschrieben hat; in M1 gibt
   es keinen.
7. **Zuerst privat.** Alles beginnt als `status: raw` und `vorlaeufig: true`.
   `vorlaeufig` bleibt wahr, auch bei `aufgenommen`. Öffentlich wird später
   (M5) nur `aufgenommen`. Es gibt keinen Status der Vollendung und keinen
   Status `bewiesen`.
8. **Literatur nur geprüft.** Ein Literaturverweis im Status `geprueft` oder
   `aufgenommen` braucht eine nachprüfbare Kennung (DOI oder ISBN, Format
   und Prüfziffer, ohne Netz) und eine von einem Menschen bestätigte Stelle.
   Die Startliste ist `client/src/data/philosophyMap.ts`. Was dort nicht
   steht, ist keine Quelle dieses Apparats.

## Was die Maschine prüft

Zitattreue gegen den Chunk. Kreise im Ableitungsgraphen. Kreise im
Definitionsgraphen. Unbegründete Prämissen als Warnung. DOI-Format und
ISBN-Prüfziffer. Referenzielle Integrität. Status-Gate und
Unveränderlichkeit, wie im übrigen Metawerk. Was sie nicht prüft: ob eine
Lesart trägt, ob ein Grundsatz der richtige ist, ob eine Stelle die gemeinte
ist. Das bleibt einem Menschen.
