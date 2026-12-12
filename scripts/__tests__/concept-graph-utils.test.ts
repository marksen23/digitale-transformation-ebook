import { describe, it, expect } from "vitest";
import { analyseGraph, buildAdjacency, findComponents, pairKey, type TaggedEdge } from "../lib/concept-graph-utils.js";

const e = (source: string, target: string, layer = "EDGES"): TaggedEdge => ({ source, target, layer });

describe("pairKey", () => {
  it("ist richtungsunabhängig", () => {
    expect(pairKey("a", "b")).toBe(pairKey("b", "a"));
  });
  it("unterscheidet verschiedene Paare", () => {
    expect(pairKey("a", "b")).not.toBe(pairKey("a", "c"));
  });
});

describe("buildAdjacency", () => {
  it("trägt jede Kante in beide Richtungen ein", () => {
    const adj = buildAdjacency(["a", "b"], [e("a", "b")]);
    expect(adj.get("a")).toEqual(new Set(["b"]));
    expect(adj.get("b")).toEqual(new Set(["a"]));
  });
  it("überspringt Kanten auf unbekannte Knoten, statt sie anzulegen", () => {
    const adj = buildAdjacency(["a"], [e("a", "ghost")]);
    expect(adj.has("ghost")).toBe(false);
    expect(adj.get("a")).toEqual(new Set(["ghost"]));
  });
});

describe("findComponents", () => {
  it("findet eine Komponente im verbundenen Netz", () => {
    const comps = findComponents(buildAdjacency(["a", "b", "c"], [e("a", "b"), e("b", "c")]));
    expect(comps).toHaveLength(1);
    expect(comps[0].size).toBe(3);
  });
  it("trennt zwei Inseln und sortiert die größere nach vorn", () => {
    const comps = findComponents(buildAdjacency(["a", "b", "c", "d", "e"], [e("a", "b"), e("c", "d"), e("d", "e")]));
    expect(comps.map(c => c.size)).toEqual([3, 2]);
    expect(comps[0].nodeIds).toEqual(["c", "d", "e"]);
  });
  it("ist stabil sortiert bei gleich großen Komponenten", () => {
    const adj = buildAdjacency(["x", "y", "a", "b"], [e("x", "y"), e("a", "b")]);
    expect(findComponents(adj).map(c => c.nodeIds[0])).toEqual(["a", "x"]);
  });
});

describe("analyseGraph — sauberes Netz", () => {
  it("meldet ok ohne Befunde", () => {
    const r = analyseGraph(["a", "b", "c"], [e("a", "b"), e("b", "c")]);
    expect(r.status).toBe("ok");
    expect(r.issues).toHaveLength(0);
    expect(r.totals.unreachableFromMain).toBe(0);
  });
});

describe("analyseGraph — Alarme", () => {
  it("erkennt eine Kante auf einen unbekannten Knoten", () => {
    const r = analyseGraph(["a"], [e("a", "ghost")]);
    expect(r.status).toBe("alarm");
    expect(r.totals.danglingEdges).toBe(1);
    expect(r.issues.find(i => i.rule === "dangling-edge")?.detail).toContain("ghost");
  });
  it("erkennt eine Dublette innerhalb derselben Schicht, auch umgedreht notiert", () => {
    const r = analyseGraph(["a", "b"], [e("a", "b"), e("b", "a")]);
    expect(r.status).toBe("alarm");
    expect(r.issues.filter(i => i.rule === "duplicate-edge")).toHaveLength(1);
  });
  it("erkennt eine Kante auf sich selbst", () => {
    const r = analyseGraph(["a"], [e("a", "a")]);
    expect(r.status).toBe("alarm");
    expect(r.issues[0].rule).toBe("self-loop");
  });
});

describe("analyseGraph — Warnungen", () => {
  it("meldet einen Knoten ohne jede Kante, ohne Alarm zu schlagen", () => {
    const r = analyseGraph(["a", "b", "einsam"], [e("a", "b")]);
    expect(r.status).toBe("warning");
    expect(r.isolatedNodes).toEqual(["einsam"]);
    expect(r.issues.some(i => i.rule === "detached-component")).toBe(false);
  });
  it("meldet eine abgetrennte Komponente", () => {
    const r = analyseGraph(["a", "b", "c", "x", "y"], [e("a", "b"), e("b", "c"), e("x", "y")]);
    expect(r.status).toBe("warning");
    expect(r.totals.unreachableFromMain).toBe(2);
    expect(r.detachedComponents[0].nodeIds).toEqual(["x", "y"]);
  });
  it("meldet eine gewachsene Kante, die eine statische wiederholt — als Warnung, nicht als Alarm", () => {
    const r = analyseGraph(["a", "b"], [e("a", "b", "EDGES"), e("b", "a", "concept-edges.json")]);
    expect(r.status).toBe("warning");
    expect(r.totals.redundantPromotedEdges).toBe(1);
  });
});

