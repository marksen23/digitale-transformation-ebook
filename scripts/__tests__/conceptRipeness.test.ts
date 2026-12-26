/**
 * Reifegrade werdender Verbindungen (Phase B).
 *
 * Der wichtigste Test in dieser Datei ist nicht einer der Rechen-Tests,
 * sondern `endpointSpread fängt die Prompt-Schablone, die spread durchlässt`:
 * er hält den gemessenen Befund fest, dass `spread` bei kleinen Evidenzzahlen
 * per Konstruktion nahe 1 liegt und deshalb heute nichts schneidet. Fällt
 * die `endpointSpread`-Bedingung je weg, sagt dieser Test, was damit verloren
 * geht.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  chosenNodeIds, computeEdgeRipeness, evenness, ripeNotices, ripenessThresholdsFromEnv,
  toOccasions, trailingPersistence, type RipenessEntry, type RipenessThresholds,
} from "../lib/concept-ripeness-utils.js";
import type { GravitationHistory, GravitationSnapshot } from "../lib/concept-gravitation-utils.js";

const T: RipenessThresholds = {
  degreeMin: 3, spreadMin: 0.5, endpointSpreadMin: 0.5,
  persistenceMin: 2, evidenceMin: 3, liftMin: 1.5,
};

function snap(date: string, pairs: string[]): GravitationSnapshot {
  const emerging: Record<string, number> = {};
  for (const p of pairs) emerging[p] = 2;
  return { date, curated: 0, total: 0, knownNodes: 0, nodes: {}, emerging };
}
function hist(...snapshots: GravitationSnapshot[]): GravitationHistory {
  return { schema: 1, basis: "curated", minCo: 2, generatedAt: "2026-12-12T00:00:00.000Z", snapshots };
}
/** Ein kuratierter Eintrag. */
function e(nodeIds: string[], endpoint = "analyse", status = "published"): RipenessEntry {
  return { status, endpoint, nodeIds };
}

describe("evenness", () => {
  it("ist 0 bei weniger als zwei Werten — eine Festlegung, kein Rundungsartefakt", () => {
    expect(evenness([])).toBe(0);
    expect(evenness([7])).toBe(0);
    // Nullen zählen nicht als Richtung: effektiv ein Wert.
    expect(evenness([7, 0, 0])).toBe(0);
  });

  it("ist 1 bei Gleichverteilung und niedrig bei Konzentration", () => {
    expect(evenness([3, 3, 3])).toBeCloseTo(1, 10);
    expect(evenness([1, 1])).toBeCloseTo(1, 10);
    const skewed = evenness([18, 1, 1]);
    expect(skewed).toBeGreaterThan(0);
    expect(skewed).toBeLessThan(0.45);
  });

  it("wächst, je gleichmäßiger dieselbe Summe verteilt ist", () => {
    expect(evenness([5, 5])).toBeGreaterThan(evenness([9, 1]));
  });
});

describe("trailingPersistence", () => {
  it("zählt nur den Lauf am Ende der Reihe", () => {
    const h = hist(snap("2026-12-01", ["a|b"]), snap("2026-12-02", ["a|b"]), snap("2026-12-03", ["a|b"]));
    expect(trailingPersistence(h, "a|b")).toBe(3);
  });

  it("bricht an der Lücke ab, während runs höher bleibt", () => {
    const h = hist(
      snap("2026-12-01", ["a|b"]), snap("2026-12-02", ["a|b"]),
      snap("2026-12-03", []),            // Lücke
      snap("2026-12-04", ["a|b"]));
    expect(trailingPersistence(h, "a|b")).toBe(1);
    const r = computeEdgeRipeness({ history: h, entries: [], knownNodeIds: ["a", "b"], thresholds: T });
    expect(r.edges[0].persistence).toBe(1);
    expect(r.edges[0].runs).toBe(3);
  });

  it("ist 0, wenn das Paar im jüngsten Punkt fehlt", () => {
    expect(trailingPersistence(hist(snap("2026-12-01", ["a|b"]), snap("2026-12-02", [])), "a|b")).toBe(0);
  });

  it("ist 0 bei leerer Reihe", () => {
    expect(trailingPersistence(hist(), "a|b")).toBe(0);
  });
});

