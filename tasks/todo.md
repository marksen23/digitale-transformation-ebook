# Weiterentwicklung — Plan (Stand 26.12.2026)

Gemessen auf `korpus-live` (714 Einträge, 401 kuratiert, 264 `raw`).
Leitgedanke: **erst die Qualität dessen sichern, was einfließt, dann mehr
automatisieren.** Ein langes Gespräch zählt heute an mehreren Stellen wie viele
unabhängige Belege.

## 1. Serien-Riegel in der Auto-Kuratierung (vor dem nächsten Lauf)

- [x] `classifyForAutoCurate`: Varianten eines veröffentlichten Masters → `review`
      (gemessen: 156 → 82 Freigaben)
- Befund: Mit `AI_MIN` 3 gibt der nächste Lauf 156 Einträge frei. **74 davon
  stecken schon in einer Master-Synthese**, 26 aus einem einzigen Faden
  (`lm-spiegel+zeit+sein+werden`, 24 am 08. und 10.12.). `werden ↔ zeit` spränge
  von 4 auf 30 kuratierte Belege. Der Echo-Wächter sieht das nicht.
- Gegenargument: 98 von 344 kuratierten Nicht-Master-Einträgen sind ebenfalls
  Varianten. Von Hand freigeben bleibt deshalb möglich.

## 2. Reifegrade benutzbar machen

- [x] #251 mergen
- [x] Belege nach Gelegenheiten zählen (`toOccasions`) — danach ist **keine** der
      54 reif; die sieben „reifen" also **nicht** erheben
- [x] Die sieben erhobenen Kanten mit demselben Maß geprüft: drei haben null
      Gelegenheiten (`stimme`, `moment`, `klang ↔ zwischen`)
- [x] Entschieden (Markus): `moment` und `klang ↔ zwischen` bleiben, mit Zitat;
      `stimme ↔ zwischen` entfernt
- [x] Admin-Bereich kennt entfernte Kanten, mit Grund und Rückweg
- [x] Nach dem Merge: Eintrag für `stimme ↔ zwischen` in `removed` nachtragen
      (`korpus-live`; entfernt wurde sie, bevor es das Feld gab)

## 3. Zufluss wiederherstellen