describe("analyseGraph — Vorrang", () => {
  it("lässt einen Alarm die Warnungen überstimmen", () => {
    const r = analyseGraph(["a", "b", "einsam"], [e("a", "b"), e("a", "ghost")]);
    expect(r.status).toBe("alarm");
    expect(r.issues.some(i => i.level === "warning")).toBe(true);
  });
});

/**
 * Phase C: ein ERHOBENER Begriff ohne Kante ist ein Fehler, ein handgesetzter
 * eine offene Frage. Die Asymmetrie ist die ganze Aussage — sie steht hier,
 * weil sie sich beim Lesen des Codes nicht von selbst erklärt.
 */
describe("analyseGraph — isolierte erhobene Knoten (Phase C)", () => {
  it("ein erhobener Knoten ohne Kante ist ein Alarm", () => {
    const r = analyseGraph(["a", "b", "neu"], [e("a", "b")], { promotedNodeIds: ["neu"] });
    expect(r.status).toBe("alarm");
    expect(r.totals.isolatedPromotedNodes).toBe(1);
    const issue = r.issues.find(i => i.rule === "isolated-promoted-node");
    expect(issue?.level).toBe("alarm");
    expect(issue?.detail).toContain("Anker-Kante");
    // Er wird NICHT doppelt gemeldet.
    expect(r.issues.filter(i => i.rule === "isolated-node")).toEqual([]);
  });

  it("ein handgesetzter Knoten ohne Kante bleibt eine Warnung — das ist Begriffsarbeit", () => {
    const r = analyseGraph(["a", "b", "einsam"], [e("a", "b")], { promotedNodeIds: [] });
    expect(r.status).toBe("warning");
    expect(r.totals.isolatedPromotedNodes).toBe(0);
    expect(r.issues.some(i => i.rule === "isolated-node")).toBe(true);
    expect(r.issues.some(i => i.rule === "isolated-promoted-node")).toBe(false);
  });

  it("mit seiner Anker-Kante ist ein erhobener Knoten kein Befund", () => {
    const r = analyseGraph(
      ["a", "b", "neu"],
      [e("a", "b"), e("a", "neu", "concept-edges.json")],
      { promotedNodeIds: ["neu"] },
    );
    expect(r.status).toBe("ok");
    expect(r.totals.isolatedPromotedNodes).toBe(0);
    expect(r.issues).toEqual([]);
  });

  it("beide Arten zugleich: Alarm für den erhobenen, Warnung für den handgesetzten", () => {
    const r = analyseGraph(["a", "b", "einsam", "neu"], [e("a", "b")], { promotedNodeIds: ["neu"] });
    expect(r.status).toBe("alarm");
    expect(r.isolatedNodes).toEqual(["einsam", "neu"]);
    expect(r.totals.isolatedNodes).toBe(2);
    expect(r.totals.isolatedPromotedNodes).toBe(1);
  });

  it("ohne Angabe erhobener Knoten verhält sich alles wie vorher", () => {
    const r = analyseGraph(["a", "b", "einsam"], [e("a", "b")]);
    expect(r.status).toBe("warning");
    expect(r.totals.isolatedPromotedNodes).toBe(0);
  });
});

/**
 * Der Mechanismus, der die Anker-Kante schreibt, muss sie wirklich schreiben.
 * Dieser Test liest die Route, statt sie zu starten (sie braucht GitHub +
 * Gemini) — er hält fest, dass nach dem Knoten-Schreiben eine Kante folgt und
 * dass ihr Scheitern in der Antwort steht, statt verschluckt zu werden.
 */
describe("propose-concept schreibt die Anker-Kante (Phase C)", () => {
  it("erhebt die Kante im selben Vorgang und meldet ihr Ergebnis", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const src = fs.readFileSync(path.join(root, "server/routes/admin/concepts.ts"), "utf-8");
    const accept = src.indexOf("await acceptConceptNode(record)");
    // Ab der Erhebung suchen: promoteEdge steht auch in der eigenen Route
    // /api/admin/promote-edge weiter oben in derselben Datei.
    const edge = src.indexOf("await promoteEdge({", accept);
    expect(accept, "acceptConceptNode nicht gefunden").toBeGreaterThan(0);
    expect(edge, "promoteEdge nach der Erhebung nicht gefunden").toBeGreaterThan(accept);
    // Die Kante geht gegen den Anker, nicht gegen irgendwas.
    expect(src.slice(edge, edge + 400)).toContain("source: anchorId, target: cleanId");
    // Und das Ergebnis erreicht den Aufrufer.
    expect(src.slice(edge)).toContain("anchorEdge");
  });

  it("das Admin-Panel zeigt ein Scheitern der Kante an", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const panel = fs.readFileSync(path.join(root, "client/src/components/admin/ProposeConceptPanel.tsx"), "utf-8");
    expect(panel).toContain("anchorEdge");
    expect(panel).toMatch(/ACHTUNG/);
    expect(panel).toContain("invalidatePromotedEdges");
  });
});