describe("computeEdgeRipeness", () => {
  const known = ["a", "b", "c", "d", "e", "f"];

  it("nimmt die Paare aus dem jüngsten Punkt, nicht aus der ganzen Reihe", () => {
    const h = hist(snap("2026-12-01", ["a|b", "c|d"]), snap("2026-12-02", ["a|b"]));
    const r = computeEdgeRipeness({ history: h, entries: [], knownNodeIds: known, thresholds: T });
    expect(r.edges.map(x => `${x.a}|${x.b}`)).toEqual(["a|b"]);
  });

  it("zählt nur kuratierte Einträge als Evidenz", () => {
    const entries = [
      e(["a", "b", "c"]), e(["a", "b", "d"], "analyse", "approved"),
      e(["a", "b", "e"], "analyse", "raw"),       // zählt nicht
      e(["a", "b", "f"], "analyse", "rejected"),  // zählt nicht
    ];
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])), entries, knownNodeIds: known, thresholds: T });
    expect(r.edges[0].evidence).toBe(2);
    expect(r.edges[0].degree).toBe(2);           // c und d, nicht e/f
    expect(r.stats.curated).toBe(2);
  });

  it("ignoriert nodeIds, die kein bekannter Begriff sind", () => {
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])),
      entries: [e(["a", "b", "c", "erfunden"])], knownNodeIds: known, thresholds: T });
    expect(r.edges[0].degree).toBe(1);
    expect(r.edges[0].topNeighbours.map(n => n.id)).toEqual(["c"]);
  });

  it("rechnet lift als beobachtet/erwartet mit erwartet = n(a)·n(b)/N", () => {
    // 4 kuratierte; a in 2, b in 2, gemeinsam in 2 → erwartet 2·2/4 = 1 → lift 2.
    const entries = [e(["a", "b", "c"]), e(["a", "b", "d"]), e(["c"]), e(["d"])];
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])), entries, knownNodeIds: known, thresholds: T });
    expect(r.stats.curated).toBe(4);
    expect(r.edges[0].lift).toBe(2);
  });

  it("gibt lift 0, wenn einer der Begriffe im Korpus nicht vorkommt", () => {
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])), entries: [e(["c", "d"])],
      knownNodeIds: known, thresholds: T });
    expect(r.edges[0].lift).toBe(0);
    expect(r.edges[0].missing).toContain("lift 0.00 < 1.5");
  });

  it("nennt jede fehlende Bedingung und ist nur reif, wenn keine fehlt", () => {
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])), entries: [], knownNodeIds: known, thresholds: T });
    const m = r.edges[0].missing;
    expect(m.some(x => x.startsWith("degree"))).toBe(true);
    expect(m.some(x => x.startsWith("spread"))).toBe(true);
    expect(m.some(x => x.startsWith("endpointSpread"))).toBe(true);
    expect(m.some(x => x.startsWith("persistence"))).toBe(true);
    expect(m.some(x => x.startsWith("evidence"))).toBe(true);
    expect(m.some(x => x.startsWith("lift"))).toBe(true);
    expect(r.edges[0].ripe).toBe(false);
    expect(r.stats.ripe).toBe(0);
  });

  it("wird reif, wenn alle sechs Bedingungen halten", () => {
    // 3 tragende Einträge, je ein anderer dritter Begriff, drei Endpoints,
    // zwei aufeinanderfolgende Punkte, und a/b kommen sonst nirgends vor.
    const entries = [
      e(["a", "b", "c"], "analyse"), e(["a", "b", "d"], "dialog"), e(["a", "b", "e"], "ask"),
      e(["c"]), e(["d"]), e(["e"]), e(["f"]),
    ];
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"]), snap("2026-12-02", ["a|b"])),
      entries, knownNodeIds: known, thresholds: T });
    const edge = r.edges[0];
    expect(edge.missing).toEqual([]);
    expect(edge.ripe).toBe(true);
    expect(edge.degree).toBe(3);
    expect(edge.spread).toBe(1);
    expect(edge.endpointSpread).toBe(1);
    expect(edge.persistence).toBe(2);
    expect(r.stats.ripe).toBe(1);
    expect(ripeNotices(r)).toHaveLength(1);
    expect(ripeNotices(r)[0]).toContain("a ↔ b ist reif");
    // Das Signal, nicht die Tat.
    expect(ripeNotices(r)[0]).toContain("Entscheidung");
  });

  it("endpointSpread fängt die Prompt-Schablone, die spread durchlässt", () => {
    // Derselbe Fall wie eben, nur kommt ALLE Evidenz aus einem Endpoint.
    // spread bleibt 1 (jeder Nachbar einmal) — genau der gemessene Befund,
    // dass spread bei kleinen Evidenzzahlen nichts schneidet.
    const entries = [
      e(["a", "b", "c"], "analyse"), e(["a", "b", "d"], "analyse"), e(["a", "b", "e"], "analyse"),
      e(["c"]), e(["d"]), e(["e"]), e(["f"]),
    ];
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"]), snap("2026-12-02", ["a|b"])),
      entries, knownNodeIds: known, thresholds: T });
    const edge = r.edges[0];
    expect(edge.spread).toBe(1);                 // lässt durch
    expect(edge.endpointSpread).toBe(0);         // hält
    expect(edge.ripe).toBe(false);
    expect(edge.missing).toEqual(["endpointSpread 0.00 < 0.5"]);
  });

  it("spread beißt erst bei einer Konzentration, die der Korpus noch nicht hergibt", () => {
    // Die Fälschung aus dem Plan: 20 Einträge, 18 davon mit demselben
    // dritten Begriff. Dann greift spread tatsächlich — und das ist der
    // Punkt: normierte Entropie über drei Richtungen liegt selbst bei
    // 4-zu-1-zu-1 noch bei 0.79. Bei den Evidenzzahlen 2–8 des heutigen
    // Korpus kann die Schwelle 0.5 deshalb nicht greifen.
    const many = Array.from({ length: 18 }, () => e(["a", "b", "c"], "analyse"));
    const entries = [...many, e(["a", "b", "d"], "dialog"), e(["a", "b", "e"], "ask")];
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])), entries, knownNodeIds: known, thresholds: T });
    expect(r.edges[0].degree).toBe(3);                   // c, d, e
    expect(r.edges[0].spread).toBeLessThan(T.spreadMin); // c dominiert
    expect(r.edges[0].missing).toContain("spread 0.36 < 0.5");
    expect(r.edges[0].topNeighbours[0]).toEqual({ id: "c", count: 18 });

    // Dieselbe Richtungszahl, nur milder verteilt: spread hält nicht mehr.
    const mild = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])),
      entries: [
        e(["a", "b", "c"], "analyse"), e(["a", "b", "c"], "dialog"),
        e(["a", "b", "c"], "ask"), e(["a", "b", "c", "d", "e"], "enkidu"),
      ], knownNodeIds: known, thresholds: T });
    expect(mild.edges[0].degree).toBe(3);
    expect(mild.edges[0].spread).toBeGreaterThan(T.spreadMin);
  });

  it("kappt topNeighbours bei fünf und sortiert nach Häufigkeit, dann Name", () => {
    const entries = [e(["a", "b", "c", "d", "e", "f", "g", "h"]), e(["a", "b", "c"])];
    const r = computeEdgeRipeness({
      history: hist(snap("2026-12-01", ["a|b"])), entries,
      knownNodeIds: [...known, "g", "h"], thresholds: T });
    expect(r.edges[0].topNeighbours).toHaveLength(5);
    expect(r.edges[0].topNeighbours[0]).toEqual({ id: "c", count: 2 });
    expect(r.edges[0].topNeighbours.slice(1).map(n => n.id)).toEqual(["d", "e", "f", "g"]);
  });

  it("sortiert deterministisch: reif, dann persistence, degree, evidence, Name", () => {
    const h = hist(snap("2026-12-01", ["c|d"]), snap("2026-12-02", ["a|b", "c|d", "e|f"]));
    const r = computeEdgeRipeness({ history: h, entries: [], knownNodeIds: known, thresholds: T });
    expect(r.edges.map(x => `${x.a}|${x.b}`)).toEqual(["c|d", "a|b", "e|f"]);
    const again = computeEdgeRipeness({ history: h, entries: [], knownNodeIds: known, thresholds: T });
    expect(again.edges.map(x => `${x.a}|${x.b}`)).toEqual(r.edges.map(x => `${x.a}|${x.b}`));
  });

  it("hält firstSeen/lastSeen über die Reihe, nicht über den Korpus", () => {
    const h = hist(snap("2026-12-01", ["a|b"]), snap("2026-12-05", []), snap("2026-12-09", ["a|b"]));
    const r = computeEdgeRipeness({ history: h, entries: [], knownNodeIds: known, thresholds: T });
    expect(r.edges[0].firstSeen).toBe("2026-12-01");
    expect(r.edges[0].lastSeen).toBe("2026-12-09");
  });

  it("überlebt eine leere Reihe und einen leeren Korpus", () => {
    const r = computeEdgeRipeness({ history: hist(), entries: [], knownNodeIds: known, thresholds: T });
    expect(r.edges).toEqual([]);
    expect(r.stats).toMatchObject({ pairs: 0, ripe: 0, points: 0, curated: 0, maxDegree: 0, maxPersistence: 0 });
  });

  it("liefert Mediane zur Kalibrierung", () => {
    const entries = [e(["a", "b", "c"]), e(["a", "b", "d"]), e(["c", "d", "e"])];
    const h = hist(snap("2026-12-01", ["a|b", "c|d"]));
    const r = computeEdgeRipeness({ history: h, entries, knownNodeIds: known, thresholds: T });
    expect(r.stats.pairs).toBe(2);
    // a|b hat zwei Richtungen (c, d), c|d eine (e) → Median 1.5.
    expect(r.stats.medianDegree).toBe(1.5);
    expect(Number.isFinite(r.stats.medianSpread)).toBe(true);
    expect(Number.isFinite(r.stats.medianLift)).toBe(true);
  });
});

