/**
 * Tests der Begriffs-Kandidaten-Rechnung (scripts/lib/concept-candidates-utils.ts).
 *
 * Jeder Block hält einen Befund fest, der in der Kalibrierung vom 12.12.2026
 * aufgefallen ist — damit er nicht lautlos zurückkehrt:
 *  - eine absolute Distinktheits-Schwelle, die 100 % durchließ,
 *  - Labels, die keine Nomen sind (`bedeutet`, `scheint`, `soll`, `deine`),
 *  - Labels, die bestehende Begriffe nennen (6 von 21),
 *  - dasselbe Label zweimal (`triade`).
 */
import { describe, it, expect } from "vitest";
import {
  CAND_STOPWORDS, candidateKeywords, canonWordMap, computeConceptCandidates,
  dedupeByLabel, foldUmlauts, pickLabel, quantile, thresholdsFromEnv, wordStats,
  type CandidateEntry, type CandidateThresholds,
} from "../lib/concept-candidates-utils.js";

describe("foldUmlauts + Stoppwörter", () => {
  it("faltet Umlaute, damit die ASCII-Stoppwortliste greift", () => {
    expect(foldUmlauts("über")).toBe("uber");
    expect(foldUmlauts("wäre")).toBe("ware");
    expect(foldUmlauts("daß")).toBe("dass");
  });

  it("filtert „über“ — ohne Faltung rutschte es als Begriffswort durch", () => {
    expect(CAND_STOPWORDS.has("uber")).toBe(true);
    const kws = candidateKeywords(["Über die Freiheit über alles über"], 5).map(k => k.word);
    expect(kws).not.toContain("über");
    expect(kws).toContain("freiheit");
  });

  it("sortiert bei Gleichstand stabil (sonst wackelt das Label zwischen Builds)", () => {
    const a = candidateKeywords(["beta alpha", "alpha beta"], 2).map(k => k.word);
    const b = candidateKeywords(["alpha beta", "beta alpha"], 2).map(k => k.word);
    expect(a).toEqual(b);
  });
});

describe("wordStats: das Nomen-Signal", () => {
  it("zählt Großschreibung in Satzmitte als Nomen-Hinweis", () => {
    const s = wordStats(["Die Freiheit ruft. Freiheit bedeutet Verantwortung."]);
    // „Freiheit“ am Satzanfang zählt nicht, in der Satzmitte zweimal.
    expect(s.get("freiheit")!.count).toBe(2);
    expect(s.get("freiheit")!.nounShare).toBeGreaterThan(0.4);
    expect(s.get("bedeutet")!.nounShare).toBe(0);
  });

  it("zählt Dokumentfrequenz über Texte, nicht Vorkommen", () => {
    const s = wordStats(["Resonanz Resonanz Resonanz", "nichts davon"]);
    expect(s.get("resonanz")!.count).toBe(3);
    expect(s.get("resonanz")!.docFrequency).toBe(0.5);
  });

  it("widerlegt die naheliegende Annahme: Funktionswörter fallen nicht über die Dokumentfrequenz",
    () => {
      // `bedeutet` stand mit df 13,5 % im echten Korpus — eine df-Schwelle
      // hätte es nie gefangen. Der Nomen-Anteil trennt es.
      const texts = Array.from({ length: 10 }, (_, i) => i < 2 ? "das bedeutet etwas" : "nur Resonanz hier");
      const s = wordStats(texts);
      expect(s.get("bedeutet")!.docFrequency).toBeLessThan(0.5);
      expect(s.get("bedeutet")!.nounShare).toBe(0);
    });
});

describe("canonWordMap", () => {
  const canon = canonWordMap([
    { id: "echo-kammer", label: "Echo-\nKammer", fullLabel: "Echokammer" },
    { id: "freiheit", label: "Freiheit", fullLabel: "Freiheit" },
  ]);

  it("kennt IDs, Labels und deren Wortteile", () => {
    expect(canon.get("echo-kammer")).toBe("echo-kammer");
    expect(canon.get("echo")).toBe("echo-kammer");
    expect(canon.get("kammer")).toBe("echo-kammer");
    expect(canon.get("echokammer")).toBe("echo-kammer");
    expect(canon.get("freiheit")).toBe("freiheit");
  });

  it("lässt Wortteile unter vier Buchstaben weg", () => {
    expect(canonWordMap([{ id: "x", label: "Ich und Du" }]).has("und")).toBe(false);
  });
});