- [x] Leser-Lauf ins Repo geholt (`leser-lauf.yml`). Bis 19.12.2026 startete ihn
      ein Grok-Bot, danach kam nichts mehr (Issue #188).
- [x] Erster echter Lauf am 27.12.2026: 16 von 16 Einträgen angekommen, gekennzeichnet
- [x] Ein Rebuild am Ende statt einer je Eintrag; Frische-Alarm liest `korpus-live`
- [ ] Grok-Bot abschalten (kann nur Markus)
- [x] Lauf vom 29.12.2026: 16 von 16 angekommen, genau ein Rebuild, Issue #188 geschlossen
- [x] Issue #202: kein Rückstand mehr. Eine fehlende Übersetzung wird jetzt
      gemeldet, statt den Sonntagslauf zu verwerfen; ein grüner Lauf schließt
      sein Issue selbst. Sichtbar bleibt sie am roten Sync-PR nach `main`.
- [ ] `freiheit ↔ selbst`: Master am 20.12. verloren (#202), am 27.12. an der
      Textprüfung gescheitert. Nächster Versuch Sonntag, 03.01.2027.

## 4. Kanten automatisch erheben (Phase D)

- [x] `promoteEdge` mit `actor: "auto"`, Knoten nie. Bewusst entfernte Kanten
      weist es ab; `restore` bleibt dem Menschen. Gebaut als Route
      `/api/admin/auto-promote-edges` plus täglichem Lauf, **ausgeliefert aus**
      (`AUTO_PROMOTE_EDGE_MAX` 0)
- [x] Automat eingeschaltet am 31.12.2026 (`AUTO_PROMOTE_EDGE_MAX` 1). Das
      Speichern über `/admin/settings` kam nicht an, Ursache ungeklärt; die
      Datei `content/admin-config.json` wurde von Hand auf `korpus-live` angelegt
- [x] Erster Lauf mit Schalter 1 (31.12.2026, von Hand gestartet):
      `gelassenheit ↔ schweigen` steht als „automatisch erhoben" unter
      `/admin/health`, der Rebuild danach war grün und führt das Paar nicht mehr als reif
- [x] `/admin/settings` zeigt ungespeicherte Änderungen am Feld und in einer
      Leiste am Fensterrand, Enter speichert, Verlassen fragt nach

## 5. Metawerk

- [x] Ein gesetzter Grundsatz `@v2` erreicht die Argumente, die auf `@v1` zeigen (#270)
- [x] Grundsätze 1 und 2 gesetzt und veröffentlicht (Markus, 28.12.2026): 11 → 9 Warnungen
- [x] Grundsätze 3 (Imperativ im Wortlaut) und 4 (drei formale Bedingungen) gesetzt und
      veröffentlicht (Markus, 28.12.2026), dazu die berichtigte Rosa-Karte `@v2`
- [x] Vier Herleitungen aus den Grundsätzen entworfen (`raw`): resonantes Handeln,
      Friktionslosigkeit, Quantifizierung, Transformationssatz. Es bleiben 9 Warnungen:
      5 alte sind weg, 5 neue hängen an vier Zwischenschritten
- [x] Herleitungen freigegeben, `THS-verbindung-der-drei-bedingungen@v2` als fünfter
      Grundsatz gesetzt (Markus, 28.12.2026). Es bleiben 7 Warnungen
- [x] Werkstellen zum fünften Grundsatz und zu den beiden Sätzen über die Echo-Kammer
      bestätigt und veröffentlicht (Markus, 28.12.2026)
- [x] Acht öffentlichen Sätzen ohne Quelle eine gegeben: sechs neue Quellen, acht neue
      Fassungen mit gleichem Wortlaut
- [x] Die sechs Werkstellen bestätigt, die acht Fassungen freigegeben (Markus, 28.12.2026).
      Jeder öffentliche Satz hat jetzt einen bestätigten Beleg
- [x] Ursache behoben: Die Extraktion legt zu jeder neuen Werkstelle die Quelle an
      (`raw`, unbestätigt) und verweist immer auf sie
- [x] Erster echter Lauf mit der neuen Extraktion: Teil VII, Antwortfähigkeit ohne
      Intentionalität (#283). Sieben Sätze, fünf Quellen, drei Sätze berichtigt
- [x] Teil VII: sieben Sätze freigeben, fünf Werkstellen bestätigen (Markus)
- [x] Teil VII: `ARG-antwortfaehigkeit-ohne-bewusstsein` freigegeben, verbindet vier der sieben Sätze
- [x] Teil VII: drei Prämissen waren weder Grundsatz noch hergeleitet (31.12., Markus). „Die Maschine
      antwortet, ohne zu meinen“ und der Satz über das Zwischen sind als Grundsatz gesetzt, „Die Antwort
      entsteht im Zwischen“ ist hergeleitet (`ARG-antwort-entsteht-im-zwischen`). Der Satz über Levinas,
      Habermas und die analytische Sprachphilosophie bleibt bewusst offen: Er sagt etwas über andere
      Denker und ist weder Grundsatz noch herleitbar. 12 Warnungen → 11.
- [x] Teil VII: die zwei Grundsatz-Fassungen und die Herleitung freigegeben (31.12., Markus).
      Im öffentlichen Begründungsgang stehen jetzt 12 Argumente.
- [x] „sein kann“ darf nicht zu „ist“ werden: Regel in beiden Extraktions-Prompts, Warnung
      `modalitaet` am Entwurf und im Entwurfs-PR
- [x] Zweiter echter Lauf: Teil VII, relationale Ontologie (#290). Acht Sätze, acht Quellen,
      drei berichtigt. Keine Einschränkung verloren, ein Fehlalarm („kann nicht“) behoben
- [x] Teil VII, relationale Ontologie: acht Sätze freigegeben, acht Werkstellen bestätigt (Markus)
- [x] Teil VII: `ARG-konstitution-ohne-symmetrie` freigegeben, verbindet drei der acht Sätze
- [x] Werkstellen zu Grundsatz 3 und 4 bestätigt und veröffentlicht (Markus, 28.12.2026)
- [ ] Lesarten bestätigen, danach formale Prüfung einzelner Argumente. Reihenfolge seit 01.01.2027:
      erst Formeln, dann eine Bestätigung, sonst wird jede Lesart zweimal bestätigt.
  - [x] Formeln als Entwurf für `friktionslosigkeit-aus-den-drei-bedingungen` und
        `resonantes-handeln-aus-den-drei-bedingungen` (je `@v2`, `raw`). Z3 rechnet bei beiden
        gültig relativ zu den Prämissen; das Ergebnis bleibt offen, bis die Lesart bestätigt ist.
  - [x] Lesart der beiden Formalisierungen bestätigt (01.01.2027, Markus), je `@v3`, `raw`.
        Z3: beide gültig relativ zu den Prämissen.
  - [x] Befunde geschrieben (zwei `PRF-gueltigkeit-…`, `raw`) und beide `@v3` auf `aufgenommen`
        (01.01.2027, Markus). Im öffentlichen Gang stehen jetzt die formalisierten Fassungen.
  - [x] Die zwei Befunde freigegeben (01.01.2027, Markus). Die Seite zeigt an beiden Argumenten
        „gültig relativ zu Prämissen“. Die Formeln selbst zeigt die Seite nicht; sie stehen im Artefakt.
  - [x] `konstitution-ohne-symmetrie` und `antwort-entsteht-im-zwischen`: je ein Brückensatz und
        eine zweite Fassung mit Formeln als Entwurf (01.01.2027). Der eine Satz kommt aus dem Werk
        (was symmetrisch heißt), der andere ist ein Grundsatz (Markus, Wortlaut nach Vorschlag).
        Z3 rechnet bei beiden gültig relativ zu den Prämissen; offen, bis die Lesart bestätigt ist.
  - [x] Lesart beider Fassungen bestätigt (01.01.2027, Markus), je `@v3`, `raw`. Z3: beide gültig
        relativ zu den Prämissen.
  - [x] `pruefen --schreiben` legte für JEDES formalisierte Argument einen Befund an, auch für die
        zwei, die schon einen haben (die ID trägt den Zeitstempel). Jetzt schreibt es nur, was der
        Bestand noch nicht trägt, und die Validierung weist einen doppelten Befund ab
        (`befund-doppelt`).
  - [x] Befunde für `ARG-konstitution-ohne-symmetrie@v3` und `ARG-antwort-entsteht-im-zwischen@v3`
        geschrieben (beide gültig relativ zu Prämissen, `raw`). Dabei fiel auf: der Kürzel-Schnitt
        der Befund-ID endete bei „konstitution-ohne-symmetrie“ auf einem Bindestrich, die ID trug
        „--“ und fiel durch das ID-Format. Behoben, und das Kommando prüft die ID vor dem Schreiben.
  - [x] Befunde, Brückensätze und neue Fassungen freigegeben (Markus, 01.01.2027): Symmetrie-Satz,
        Grundsatz „Was wird, indem es antwortet …“, beide `@v3`, beide Befunde auf `aufgenommen`.
        Artefakt 78 → 84 Einträge, 14 Argumente, 4 Befunde.
  - [x] `ARG-konstitution-ohne-symmetrie@v1` und `ARG-antwort-entsteht-im-zwischen@v1` verworfen
        (Markus, 01.01.2027): im Gang steht je Schluss nur noch `@v3`. Artefakt 84 → 82 Einträge,
        12 Argumente; Warnungen `unbegruendete-praemisse` 16 → 13.
- [x] Erster Lauf zu Teil V, Schattenlicht und Weltfaltung (#319): acht Sätze, sechs Quellen, zwei berichtigt
- [x] Teil V, Schattenlicht: acht Sätze freigegeben, sechs Werkstellen bestätigt, zwei Vorfassungen verworfen (Markus, 02.01.2027)
- [x] Teil V, Schattenlicht: erster Argument-Lauf (#331), ein Argument als `@v2` berichtigt
- [x] Teil V, Schattenlicht: `ARG-explikation-…@v2` freigegeben, `@v1` und `ARG-kohaerenzfeld-…@v1` verworfen (Markus, 02.01.2027)
- [ ] Ausgabe A2, wenn genug Neues geprüft ist

## Bewusst nicht jetzt

- Live-Append entkoppeln (Stufe 2): Signal dafür wären neue
  `CONFLICT-RECOVERY`-Serien; das ist noch auszuwerten.
- Begriffsanker von UND auf ODER: Autoren-Entscheidung.