describe("Gelegenheiten statt Einträge", () => {
  const known = ["a", "b", "c", "d", "e"];
  const eintrag = (over: Partial<RipenessEntry>): RipenessEntry => ({
    status: "published", endpoint: "dialog", anchor: "dialog:a+b", ts: "2026-09-04T18:49:46Z",
    nodeIds: ["a", "b"], ...over,
  });
  const messe = (entries: RipenessEntry[], pair = "a|b") => computeEdgeRipeness({
    history: hist(snap("2026-12-01", [pair])), entries, knownNodeIds: known, thresholds: T }).edges[0];

  it("zählt aus einer Pfad-Analyse nur Start und Ziel", () => {
    // Weg von a nach c, das Netz führt ihn über b und d.
    const pfad = eintrag({ endpoint: "path-analyse", anchor: "path-analyse:a+c", nodeIds: ["a", "b", "c", "d"] });
    expect(messe([pfad], "a|b")).toMatchObject({ evidence: 0, entries: 1 });
    expect(messe([pfad], "b|d")).toMatchObject({ evidence: 0, entries: 1 });
    // Start und Ziel sind gewählt; b und d sind keine Richtungen.
    expect(messe([pfad], "a|c")).toMatchObject({ evidence: 1, entries: 1, degree: 0 });
  });

  it("liest Start und Ziel aus dem Anker, auch wenn nodeIds leer blieb", () => {
    expect(chosenNodeIds(eintrag({ endpoint: "path-analyse", anchor: "path-analyse:a+c", nodeIds: [] }))).toEqual(["a", "c"]);
  });

  it("zählt denselben Anker am selben Tag einmal, an zwei Tagen zweimal", () => {
    const serie = [0, 1, 2, 3].map(i => eintrag({ ts: `2026-09-04T18:5${i}:00Z` }));
    expect(messe(serie)).toMatchObject({ evidence: 1, entries: 4 });
    expect(messe([...serie, eintrag({ ts: "2026-10-15T14:49:17Z" })]).evidence).toBe(2);
    // Die Reihenfolge der Begriffe im Anker macht keine neue Gelegenheit …
    expect(messe([...serie, eintrag({ anchor: "dialog:b+a" })]).evidence).toBe(1);
    // … ein anderer Zugang schon.
    expect(messe([...serie, eintrag({ endpoint: "analyse", anchor: "analyse:a+b" })]).evidence).toBe(2);
  });

  it("zählt Master-Synthesen nicht", () => {
    expect(messe([eintrag({}), eintrag({ is_master: true, ts: "2026-11-11T16:41:48Z" })]))
      .toMatchObject({ evidence: 1, entries: 2 });
  });

  it("legt nichts zusammen, was sich nicht zuordnen lässt", () => {
    expect(toOccasions([eintrag({ ts: undefined }), eintrag({ ts: undefined }), eintrag({ anchor: "" }), eintrag({ anchor: "" })]))
      .toHaveLength(4);
  });

  it("rechnet lift gegen Gelegenheiten, nicht gegen Einträge", () => {
    // Vier Gelegenheiten, a und b je in zwei, gemeinsam in zwei → 2 / (2·2/4) = 2.
    const entries = [
      eintrag({}), eintrag({}), eintrag({}), eintrag({ ts: "2026-09-05T00:00:00Z" }),
      eintrag({ anchor: "dialog:c+d", nodeIds: ["c", "d"] }), eintrag({ anchor: "dialog:d+e", nodeIds: ["d", "e"] }),
    ];
    expect(messe(entries).lift).toBe(2);
  });

  it("hält am echten Korpus: keine Verbindung lebt von Zwischenstationen", () => {
    const pub = (f: string) => JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../client/public", f), "utf-8"));
    const entries = pub("resonanzen-index.json").entries as RipenessEntry[];
    const kuratiert = entries.filter(x => x.status === "published" || x.status === "approved");
    const pfade = kuratiert.filter(x => x.endpoint === "path-analyse");
    expect(pfade.length).toBeGreaterThan(0);
    for (const p of pfade) expect(chosenNodeIds(p).length, p.anchor).toBe(2);
    // Trüge der Index Anker oder Zeit nicht mehr, fiele nichts zusammen.
    const einzeln = kuratiert.filter(x => !x.is_master).length;
    expect(toOccasions(entries).length).toBeLessThan(einzeln);
  });
});