describe("pickLabel", () => {
  const stats = wordStats([
    "Die Freiheit meint Freiheit. Ein Urteil ist ein Urteil. Das bedeutet nichts, bedeutet nichts.",
  ]);
  const canon = canonWordMap([{ id: "freiheit", label: "Freiheit" }]);

  it("überspringt Wörter, die in diesem Korpus keine Nomen sind", () => {
    const choice = pickLabel(
      [{ word: "bedeutet", count: 9 }, { word: "urteil", count: 2 }], stats, canon, 0.4,
    );
    expect(choice.label).toBe("urteil");
    expect(choice.belongsTo).toBeNull();
  });

  it("weist ein Kanon-Label als Gravitation aus, statt es zu verwerfen", () => {
    const choice = pickLabel([{ word: "freiheit", count: 5 }], stats, canon, 0.4);
    expect(choice.label).toBe("freiheit");
    expect(choice.belongsTo).toBe("freiheit");
  });

  it("sucht NICHT weiter, bis etwas Unbekanntes kommt — das erfände Neuheit", () => {
    const choice = pickLabel(
      [{ word: "freiheit", count: 9 }, { word: "urteil", count: 1 }], stats, canon, 0.4,
    );
    expect(choice.label).toBe("freiheit");
  });

  it("nennt den Grund, wenn kein Label trägt", () => {
    expect(pickLabel([], stats, canon, 0.4).reason).toBe("keine-keywords");
    expect(pickLabel([{ word: "bedeutet", count: 9 }], stats, canon, 0.4).reason).toBe("kein-nomen");
  });
});

describe("quantile", () => {
  it("liefert Werte aus der Reihe, auch unsortiert übergeben", () => {
    const v = [0.3, 0.1, 0.5, 0.2, 0.4];
    expect(quantile(v, 0)).toBe(0.1);
    expect(quantile(v, 0.5)).toBe(0.3);
    expect(quantile(v, 1)).toBe(0.5);
  });

  it("bleibt bei leerer Reihe bei 0 statt NaN", () => {
    expect(quantile([], 0.5)).toBe(0);
  });
});

describe("dedupeByLabel", () => {
  it("behält pro Label das distinkteste Cluster und zählt die Geschwister", () => {
    const out = dedupeByLabel([
      { suggestedLabel: "triade", distinctness: 0.2, evidence: 9 },
      { suggestedLabel: "triade", distinctness: 0.3, evidence: 3 },
      { suggestedLabel: "urteil", distinctness: 0.25, evidence: 4 },
    ]);
    expect(out).toHaveLength(2);
    const triade = out.find(c => c.suggestedLabel === "triade")!;
    expect(triade.distinctness).toBe(0.3);
    expect(triade.siblingClusters).toBe(1);
    expect(out.find(c => c.suggestedLabel === "urteil")!.siblingClusters).toBe(0);
  });
});

describe("thresholdsFromEnv", () => {
  it("leitet die Distinktheit aus dem Quantil ab, solange keine absolute gesetzt ist", () => {
    expect(thresholdsFromEnv({}).distinctMin).toBeNull();
    expect(thresholdsFromEnv({}).distinctQ).toBe(0.25);
  });

  it("lässt CONCEPT_CAND_DISTINCT_MIN als Notausgang gelten", () => {
    expect(thresholdsFromEnv({ CONCEPT_CAND_DISTINCT_MIN: "0.3" }).distinctMin).toBe(0.3);
  });
});

// ─── Die Rechnung als Ganzes ───────────────────────────────────────────────

/** Einheitsvektor in Richtung eines Winkels — so sind Cosine-Abstände planbar. */
function vec(angleDeg: number): number[] {
  const a = (angleDeg * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a), 0];
}

const T: CandidateThresholds = {
  distinctQ: 0.25, distinctMin: null, evidenceMin: 3,
  clusterSim: 0.9, maxFraction: 0.5, nounShareMin: 0.4,
};

function entry(id: string, angle: number, prompt: string, response = ""): CandidateEntry {
  return { id, prompt, response, vector: vec(angle) };
}

