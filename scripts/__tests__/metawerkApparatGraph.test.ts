/**
 * Ableitungsgraph (S3): Ordnung, Kreise, Tiefe, unbegründete Prämissen.
 */
import { describe, expect, it } from "vitest";
import {
  baueAbleitungsgraph,
  graphAusDateien,
  graphJson,
  type GraphEingabe,
} from "../metawerk/apparat/graph";
import { loadApparat } from "../metawerk/apparat/store";

function kette(): GraphEingabe {
  return {
    thesen: [
      { ref: "THS-b@v1", art: "folgerung", status: "raw", label: "B" },
      { ref: "THS-g@v1", art: "grundsatz", status: "raw", label: "Grundsatz" },
      { ref: "THS-a@v1", art: "folgerung", status: "raw", label: "A" },
    ],
    definitionen: [
      { ref: "DEF-vernunft@v1", status: "raw", label: "Antwort", termini: ["DEF-resonanz@v1"] },
      { ref: "DEF-resonanz@v1", status: "raw", label: "Grundmodus", termini: [] },
    ],
    argumente: [
      {
        ref: "ARG-zwei@v1",
        status: "raw",
        label: "von A nach B",
        schlussform: "deduktiv",
        praemissen: ["THS-a@v1"],
        folgerung: "THS-b@v1",
      },
      {
        ref: "ARG-eins@v1",
        status: "raw",
        label: "vom Grundsatz nach A",
        schlussform: "deduktiv",
        praemissen: ["THS-g@v1"],
        folgerung: "THS-a@v1",
      },
    ],
    quellen: [{ id: "QLL-werk-x", status: "raw", label: "Stelle" }],
    einwaende: [{ id: "EIN-gegen", status: "raw", label: "Einwand", ziel: "ARG-eins@v1" }],
    offen: [{ id: "OPP-frage", status: "raw", label: "Offen?", thesen: ["THS-b@v1"] }],
  };
}

describe("Ableitungsgraph", () => {
  it("ordnet Knoten und Kanten unabhängig von der Eingabe und misst die Tiefe", () => {
    const a = baueAbleitungsgraph(kette());
    const gedreht = kette();
    gedreht.thesen.reverse();
    gedreht.argumente.reverse();
    gedreht.definitionen.reverse();
    const b = baueAbleitungsgraph(gedreht);
    expect(graphJson(a)).toBe(graphJson(b));
    expect(a.art).toBe("ableitungsgraph");
    expect(a.fassung).toBe(1);
    expect(a.zyklen).toEqual([]);
    expect(a.unbegruendetePraemissen).toEqual([]);
    const tiefe = (id: string) => a.tiefen.find(t => t.id === id);
    expect(tiefe("THS-g@v1")).toMatchObject({ tiefe: 0, zyklus: false, reichweite: 0 });
    expect(tiefe("THS-a@v1")).toMatchObject({ tiefe: 1, haengtAbVon: ["THS-g@v1"] });
    expect(tiefe("THS-b@v1")).toMatchObject({ tiefe: 2, reichweite: 2 });
    expect(tiefe("ARG-eins@v1")?.tiefe).toBe(1);
    expect(tiefe("ARG-zwei@v1")?.tiefe).toBe(2);
    expect(tiefe("DEF-resonanz@v1")?.tiefe).toBe(0);
    expect(tiefe("DEF-vernunft@v1")).toMatchObject({
      tiefe: 1,
      haengtAbVon: ["DEF-resonanz@v1"],
    });
    expect(a.kanten).toContainEqual({
      von: "THS-g@v1",
      nach: "ARG-eins@v1",
      art: "praemisse",
    });
    expect(a.kanten).toContainEqual({
      von: "ARG-eins@v1",
      nach: "THS-a@v1",
      art: "folgerung",
    });
    expect(a.kanten).toContainEqual({
      von: "DEF-vernunft@v1",
      nach: "DEF-resonanz@v1",
      art: "definitionsabhaengigkeit",
    });
    expect(a.kanten).toContainEqual({ von: "EIN-gegen", nach: "ARG-eins@v1", art: "einwand" });
    expect(a.kanten).toContainEqual({ von: "OPP-frage", nach: "THS-b@v1", art: "offen" });
    expect(a.knoten.map(k => k.art).sort()).toEqual(
      ["argument", "argument", "definition", "definition", "einwand", "offen", "quelle", "these", "these", "these"].sort()
    );
  });

  it("nennt den Kreis und lässt verworfene Kanten aus", () => {
    const g = baueAbleitungsgraph({
      thesen: [
        { ref: "THS-alpha@v1", art: "these", status: "raw", label: "Alpha" },
        { ref: "THS-beta@v1", art: "these", status: "raw", label: "Beta" },
      ],
      definitionen: [],
      argumente: [
        {
          ref: "ARG-zwei@v1",
          status: "raw",
          label: "zurück",
          schlussform: "deduktiv",
          praemissen: ["THS-beta@v1"],
          folgerung: "THS-alpha@v1",
        },
        {
          ref: "ARG-eins@v1",
          status: "verworfen",
          label: "hin",
          schlussform: "deduktiv",
          praemissen: ["THS-alpha@v1"],
          folgerung: "THS-beta@v1",
        },
        {
          ref: "ARG-drei@v1",
          status: "raw",
          label: "hin, trägt",
          schlussform: "deduktiv",
          praemissen: ["THS-alpha@v1"],
          folgerung: "THS-beta@v1",
        },
      ],
      quellen: [],
      einwaende: [],
      offen: [],
    });
    expect(g.zyklen).toEqual([
      {
        art: "ableitung",
        kette: ["THS-alpha@v1", "THS-beta@v1", "THS-alpha@v1"],
        argumente: ["ARG-drei@v1", "ARG-zwei@v1"],
      },
    ]);
    expect(g.kanten.some(k => k.von === "ARG-eins@v1" || k.nach === "ARG-eins@v1")).toBe(false);
    expect(g.tiefen.find(t => t.id === "THS-alpha@v1")).toMatchObject({ tiefe: null, zyklus: true });
    const verworfen = g.knoten.find(k => k.id === "ARG-eins@v1");
    expect(verworfen?.traegt).toBe(false);
  });

  it("liest den Pilot: ein Argument, fünf unbegründete Prämissen, kein Kreis", () => {
    const g = graphAusDateien(loadApparat().dateien);
    expect(g.zyklen).toEqual([]);
    expect(g.knoten.filter(k => k.art === "argument").map(k => k.id)).toEqual([
      "ARG-vierfache-abgrenzung-rosa@v1",
    ]);
    expect(g.unbegruendetePraemissen).toHaveLength(5);
    expect(g.kanten.filter(k => k.art === "praemisse")).toHaveLength(5);
    expect(g.kanten.filter(k => k.art === "folgerung")).toHaveLength(1);
    expect(g.knoten.some(k => k.art === "offen")).toBe(true);
    expect(g.knoten.some(k => k.art === "quelle")).toBe(true);
  });
});
