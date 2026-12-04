import { describe, expect, it } from "vitest";
import { PUBLISH_SCORE_MIN, evalPublishBatch } from "../lib/insightEval.js";
import { autoKernsaetzeToPublish } from "../lib/insightRegen.js";

const source = "Die Grenze des Sprungs wird erst sichtbar, wenn das Lassen den Griff ablöst und die Gestalt bleibt.";

function item(id: string, text: string, sourceText = source) {
  return { id, text, sourceText };
}

describe("Veröffentlichungs-Eval", () => {
  it("besteht Leerformel, Dublette, Quelltreue und Stimme", () => {
    const result = evalPublishBatch([
      item("a", "Die Grenze wird erst im Sprung sichtbar."),
      item("b", "Das Lassen löst den Griff ab, und die Gestalt bleibt."),
    ]);
    expect(result.pass).toBe(true);
    expect(result.score).toBe(1);
    expect(result.failures).toEqual([]);
  });

  it("liegt unter der Schwelle, wenn Leerformel, Dublette, Quelle oder Stimme reißen", () => {
    const result = evalPublishBatch([
      item("leer", "Es ist wichtig, dass es bleibt."),
      item("dublette", "Die Grenze wird erst im Sprung sichtbar, wenn die Grenze im Sprung bleibt."),
      item("dublette-2", "Die Grenze wird erst im Sprung sichtbar, wenn die Grenze im Sprung bleibt."),
      item("quelle", "Die Raumfaltung trägt eine ganz andere Melodie aus Wolken."),
      item("stimme", "Markus schreibt diesen Satz zu Ende."),
    ]);
    expect(result.score).toBeLessThan(PUBLISH_SCORE_MIN);
    expect(result.pass).toBe(false);
    const byId = new Map(result.failures.map(f => [f.id, f.checks]));
    expect(byId.get("leer")).toContain("leerformel");
    expect(byId.get("dublette")).toContain("dublette");
    expect(byId.get("quelle")).toContain("quelle");
    expect(byId.get("stimme")).toContain("stimme");
  });

  it("blockiert die automatische Veröffentlichung unter der Schwelle und lässt Zurückgenommenes draußen", () => {
    const good = {
      id: "ERK-GUT",
      answerId: "G",
      questionSourceId: "Q",
      kernsatz: "Die Grenze wird erst im Sprung sichtbar.",
      conceptAnchor: "freiheit",
      distinctness: 0.3,
      distilledAt: "2026-11-11T16:00:00.000Z",
    };
    const bad = { ...good, id: "ERK-SCHLECHT", answerId: "S", kernsatz: "Es ist wichtig, dass es bleibt." };
    const held = { ...good, id: "ERK-WEG", answerId: "W" };
    expect(autoKernsaetzeToPublish({
      drafts: [good, bad],
      existing: [],
      withdrawnAnswerIds: [],
      sourceByAnswerId: new Map([["G", source], ["S", source]]),
    })).toEqual([]);
    expect(autoKernsaetzeToPublish({
      drafts: [good, held],
      existing: [],
      withdrawnAnswerIds: ["W"],
      sourceByAnswerId: new Map([["G", source], ["W", source]]),
    }).map(e => e.id)).toEqual(["ERK-GUT"]);
  });
});
