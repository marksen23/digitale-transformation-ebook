/**
 * Die Nähe-Werte des Freigabe-Gates stehen an einer Stelle (shared/voiceScores.ts)
 * und werden von Rebuild und Server-Eingang gerufen.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { centroidOf, cosine, NEAR_DUP_THRESHOLD, noveltyThreshold, voiceScores } from "../../shared/voiceScores.js";

describe("cosine", () => {
  it("rechnet wie embeddingClient.cosineSim: 0 bei Nullnorm und ungleicher Länge", () => {
    expect(cosine([1, 0], [1, 0])).toBe(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
    expect(cosine([1, 2, 3], [1, 2])).toBe(0);
    expect(cosine([1, 1], [2, 2])).toBeCloseTo(1, 12);
  });
});

describe("centroidOf", () => {
  it("liefert unter der Mindestzahl keine Referenz", () => {
    expect(centroidOf([[1, 0], [0, 1]])).toBeNull();
    expect(centroidOf([], 0)).toBeNull();
  });
  it("mittelt komponentenweise", () => {
    expect(centroidOf([[2, 0], [0, 4]], 2)).toEqual([1, 2]);
  });
});

describe("voiceScores", () => {
  const refs = {
    centroid: [1, 1],
    chapterVecs: [[1, 0], [0, 1]],
    conceptIds: ["resonanz", "echo"],
    conceptVecs: [[0, 1], [1, 0.1]],
  };

  it("nimmt das Maximum über Kapitel und Begriffe und nennt den nächsten Begriff", () => {
    const s = voiceScores([1, 0], refs);
    expect(s.corpusVoiceScore).toBe(1);
    expect(s.conceptAnchor).toBe("echo");
    expect(s.conceptVoiceScore).toBeCloseTo(cosine([1, 0], [1, 0.1]), 12);
    expect(s.werkVoiceScore).toBeCloseTo(Math.SQRT1_2, 12);
  });

  it("lässt einen Wert weg, dessen Referenz fehlt, statt 0 zu behaupten", () => {
    const s = voiceScores([1, 0], { centroid: null, chapterVecs: [], conceptIds: [], conceptVecs: [] });
    expect(s).toEqual({});
  });

  it("begrenzt auf 0..1", () => {
    const s = voiceScores([-1, 0], { centroid: [1, 0], chapterVecs: [[1, 0]], conceptIds: ["a"], conceptVecs: [[1, 0]] });
    expect(s.werkVoiceScore).toBe(0);
    expect(s.corpusVoiceScore).toBe(0);
    expect(s.conceptVoiceScore).toBe(0);
    expect(s.conceptAnchor).toBeUndefined();
  });
});

describe("Schwellen", () => {
  it("stehen einmal da", () => {
    expect(NEAR_DUP_THRESHOLD).toBe(0.88);
    expect(noveltyThreshold({})).toBe(0.7);
    expect(noveltyThreshold({ NOVELTY_THRESHOLD: "0.65" })).toBe(0.65);
    expect(noveltyThreshold({ NOVELTY_THRESHOLD: "unsinn" })).toBe(0.7);
  });
});

describe("eine Rechnung, zwei Aufrufer", () => {
  const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

  it("der Rebuild ruft voiceScores und centroidOf, statt selbst zu rechnen", () => {
    const build = read("scripts/build-resonanzen-index.ts");
    expect(build).toMatch(/Object\.assign\(entry, voiceScores\(v, voiceRefs\)\)/);
    expect(build).toMatch(/const centroid = centroidOf\(/);
    expect(build).not.toMatch(/entry\.(corpus|concept|werk)VoiceScore\s*=/);
  });

  it("der Server-Eingang ruft dieselben Funktionen", () => {
    const server = read("server/lib/echoDetector.ts");
    expect(server).toMatch(/\.\.\.voiceScores\(vec, cache\.voice\)/);
    expect(server).toMatch(/centroid: centroidOf\(curatedVecs\)/);
    expect(server).not.toMatch(/const NEAR_DUP_THRESHOLD/);
  });
});
