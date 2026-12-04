import { describe, expect, it } from "vitest";
import { fillTemplate, parseModelOutput } from "../metawerk/lib/output";

describe("Marker-Ausgabe", () => {
  it("liest alle Abschnitte", () => {
    const p = parseModelOutput("=== TITEL ===\nWas antwortet\n=== VORBEMERKUNG ===\nv\n=== TEXT ===\nA\n\nB\n=== SPANNUNGEN ===\na, b\n=== ANKER ===\n- werk:x\n`begriff:y`\n=== OFFENE_FRAGEN ===\nkeine\n", ["TITEL", "TEXT"]);
    expect(p.titel).toBe("Was antwortet");
    expect(p.text).toBe("A\n\nB");
    expect(p.spannungen).toEqual(["a", "b"]);
    expect(p.anker).toEqual(["werk:x", "begriff:y"]);
    expect(p.offeneFragen).toEqual([]);
    expect(p.fehlend).toEqual([]);
  });
  it("meldet fehlende Abschnitte", () => {
    expect(parseModelOutput("nur Prosa").fehlend).toContain("TEXT");
  });
  it("Vorlage: offene Platzhalter werden gemeldet", () => {
    expect(fillTemplate("{{A}} {{B}}", { A: 1 }).offen).toEqual(["B"]);
  });
});