describe("computeConceptCandidates", () => {
  it("bildet ein Cluster erst ab EVIDENCE_MIN", () => {
    const entries = [
      entry("a", 80, "Das Urteil wiegt. Ein Urteil."),
      entry("b", 81, "Ein Urteil im Urteil."),
    ];
    const r = computeConceptCandidates({
      entries, conceptIds: ["freiheit"], conceptVecs: [vec(0)], canon: new Map(), thresholds: T,
    });
    expect(r.stats.clusters).toBe(0);
    expect(r.candidates).toHaveLength(0);
  });

  it("schlägt ein distinktes, nomenartiges Cluster als neuen Begriff vor", () => {
    const entries = [
      entry("a", 80, "Das Urteil wiegt. Ein Urteil."),
      entry("b", 81, "Ein Urteil im Urteil."),
      entry("c", 82, "Urteil und Urteil."),
    ];
    const r = computeConceptCandidates({
      entries, conceptIds: ["freiheit"], conceptVecs: [vec(0)], canon: new Map(), thresholds: T,
    });
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0].suggestedLabel).toBe("urteil");
    expect(r.candidates[0].evidence).toBe(3);
    expect(r.candidates[0].belongsTo).toBeNull();
    expect(r.candidates[0].nearestConcept).toBe("freiheit");
  });

  it("sortiert ein Kanon-Label unter gravitation, nicht unter candidates", () => {
    const entries = [
      entry("a", 80, "Die Freiheit wiegt. Eine Freiheit."),
      entry("b", 81, "Freiheit in Freiheit."),
      entry("c", 82, "Freiheit und Freiheit."),
    ];
    const r = computeConceptCandidates({
      entries, conceptIds: ["x"], conceptVecs: [vec(0)],
      canon: canonWordMap([{ id: "freiheit", label: "Freiheit" }]), thresholds: T,
    });
    expect(r.candidates).toHaveLength(0);
    expect(r.gravitation).toHaveLength(1);
    expect(r.gravitation[0].belongsTo).toBe("freiheit");
    expect(r.stats.gravitationCount).toBe(1);
  });

  it("zählt ein Cluster ohne nomenartiges Label, statt es zu verschweigen", () => {
    const entries = [
      entry("a", 80, "das bedeutet etwas, bedeutet"),
      entry("b", 81, "bedeutet es, bedeutet"),
      entry("c", 82, "bedeutet und bedeutet"),
    ];
    const r = computeConceptCandidates({
      entries, conceptIds: ["x"], conceptVecs: [vec(0)], canon: new Map(), thresholds: T,
    });
    expect(r.candidates).toHaveLength(0);
    expect(r.stats.ohneLabel).toBe(1);
    expect(r.stats.keinNomen).toBe(1);
  });

  it("verwirft Riesencluster als Prompt-Template-Mode (MAX_FRACTION)", () => {
    const entries = Array.from({ length: 10 }, (_, i) =>
      entry(`e${i}`, 80 + i * 0.1, "Das Urteil wiegt. Ein Urteil."));
    const r = computeConceptCandidates({
      entries, conceptIds: ["x"], conceptVecs: [vec(0)], canon: new Map(),
      thresholds: { ...T, maxFraction: 0.2 },   // erlaubt höchstens 2 Mitglieder
    });
    expect(r.candidates).toHaveLength(0);
  });

  it("schneidet mit dem Quantil und kann damit nicht zum No-Op werden", () => {
    // Fünf Einträge in aufsteigender Nähe zum Begriff: das Quantil 0.25 muss
    // mindestens den nächstliegenden wegschneiden.
    const entries = [0, 10, 40, 70, 80].map((a, i) => entry(`e${i}`, a, "Urteil Urteil Urteil"));
    const r = computeConceptCandidates({
      entries, conceptIds: ["x"], conceptVecs: [vec(0)], canon: new Map(), thresholds: T,
    });
    expect(r.applied.distinctFromQuantile).toBe(true);
    expect(r.stats.uncovered).toBeLessThan(entries.length);
    expect(r.applied.distinctMinApplied).toBeGreaterThan(0);
  });

  it("nimmt die absolute Schwelle, wenn sie gesetzt ist", () => {
    const entries = [0, 10, 40, 70, 80].map((a, i) => entry(`e${i}`, a, "Urteil Urteil Urteil"));
    const r = computeConceptCandidates({
      entries, conceptIds: ["x"], conceptVecs: [vec(0)], canon: new Map(),
      thresholds: { ...T, distinctMin: 0.9 },
    });
    expect(r.applied.distinctFromQuantile).toBe(false);
    expect(r.applied.distinctMinApplied).toBe(0.9);
    expect(r.stats.uncovered).toBe(0);
  });

  it("gibt die Distinktheits-Verteilung mit aus — eine stumme Schwelle wird so sichtbar", () => {
    const entries = [0, 10, 40, 70, 80].map((a, i) => entry(`e${i}`, a, "Urteil Urteil Urteil"));
    const r = computeConceptCandidates({
      entries, conceptIds: ["x"], conceptVecs: [vec(0)], canon: new Map(), thresholds: T,
    });
    expect(r.stats.distinctness.min).toBeLessThanOrEqual(r.stats.distinctness.median);
    expect(r.stats.distinctness.median).toBeLessThanOrEqual(r.stats.distinctness.max);
  });
});
