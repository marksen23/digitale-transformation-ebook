import path from "node:path";
import { describe, expect, it } from "vitest";
import { fillTemplate, parseModelOutput } from "../metawerk/lib/output";
import type { ParsedOutput } from "../metawerk/lib/output";
import { loadSpec } from "../metawerk/lib/spec";
import { ergaenzeSpannungsanker } from "../metawerk/lib/pipeline";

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

describe("ergaenzeSpannungsanker", () => {
  it("setzt den ersten erlaubten Pflichtanker, wenn eine Spannung ohne Anker genannt ist", () => {
    const spec = loadSpec(path.resolve(__dirname, "../.."));
    const parsed: ParsedOutput = {
      titel: "",
      vorbemerkung: "",
      text: "",
      spannungen: ["antwortfaehigkeit-ohne-intentionalitaet"],
      anker: ["werk:df2f03586995", "begriff:denken"],
      offeneFragen: [],
      fehlend: [],
    };
    const erlaubt = [
      "werk:df2f03586995",
      "begriff:denken",
      "begriff:antwort",
      "werk:25a90f5be128",
    ];
    const added = ergaenzeSpannungsanker(parsed, erlaubt, spec);
    expect(added.length).toBe(1);
    expect(parsed.anker).toContain(added[0]);
    expect(["begriff:antwort", "werk:25a90f5be128"].some(a => parsed.anker.includes(a))).toBe(true);
  });
  it("überschreitet mit maxAnker die Genealogie-Grenze nie (Anker weicht, den keine Spannung braucht)", () => {
    const spec = loadSpec(path.resolve(__dirname, "../.."));
    const parsed: ParsedOutput = {
      titel: "", vorbemerkung: "", text: "",
      spannungen: ["antwortfaehigkeit-ohne-intentionalitaet"],
      anker: ["werk:df2f03586995", "begriff:denken", "begriff:welt"],
      offeneFragen: [], fehlend: [],
    };
    const erlaubt = ["werk:df2f03586995", "begriff:denken", "begriff:welt", "begriff:antwort", "werk:25a90f5be128"];
    const added = ergaenzeSpannungsanker(parsed, erlaubt, spec, 3);
    expect(added.length).toBe(1);
    expect(parsed.anker.length).toBe(3);
    expect(parsed.anker).toContain(added[0]);
  });
});