describe("ripenessThresholdsFromEnv", () => {
  it("hat gesetzte Vorgaben", () => {
    expect(ripenessThresholdsFromEnv({})).toEqual({
      degreeMin: 3, spreadMin: 0.5, endpointSpreadMin: 0.5,
      persistenceMin: 3, evidenceMin: 3, liftMin: 1.5,
    });
  });

  it("liest jede Schwelle aus der Umgebung", () => {
    const t = ripenessThresholdsFromEnv({
      RIPENESS_DEGREE_MIN: "5", RIPENESS_SPREAD_MIN: "0.8",
      RIPENESS_ENDPOINT_SPREAD_MIN: "0.9", RIPENESS_PERSISTENCE_MIN: "7",
      RIPENESS_EVIDENCE_MIN: "4", RIPENESS_LIFT_MIN: "2.5",
    });
    expect(t).toEqual({
      degreeMin: 5, spreadMin: 0.8, endpointSpreadMin: 0.9,
      persistenceMin: 7, evidenceMin: 4, liftMin: 2.5,
    });
  });

  it("fällt bei unlesbaren Werten auf die Vorgabe zurück, statt NaN zu führen", () => {
    const t = ripenessThresholdsFromEnv({ RIPENESS_DEGREE_MIN: "viel", RIPENESS_LIFT_MIN: "" });
    expect(t.degreeMin).toBe(3);
    expect(t.liftMin).toBe(1.5);
  });

  it("lässt 0 als ausdrückliches Abschalten einer Bedingung zu", () => {
    expect(ripenessThresholdsFromEnv({ RIPENESS_ENDPOINT_SPREAD_MIN: "0" }).endpointSpreadMin).toBe(0);
  });
});

