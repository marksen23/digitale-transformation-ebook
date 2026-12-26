/** @vitest-environment happy-dom */
/**
 * Die öffentliche Ansicht. Leer, solange nichts aufgenommen ist.
 * Mit Fixture: Karte, Badge, Einwand, Stelle, offener Punkt.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BegruendungsgangAnsicht } from "@/pages/BegruendungsgangPage";
import { parseBegruendungsgang, type Begruendungsgang } from "@/lib/begruendungsgang";
import { C_LIGHT } from "@/lib/theme";

function ansicht(doc: Begruendungsgang) {
  return render(<BegruendungsgangAnsicht doc={doc} c={C_LIGHT} />);
}

describe("Begründungsgang, leer", () => {
  it("zeigt einen ruhigen Leerzustand ohne Fehler und ohne Pilot", () => {
    ansicht(parseBegruendungsgang({
      art: "begruendungsgang",
      fassung: 1,
      hinweis: "Formale Prüfungen sind gültig relativ zu Prämissen.",
      anzahl: 0,
      thesen: [],
      definitionen: [],
      argumente: [],
      quellen: [],
      einwaende: [],
      erwiderungen: [],
      befunde: [],
      offen: [],
    }));
    expect(screen.getByRole("status").textContent).toMatch(/kein Satz aufgenommen/);
    expect(screen.queryByText(/Fehler/)).toBeNull();
    expect(screen.queryByText(/bewiesen/i)).toBeNull();
    expect(screen.queryByText(/Rosa versteht/)).toBeNull();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});

describe("Begründungsgang, Fixture", () => {
  it("rendert Karte, Badge, Einwand, Literaturstelle und offenen Punkt", () => {
    const doc = parseBegruendungsgang({
      art: "begruendungsgang",
      fassung: 1,
      hinweis: "Formale Prüfungen sind gültig relativ zu Prämissen.",
      thesen: [
        { id: "THS-g@v1", status: "aufgenommen", art: "grundsatz", satz: "Ein Grundsatz trägt nur, wenn ein Mensch ihn setzt.", zitat: "Ein Grundsatz trägt nur, wenn ein Mensch ihn setzt.", spannungen: [] },
        { id: "THS-p@v1", status: "aufgenommen", art: "these", satz: "Eine Prämisse dieses Gangs ist aufgenommen und öffentlich.", zitat: "Eine Prämisse dieses Gangs ist aufgenommen und öffentlich.", spannungen: [] },
        { id: "THS-f@v1", status: "aufgenommen", art: "folgerung", satz: "Die Folgerung bleibt gültig relativ zu den Prämissen.", zitat: "Die Folgerung bleibt gültig relativ zu den Prämissen.", spannungen: [] },
        { id: "THS-raw@v1", status: "raw", art: "these", satz: "RAW-SATZ-MARKER-BLEIBT-DRAUSSEN-AUF-DER-SEITE", zitat: "", spannungen: [] },
      ],
      argumente: [
        {
          id: "ARG-gang@v1",
          status: "aufgenommen",
          schlussform: "deduktiv",
          praemissen: ["THS-g@v1", "THS-p@v1"],
          folgerung: "THS-f@v1",
          karte: "Der öffentliche Gang trägt die aufgenommenen Sätze dieses Fixtures.",
          spannungen: [],
          einwaende: ["EIN-stahl"],
          befunde: ["PRF-gueltig"],
          formalisierung: { notation: "aussagenlogik", lesart: "P und P folgt Q, also Q.", lesart_bestaetigt_von: "Markus Oehring" },
        },
      ],
      quellen: [
        {
          id: "QLL-beleg",
          status: "aufgenommen",
          typ: "literatur",
          titel: "Ein geprüfter Beleg",
          jahr: 2016,
          stelle: { angabe: "S. 48", bestaetigt_von: "Markus Oehring" },
          nachweis: "Hartmut Rosa, ein geprüfter Beleg, Stelle bestätigt.",
        },
      ],
      einwaende: [
        {
          id: "EIN-stahl",
          status: "aufgenommen",
          art: "gegen-schluss",
          rolle: "gegenposition",
          steelman: "Der Schluss könnte die Prämissen nur neu ordnen.",
          ziel: "ARG-gang@v1",
        },
      ],
      befunde: [
        {
          id: "PRF-gueltig",
          status: "aufgenommen",
          pruefart: "formale-gueltigkeit",
          ergebnis: "gueltig-relativ-zu-praemissen",
          reproduzierbar: true,
          ziel: "ARG-gang@v1",
          rahmen: "gültig relativ zu Prämissen",
          kennzeichnung: "gültig relativ zu Prämissen",
          z3: { lesart: "bestaetigt", notation: "aussagenlogik", hinweis: "Unerfüllbar ist die Verbindung.", formeln: { praemissen: ["P", "P → Q"], folgerung: "Q" } },
        },
      ],
      offen: [
        {
          id: "OPP-offen",
          status: "aufgenommen",
          frage: "Wie stehen Gestaltbarkeit und Unverfügbarkeit, wenn der Gang aufgenommen ist?",
          thesen: ["THS-f@v1"],
          spannungen: [],
        },
      ],
    });

    ansicht(doc);

    expect(screen.getByRole("heading", { level: 2, name: "Argumente" })).toBeTruthy();
    expect(screen.getAllByText("deduktiv").length).toBeGreaterThan(0);
    expect(screen.getByText("Eine Prämisse dieses Gangs ist aufgenommen und öffentlich.")).toBeTruthy();
    expect(screen.getAllByText("Ein Grundsatz trägt nur, wenn ein Mensch ihn setzt.").length).toBeGreaterThan(0);
    expect(screen.getByText("Die Folgerung bleibt gültig relativ zu den Prämissen.")).toBeTruthy();
    expect(screen.getByText("gültig relativ zu Prämissen")).toBeTruthy();
    expect(screen.getByText("Der Schluss könnte die Prämissen nur neu ordnen.")).toBeTruthy();
    expect(screen.getByText(/S\. 48/)).toBeTruthy();
    expect(screen.getByText(/Ein geprüfter Beleg/)).toBeTruthy();
    expect(screen.getByText(/Gestaltbarkeit und Unverfügbarkeit/)).toBeTruthy();
    expect(screen.queryByText(/RAW-SATZ-MARKER/)).toBeNull();
    expect(screen.queryByText(/bewiesen/i)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
describe("Begründungsgang, Beleg am Satz", () => {
  /**
   * Veröffentlicht heißt nicht sichtbar (CLAUDE.md #26). Die bestätigten
   * Werkstellen standen im Artefakt, und die Seite nannte sie nur in einer
   * eigenen Liste — kein Satz sagte, auf welcher Stelle er ruht.
   */
  const mitBeleg = (quelleAufgenommen: boolean) =>
    parseBegruendungsgang({
      art: "begruendungsgang",
      fassung: 1,
      hinweis: "Formale Prüfungen sind gültig relativ zu Prämissen.",
      thesen: [
        { id: "THS-b@v1", status: "aufgenommen", art: "these", satz: "Ein Satz, der auf einer Werkstelle ruht.", zitat: "Ein Satz, der auf einer Werkstelle ruht.", spannungen: [], ...(quelleAufgenommen ? { quelle: "QLL-werk-x-bestaetigt" } : {}) },
        { id: "THS-ff@v1", status: "aufgenommen", art: "folgerung", satz: "Die Folgerung ruht auf nichts Belegtem.", zitat: "Die Folgerung ruht auf nichts Belegtem.", spannungen: [] },
      ],
      argumente: [
        { id: "ARG-b@v1", status: "aufgenommen", schlussform: "deduktiv", praemissen: ["THS-b@v1"], folgerung: "THS-ff@v1", karte: "Ein Gang mit einem belegten Satz.", spannungen: [], einwaende: [], befunde: [] },
      ],
      quellen: quelleAufgenommen
        ? [
            {
              id: "QLL-werk-x-bestaetigt",
              status: "aufgenommen",
              typ: "werk",
              werk_anker: "werk:x",
              stelle: { angabe: "Teil V, Resonanzvernunft, Chunk x", bestaetigt_von: "Markus" },
              nachweis: "Werkstelle, Zitat wörtlich im Chunk.",
            },
          ]
        : [],
      definitionen: [],
      einwaende: [],
      erwiderungen: [],
      befunde: [],
      offen: [],
    });

  it("nennt die bestätigte Stelle an der Prämisse, die auf ihr ruht", () => {
    ansicht(mitBeleg(true));
    expect(screen.getByText(/Beleg: Teil V, Resonanzvernunft, Chunk x, bestätigt von Markus\./)).toBeTruthy();
    // Eine Werkstelle ist keine Literaturstelle und steht im eigenen Abschnitt.
    expect(screen.getByRole("heading", { level: 2, name: "Weitere bestätigte Stellen" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: "Literaturstellen" })).toBeNull();
  });

  it("behauptet keine Herkunft, wenn die Stelle nicht öffentlich ist", () => {
    ansicht(mitBeleg(false));
    expect(screen.getByText("Ein Satz, der auf einer Werkstelle ruht.")).toBeTruthy();
    expect(screen.queryByText(/Beleg:/)).toBeNull();
  });
});
