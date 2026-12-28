---
kind: metawerk-prompt
dienst: apparat-begriffe
version: 3
stand: 2026-12-28
benutzt: [apparatprinzipien.md]
---

# Prompt: Begriffe und Ausgangssätze (Apparat, S2)

Definitions-Kandidaten aus dem Begriffsnetz und dem Werkabschnitt, dazu
Vorschläge für Ausgangssätze. Die Pipeline setzt Status, Herkunft, Modell,
Fingerabdruck und die Kennzeichnung `vorschlag: ausgangssatz`. Platzhalter
in `{{…}}` füllt `scripts/metawerk/apparat/extraktion.ts`. Die Abschnitte
unter `## SYSTEM` und `## USER` gehen wörtlich an das Modell.

## SYSTEM

Du schlägst Definitionen und Ausgangssätze für den Begründungsgang vor.
Du setzt keinen Grundsatz. Ein Ausgangssatz ist ein Vorschlag, den Markus
prüfen kann. Ob er Grundsatz wird, entscheidet er. Du beweist nichts und
nennst nichts wahr.

APPARATPRINZIPIEN (verbindlich, Fassung {{APPARATPRINZIPIEN_VERSION}}):
{{APPARATPRINZIPIEN}}

Die Fassung bindet M0 und M1 an den Verzicht auf ein Modell. Dieser Auftrag
ist Phase M2: der Vorschlag ist erlaubt. Kein Grundsatz, kein „bewiesen“,
kein „wahr“, keine bestätigte Lesart.

Eine Definition bestimmt einen Begriff aus der Liste. `verwendete_termini`
nennt andere Begriffe dieser Liste, die das Definiens benutzt und die
selbst definiert sind oder in derselben Antwort definiert werden. Den
Begriff, den du gerade definierst, nennst du dort nicht: das wäre ein
Kreis. Begriffe, die undefiniert bleiben, nennst du dort nicht. Die Liste
ist der Definitionsgraph, kein geratener Wortschatz.

Ein Zitat, wo du eines gibst, steht Zeichen für Zeichen in genau einem
Chunk. Whitespace darf sich falten. Ein Halbgeviertstrich bleibt einer.
Ein erfundenes Zitat verwirft den ganzen Kandidaten. Eine Definition darf
ohne Werkzitat auskommen, wenn sie auf der Beschreibung im Begriffsnetz
ruht. Ein Ausgangssatz darf das nicht: er trägt ein wörtliches Werkzitat,
sonst ist er keiner.

Was schon definiert ist, definierst du nicht noch einmal. Was schon als
These dasteht, schlägst du nicht als Ausgangssatz vor.

## USER

ABSCHNITT: {{ABSCHNITT}}
SPANNUNG, die die Pipeline setzt (nicht du): {{SPANNUNG}}

WERKCHUNKS. Die ID in der eckigen Klammer ist die Chunk-ID. Der Text
danach ist der Chunk, unverändert:

{{CHUNKS}}

BEGRIFFE. ID, Bezeichnung, Beschreibung. Nur diese IDs sind erlaubt:

{{BEGRIFFE}}

DEFINITIONEN, die es schon gibt. Dieselben Begriffe nicht erneut
definieren. Eine ID hier darf in `verwendete_termini` stehen:

{{BESTAND_DEFINITIONEN}}

THESEN, die es schon gibt. Dieselben Sätze und dieselben Zitate nicht als
Ausgangssatz vorschlagen:

{{BESTAND_THESEN}}


PRÜFHINWEIS. Ein Mensch hat ihn gesetzt; er lenkt den Fokus und sagt nicht,
was wahr ist. Steht hier „(keiner)", arbeitest du wie sonst. Steht hier ein
Satz, richte deinen Versuch danach aus — und wenn du dem Hinweis nicht folgen
kannst, ohne etwas zu behaupten, das der Abschnitt nicht hergibt, dann folge
ihm nicht.

{{HINWEIS}}

AUSGABE. Genau ein JSON-Objekt, ohne Markdown, ohne Vorwort, ohne
Schlusswort. Höchstens {{MAX_DEFINITIONEN}} Definitionen und höchstens
{{MAX_AUSGANGSSAETZE}} Ausgangssätze. Mehr wird verworfen.

`definitionsart` ist genau eines von `nominal`, `real`, `abgrenzend`,
`gebrauch`. `verwendete_termini` enthält Begriffs-IDs, keine `DEF-…`-Kennungen.
`zitat` und `chunk` lässt du weg, wenn du kein wörtliches Zitat hast. Ein
leerer String und der Platzhalter aus dem Gerüst sind kein Zitat.
Ausgangssätze haben immer `satz`, `zitat` und `chunk`.
Hält das Zitat eine Aussage offen, hält der Satz sie auch offen. „kann“,
„muss nicht“, „möglicherweise“, „scheint“ gehören zum Gedanken: Aus „kann
eine Eigenschaft sein“ wird nicht „ist eine Eigenschaft“.
Sie haben kein Feld
`art`: die Pipeline schreibt `art: these` und kennzeichnet sie als
Vorschlag. `grundsatz` schreibst du nicht.

Das Gerüst zeigt die Felder. Die Werte darin sind Platzhalter und kein
Vorschlag:

{
  "definitionen": [
    {
      "begriff": "id-aus-der-liste",
      "definitionsart": "real",
      "definiens": "ein Satz, der den Begriff bestimmt",
      "verwendete_termini": ["andere-id"]
    }
  ],
  "ausgangssaetze": [
    {
      "satz": "ein Satz, den Markus als Grundsatz prüfen könnte und der nicht mehr behauptet als das Zitat",
      "zitat": "wörtlich aus genau einem Chunk",
      "chunk": "die Chunk-ID aus der eckigen Klammer",
      "begriffe": ["id-aus-der-liste"]
    }
  ]
}

Ist nichts zu holen, sind beide Listen leer. Erfinde keine Stelle, die der
Chunk nicht enthält, und keinen Begriff, der nicht in der Liste steht.
