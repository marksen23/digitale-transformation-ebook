# Reifegrade erreichen die Entscheidung (Phase B → Admin-Panel)

## Befund (gemessen 26.12.2026, Daten frisch nach dem Sync-Merge #239)

- `concept-ripeness.json` kommt im Frontend **nirgends** vor (kein Treffer für
  `ripeness` in `client/src`). Die sechs Maße aus Phase B laufen im Rebuild,
  melden `::notice::` — und der Mensch, der erhebt, sieht sie nie.
- Der Erheben-Knopf sitzt in `AdminHealthPage.tsx` an der Liste aus
  `resonanzen-link-predictions.json`: **148 Kandidaten, nach Kookkurrenz
  sortiert**. Also genau die rohe Zahl, deren Unzulänglichkeit der Anlass für
  Phase B war.
- **7 von 54** Reifegrad-Paaren sind reif; alle 7 sind weder im Kanon (127
  Kanten) noch unter den 7 bereits erhobenen.
- **Alle 54 Reifegrad-Paare sind eine Teilmenge der 148 Kandidaten.** Deshalb
  keine zweite Liste: anreichern, nicht danebenstellen.

## Plan

1. `client/src/lib/conceptRipeness.ts` — Laden + Parsen (fail-soft, wie
   `conceptCandidates.ts`), Nachschlagen per ungeordnetem Paar-Schlüssel,
   Ableiten der fehlenden Bedingungen.
2. `AdminHealthPage.tsx` — Datei laden, offene Kandidaten **reif zuerst**
   sortieren, je Zeile die Maße zeigen (reif / was fehlt).
3. Tests: Parsen, fail-soft, Symmetrie des Schlüssels, Sortierung, fehlende
   Bedingungen.
4. Wächter gegen den Rückfall: ein Test hält fest, dass die Seite das Artefakt
   wirklich liest — sonst ist der Befund in einem Monat wieder da.

## Nicht in diesem Schritt

- Erheben selbst (braucht Admin-Token, bleibt menschlich).
- Ein siebtes Maß über **Gelegenheiten** statt Einträge (`erkenntnis ↔ sprache`
  trägt 9 Einträge, 5 davon in 107 Sekunden am 04.09.2026). Das ändert die
  Reifekriterien und ist eine Autoren-Entscheidung — nur vorgeschlagen.

## Ergebnis

(wird nach der Umsetzung ergänzt)

## Ergebnis (26.12.2026)

- `client/src/lib/conceptRipeness.ts` + Anreicherung des bestehenden Abschnitts
  „Edge-Kandidaten" in `AdminHealthPage.tsx`: reif zuerst, je Zeile die Maße
  bzw. „es fehlt: …". Keine zweite Liste.
- Lokal gegen den echten Server gesehen (eigener Wegwerf-Token, keine echten
  Schlüssel): **7 reif-Plaketten, 3 × „es fehlt:"** in den ersten zehn Zeilen.
  Sichtbar wird dabei genau der Unterschied, um den es geht —
  `Werden ↔ Zeitlichkeit` führt die Kookkurrenz mit **33×** an und ist nicht
  reif; `Dasein ↔ Resonanz` trägt mit 3×.
- 7 neue Tests (136 Dateien / 1075 Tests grün, vorher 135 / 1068).
- **Eigener Fehler, behoben:** der erste Wächter suchte die Namen im ganzen
  Dateitext und blieb grün, als der Gegenbeweis jeden Aufruf entfernte — die
  Import-Zeile nennt sie ja weiter. Er prüft jetzt Aufrufe; der Gegenbeweis
  schlägt an (`Admin-Seite lädt die Reifegrade nicht`).
- Erheben bleibt menschlich: `/admin` → Visualisierungen → „Kante übernehmen".
