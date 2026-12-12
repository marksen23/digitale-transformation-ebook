# Ausgaben des Metawerks

Stand: 12.12.2026 · **Plan, nicht Umsetzung** · Bereich: `content/metawerk/`,
`scripts/metawerk/lib/{schema,validate}.ts`, Konsument: `marksen23/resonanzvernunft`

Die Frage: Wie liest jemand **das Metawerk von vor einem halben Jahr** statt des
heutigen? Und wie bleibt jede Änderung nachvollziehbar und zurücknehmbar?

Die Antwort fällt in zwei Teile, die man leicht verwechselt. Der eine ist
gebaut. Der andere fehlt ganz.

---

## 1. Befund: was heute existiert

### Die Fassung eines Textes — fertig, und strenger als git

Jede Bestimmung liegt als `bestimmungen/<slug>/v<N>.md`. Jede Fassung trägt
`vorgaenger`, `content_hash` und `audit_trail`; die Kette wird lückenlos
geprüft (`schema.ts:validateVersionChain`), und `ci.yml` schlägt bei jedem PR
zu, wenn jemand den Text einer bestehenden Fassung anfasst
(`validate --base`, siehe CLAUDE.md #15). Nach der Erzeugung dürfen sich nur
`status` und `audit_trail` ändern, und das nur über `pnpm metawerk review`.

Das ist kein Vorsatz, sondern erzwungen. Nachvollziehbarkeit **pro Text**:
erledigt.

### Die Seite kann diese Fassungen schon zeigen

`resonanzvernunft.com` (Astro, Repo `marksen23/resonanzvernunft`, Render
Static Site) hat bereits:

- `/bestimmungen/<slug>/` — die jüngste veröffentlichte Fassung
- `/bestimmungen/<slug>/v/<N>/` — **jede** veröffentlichte Fassung einzeln
- `/spannungen/<id>/` — alle Fassungen, die sich in dieser Spannung bewegen
- einen Status-Filter: `PUBLISH_STATUSES = {geprueft, aufgenommen}`
  (`scripts/lib/content.mjs`), mit Konsistenzprüfung in beide Richtungen —
  ein `raw`-Text kann die Seite nicht erreichen, und ein geprüfter Text, der
  nicht im Katalog steht, bricht den Build.

Der Deploy stößt sich an Pushes auf `content/metawerk/**`,
`prompts/metawerk/spannungen.json` und `client/src/data/conceptGraph.ts`
(`.github/workflows/resonanzvernunft-deploy.yml`). Die Seite baut sich also
aus diesem Repo.

### Was es nicht gibt: die Fassung des Werks

Die Seite zeigt **den heutigen Stand** (jüngste veröffentlichte Fassung je
Thema) und daneben die Geschichte **einzelner** Texte. Was sie nicht zeigt,
ist ein zusammenhängender Werkstand: „so stand das Metawerk am 1. Juni" —
also *diese* Fassung von Bestimmung A zusammen mit *jener* von B und C, als
ein lesbares Ganzes.

Und das ist genau die Frage. Ein Werk ist nicht die Summe seiner jüngsten
Teile. Wenn Bestimmung A auf v3 weitergerückt ist und B noch auf v1 steht,
ist der heutige Stand eine Mischung, die niemand so erklärt hat.

Die 44 Dateien in `versions/snapshot-*.json` leisten das nicht: sie sind
Gesundheitsmessungen des Korpus (`filesChecked`, `errors`, `aggregates`,
`commit`), kein lesbarer Werkstand.

---

## 2. Vorschlag: die Ausgabe als Manifest, nicht als Kopie

Eine Ausgabe kopiert keinen Text. Die Texte liegen schon unveränderlich da.
Sie **zeigt auf** Fassungen:

```
content/metawerk/ausgaben/A1.md
---
id: MWA-A1
nummer: 1
ts: 2026-12-20T…
actor: Markus
vorgaenger: null
anlass: <warum es diese Ausgabe gibt>
bestimmungen:
  - BST-antwortfaehigkeit-ohne-intentionalitaet@v1
  - BST-schattenlicht-prinzip-und-weltfaltung@v1
  - BST-vierfache-abgrenzung-und-epistemologische-wendung-gegenueber@v1
resonanzen: [RST-…, RST-…, RST-…]
impulse:    [IMP-…, IMP-…, IMP-…]
grundlage_korpus:
  commit: <sha>
  kuratiert: <N>
content_hash: …
audit_trail:
  - event: created
    ts: …
    actor: Markus
---

# Zur ersten Ausgabe

<Vorwort — menschlich geschrieben>
```

**Warum eine Markdown-Datei und keine JSON-Liste.** Sie fällt unter denselben
append-only-Validator wie alles in `content/metawerk/`, sie wird vom
Deploy-Hook ohnehin erfasst, und sie trägt **Prosa**. Das ist der eigentliche
Punkt: eine Ausgabe ist in diesem Werk kein Zeitstempel, sondern ein Akt mit
einem Grund — wie ein Vorwort zur zweiten Auflage. Automatisch erzeugte
Ausgaben wären Buchhaltung. Eine Ausgabe, die sagt, *warum* sie nötig wurde,
ist selbst Teil des Werks.

**Warum `grundlage_korpus`.** Das Metawerk läuft nicht parallel zum
Grundwerk, sondern nachgelagert: es wird aus dem kuratierten Korpus gespeist,
der aus Lesern des Grundwerks entsteht. Eine Ausgabe ist damit immer auch der
Abdruck eines Korpus-Zustands. Ohne diese zwei Felder ist die Differenz
zwischen zwei Ausgaben später nicht deutbar — man sieht, dass sich ein Text
geändert hat, aber nicht, ob das Denken weiterging oder bloß mehr Material da
war.

### Regeln, die der Validator erzwingen soll

1. **Eine Ausgabe wird nie geändert.** Eine Korrektur ist A(N+1). Dieselbe
   Regel wie für Bestimmungen, derselbe `validate --base`-Mechanismus.
2. **Nur `geprueft`/`aufgenommen` darf gelistet werden.** Damit ist jede
   Ausgabe konstruktionsbedingt lesbar, und die Regel liegt auf derselben
   Linie wie `PUBLISH_STATUSES` der Seite — an zwei Stellen geprüft, von
   beiden Seiten.
3. **Jede gelistete ID muss existieren** und die Fassung muss es geben
   (`BST-<slug>@v<N>` → `bestimmungen/<slug>/v<N>.md`).
4. **Die Ausgaben-Kette ist lückenlos**, keine Ausgabe verschwindet, `nummer`
   fortlaufend, `vorgaenger` = A(N−1).
5. **Keine zwei Fassungen desselben slug** in einer Ausgabe. Ein Werkstand
   enthält von jeder Bestimmung genau eine.

### Was „Zurückdrehen" dann heißt

Nicht: eine Fassung löschen und den alten Zustand herstellen. Sondern:
A(N+1) veröffentlichen, die auf die ältere Fassung zeigt, mit einem `anlass`,
der sagt warum.

Die Rücknahme wird dadurch **sichtbar statt rückgängig**. Das ist kein
Umweg um die Append-only-Regel, es ist dieselbe Haltung, die das Begriffsnetz
trägt (Anlagerung, nie Überschreiben) und die hinter dem fehlenden Status
`final` steht. Ein echtes Zurückdrehen würde dem Werk seine eigene Geschichte
nehmen — und gerade die Geschichte ist hier der Gegenstand.

Wer die Datei dennoch aus dem Repo entfernen will, kann das; git hält sie.
Aber der Validator wird es melden, und das ist richtig so.

---

## 3. Was die Seite daraus machen kann

Der Zusatz im Konsumenten-Repo ist klein, weil die Fassungs-Logik dort schon
steht (`contentIndex` gruppiert bereits je `slug` und kennt `versions`):

- `/ausgaben/` — die Ausgaben, neueste zuerst, jede mit ihrem `anlass`
- `/ausgaben/<A>/` — das Werk in diesem Stand, zusammenhängend lesbar
- ein Hinweis auf `/bestimmungen/<slug>/v/<N>/`, in welchen Ausgaben diese
  Fassung stand

Der Deploy-Hook erfasst `content/metawerk/**` schon, Ausgaben also mit.

---

## 4. Differenz zwischen Ausgaben — ehrlich eingeordnet

Was aus zwei Manifesten **mechanisch** folgt, ist sauber ableitbar und drei
Ereignistypen lang:

| Ereignis | Erkennung |
|---|---|
| Text fortgeschrieben | gleicher slug, `version` weitergerückt |
| Bestimmung neu | slug erschien |
| Rücknahme | `version` zurückgesetzt |

Dazu die Abdeckungs-Differenz pro Spannung und die Veränderung von
`grundlage_korpus.kuratiert`. Das ist eine gute Leseansicht und kostet fast
nichts, weil beide Manifeste reine Zeiger sind.

Was daraus **nicht** folgt, ist eine Erkenntnis. Eine Differenz sagt, dass
sich Wörter geändert haben. Dass darin ein Gedanke liegt, ist dieselbe
menschliche Entscheidung wie überall sonst in diesem System. Die
Erkenntnis-Pipeline des Korpus könnte eine Differenz später als Eingabe
nehmen — das ist eine eigene Phase, und sie ist erst sinnvoll, wenn es zwei
Ausgaben gibt, an denen man es überhaupt ausprobieren kann.

---

## 5. Reihenfolge und die Schwelle für A1

1. **Ausgaben-Schema + Validator-Regeln** in diesem Repo — und zwar
   **bevor** A1 existiert. Sonst wird die erste Ausgabe rückwirkend
   konstruiert und behauptet einen Stand, den nie jemand so erklärt hat.
2. **A1 erklären.** Das ist ein Autoren-Akt, kein Build-Schritt: `anlass`
   und Vorwort schreibst du.
3. **Routen auf der Seite** (`/ausgaben/`, `/ausgaben/<A>/`).
4. **Differenz-Ansicht**, sobald A2 existiert.
5. Differenz → Erkenntnis, nur wenn 4 gezeigt hat, dass da etwas ist.

**Die Schwelle ist erreicht.** Mein früherer Vorschlag war: A1, wenn drei der
fünf Spannungen durch *geprüfte* Texte abgedeckt sind. Stand 12.12.2026 sind
drei Bestimmungen `geprueft` —
`antwortfaehigkeit-ohne-intentionalitaet@v1`,
`schattenlicht-prinzip-und-weltfaltung@v1`,
`vierfache-abgrenzung-und-epistemologische-wendung-gegenueber@v1` — und sie
bewegen sich in den Spannungen 1, 2, 3 und (sekundär) 5. Dazu drei geprüfte
Resonanzen. Offen ist allein Spannung 4 (`resonanzimperativ-kritik`); ihr
Entwurf liegt in PR #171, ein weiterer in #160.

Ob A1 auf vier oder auf fünf abgedeckte Spannungen wartet, ist deine
Entscheidung. Für vier spricht, dass eine erste Ausgabe nicht vollständig
sein muss — das Werk ist nie vollendet, und eine Ausgabe, die eine Spannung
offen ausweist, sagt etwas Wahres. Für fünf spricht, dass eine erste Ausgabe
den Bogen zeigen sollte, den das Werk schlägt.

---

## 6. Grenzen

**Eine Ausgabe macht keinen Text besser.** Sie bündelt, was geprüft ist. Der
Engpass bleibt die Prüfung: am 12.12.2026 warten drei Einträge
(`RST-20261211-C2D9D0`, `BST-schattenlicht…@v2`,
`BST-vierfache-abgrenzung…@v2`), und zwei PRs sind offen. Eine Ausgabe, die
heute erklärt würde, listet die geprüften v1-Fassungen, nicht die wartenden
v2 — was richtig ist, aber heißt: die Ausgaben-Infrastruktur beschleunigt
nichts.

**Die Differenz ist nur so tief wie die Granularität.** Das Manifest zeigt
auf Fassungen, nicht auf Absätze. „Was hat sich geändert" heißt auf dieser
Ebene „welche Fassung steht jetzt da" — der Textvergleich selbst liegt
darunter und ist git bzw. eine eigene Ansicht.

**Zwei Repos, eine Regel.** Die Status-Regel
(`geprueft`/`aufgenommen` sind lesbar) steht künftig an drei Stellen: im
Validator hier, in `PUBLISH_STATUSES` dort, und in der Ausgaben-Regel 2. Das
ist Redundanz mit Absicht — aber sie kann driften. Wer sie ändert, muss beide
Repos anfassen, und das sollte im Validator als Kommentar stehen, nicht nur
hier.