describe("Verdrahtung im Build", () => {
  const build = fs.readFileSync(
    path.resolve(__dirname, "../build-resonanzen-index.ts"), "utf-8");

  it("gibt Gravitation und Reifegraden denselben Begriffs-Bestand", () => {
    // Die Paare der Reifegrade kommen aus dem Gravitations-Verlauf. Sähe nur
    // eine der beiden Seiten einen erhobenen Begriff (`concept-nodes.json`),
    // bekäme er dort falsche Nachbarschaften — `loadAllNodeIds()` liest nur
    // conceptGraph.ts und ist dafür zu wenig.
    expect(build).toContain("knownNodeIds: gravitationContext().knownNodeIds");
    const ripeness = build.slice(build.indexOf("function writeEdgeRipeness"));
    expect(ripeness).not.toContain("loadAllNodeIds()");
  });

  it("reicht ganze Einträge durch, nicht eine Auswahl von Feldern", () => {
    // Fehlte Anker, Zeit oder `is_master`, fiele die Zählung ohne Fehler auf
    // Einträge zurück — alle Felder sind optional.
    const fn = build.slice(build.indexOf("function writeEdgeRipeness"));
    const aufruf = fn.slice(fn.indexOf("computeEdgeRipeness({"), fn.indexOf("ripenessThresholdsFromEnv("));
    expect(aufruf).toMatch(/^\s*entries,$/m);
    expect(aufruf).not.toContain("entries.map");
  });

  it("schreibt die Reifegrade neben den Verlauf", () => {
    expect(build).toContain('path.join(ROOT, "client/public/concept-ripeness.json")');
    expect(build.indexOf("writeConceptGravitation(entries)"))
      .toBeLessThan(build.indexOf("writeEdgeRipeness(entries)"));
  });
});
