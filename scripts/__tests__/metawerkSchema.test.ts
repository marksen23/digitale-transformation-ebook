/**
 * Status-Gate, Herkunft, Unveränderlichkeit und Versionierung des Metawerks.
 */
import { describe, expect, it } from "vitest";
import {
  HINWEIS_NOTIZ_PREFIX, STATUS, canTransition, compareRevision, hashBestimmung, hashImpuls, impulsId, nextTension, renderBestimmung, renderImpuls,
  resolveGrundlage, tensionCoverage, validateBestimmung, validateImpuls, validateVersionChain, type AnkerKontext, type BestimmungRecord, type ImpulsRecord,
} from "../metawerk/lib/schema";
import { changeStatus } from "../metawerk/lib/store";
import type { SpannungenSpec } from "../metawerk/lib/spec";

const TS = "2026-12-04T12:00:00.000Z";
function impuls(text = "Woher nimmt das Subjekt die Autorität zur Kritik?"): ImpulsRecord {
  return { art: "impuls", id: impulsId(TS, text), ts: TS, impuls_art: "frage", herkunft: "human-impuls", eingereicht_von: "Test", content_hash: hashImpuls(text), text };
}
function bestimmung(over: Partial<BestimmungRecord> = {}): BestimmungRecord {
  return {
    art: "bestimmung", id: "BST-test", slug: "test", version: 1, vorgaenger: null, vorlaeufig: true, ts: TS, herkunft: "meta-verarbeitung",
    model: "test", status: "raw", thema: "Test", spannungen: ["a"], anker: [], grundlage: [], offene_fragen: [], content_hash: "x",
    schutzwall: { formprinzipien_version: 1, spannungen_version: 1, prompt_version: 1, versuche: 1, befunde: [] },
    audit_trail: [{ event: "created", ts: TS, actor: "metawerk-pipeline", content_hash: "x" }],
    titel: "Titel", vorbemerkung: "Maschinell.", text: "Text.", ...over,
  };
}

describe("Status-Gate: nie vollendet", () => {
  it("kennt keinen Endstatus", () => {
    expect(STATUS).not.toContain("final");
    expect(STATUS.some(s => /final|abgeschlossen|vollendet/.test(s))).toBe(false);
  });
  it("raw → geprueft → aufgenommen, kein Sprung", () => {
    expect(canTransition("raw", "geprueft")).toBe(true);
    expect(canTransition("geprueft", "aufgenommen")).toBe(true);
    expect(canTransition("raw", "aufgenommen")).toBe(false);
  });
  it("Statuswechsel ändert nur Frontmatter und braucht einen Menschen", () => {
    const md = renderBestimmung(bestimmung());
    const next = changeStatus(md, "geprueft", "markus", "gelesen", TS);
    expect(compareRevision("bestimmung", md, next)).toEqual([]);
    expect(next).toContain("status: geprueft");
    expect(() => changeStatus(md, "geprueft", "system", undefined, TS)).toThrow();
    expect(() => changeStatus(md, "aufgenommen", "markus", undefined, TS)).toThrow();
  });
});

describe("Humaner Impuls bleibt unverändert", () => {
  it("Hash schützt den Text", () => {
    const r = impuls();
    expect(validateImpuls(r)).toEqual([]);
    expect(validateImpuls({ ...r, text: r.text + " (geglättet)" }).map(p => p.regel)).toContain("unveraendert");
  });
  it("Herkunft ist human-impuls", () => {
    expect(validateImpuls({ ...impuls(), herkunft: "meta-verarbeitung" }).map(p => p.regel)).toContain("herkunft");
  });
  it("jede Änderung an einer Impuls-Datei ist ein Fehler", () => {
    const md = renderImpuls(impuls());
    expect(compareRevision("impuls", md, md)).toEqual([]);
    expect(compareRevision("impuls", md, md.replace("Kritik?", "Kritik."))).not.toEqual([]);
  });
});

describe("Fassungen werden nicht überschrieben", () => {
  it("Textänderung an bestehender Fassung wird erkannt", () => {
    const md = renderBestimmung(bestimmung());
    expect(compareRevision("bestimmung", md, md.replace("Text.", "Anderer Text."))[0]).toMatch(/überschrieben/);
  });
  it("audit_trail darf nur wachsen", () => {
    const md = changeStatus(renderBestimmung(bestimmung()), "geprueft", "markus", undefined, TS);
    const rewound = renderBestimmung(bestimmung());
    expect(compareRevision("bestimmung", md, rewound).join(" ")).toMatch(/audit_trail/);
  });
  it("Versionskette ist lückenlos", () => {
    expect(validateVersionChain("x", [1, 2, 3])).toEqual([]);
    expect(validateVersionChain("x", [1, 3])).toHaveLength(1);
  });
});

describe("Grundlage der Werkfortschreibung ist geprüft", () => {
  const ctx: AnkerKontext = {
    werkChunks: new Set(), begriffe: new Set(), erkenntnisse: new Set(["ERK-1"]), impulse: new Map(),
    korpus: new Map([["A", "published"], ["B", "raw"]]), metawerkResonanzen: new Map([["RST-1", "raw"], ["RST-2", "geprueft"]]),
  };
  it("raw wird abgewiesen, approved/published/geprueft angenommen", () => {
    expect(resolveGrundlage("korpus:A", ctx)).toBeNull();
    expect(resolveGrundlage("korpus:B", ctx)).toMatch(/nicht geprüft/);
    expect(resolveGrundlage("rst:RST-1", ctx)).toMatch(/nicht geprüft/);
    expect(resolveGrundlage("rst:RST-2", ctx)).toBeNull();
    expect(resolveGrundlage("erk:ERK-1", ctx)).toBeNull();
    expect(resolveGrundlage("werk:abc", ctx)).toMatch(/muss korpus/);
  });
});

describe("Abdeckung der Spannungen", () => {
  const spec = { version: 1, spannungen: [
    { id: "a", nummer: 1, titel: "A", wortlaut: "", schluesselwoerter: [], begriffe: [], werkAnker: [] },
    { id: "b", nummer: 2, titel: "B", wortlaut: "", schluesselwoerter: [], begriffe: [], werkAnker: [] },
  ] } as SpannungenSpec;
  it("zählt nur die jüngste Fassung und nicht verworfene", () => {
    const cov = tensionCoverage(spec, [bestimmung({ version: 1, spannungen: ["b"] }), bestimmung({ version: 2, spannungen: ["a"] })]);
    expect(cov.get("a")).toBe(1);
    expect(cov.get("b")).toBe(0);
    expect(nextTension(spec, cov)).toBe("b");
  });
});

describe("Korrektur am Text (Tippfehler)", () => {
  const ctx: AnkerKontext = {
    werkChunks: new Set(["w1"]), begriffe: new Set(["b1"]), erkenntnisse: new Set(), impulse: new Map(),
    korpus: new Map(), metawerkResonanzen: new Map(),
  };
  const spec: SpannungenSpec = { version: 1, spannungen: [{ id: "a", nummer: 1, titel: "A", wortlaut: "", schluesselwoerter: [], begriffe: ["b1"], werkAnker: [{ chunk: "w1", zitat: "x" }] }] };
  it("ein korrektur-Event trägt den neuen Hash, created bleibt der alte", () => {
    const orig = bestimmung({ anker: ["werk:w1", "begriff:b1"], spannungen: ["a"], grundlage: ["korpus:A"] });
    const text = orig.text.replace("Text.", "Text, der korrigiert wurde.");
    const hash = hashBestimmung(orig.titel, orig.vorbemerkung, text);
    const rec = {
      ...orig,
      text,
      content_hash: hash,
      audit_trail: [
        ...orig.audit_trail,
        { event: "korrektur" as const, ts: TS, actor: "grokbot-curation", content_hash: hash, notiz: "Tippfehler korrigiert" },
      ],
    };
    const ctx2 = { ...ctx, korpus: new Map([["A", "published"]]) };
    expect(validateBestimmung(rec, spec, ctx2, 8).filter(p => p.regel === "audit" || p.regel === "hash")).toEqual([]);
  });
  it("ohne korrektur-Event passt der neue Hash nicht zum created-Hash", () => {
    const orig = bestimmung({ anker: ["werk:w1", "begriff:b1"], spannungen: ["a"], grundlage: ["korpus:A"] });
    const rec = { ...orig, content_hash: "anders" };
    const ctx2 = { ...ctx, korpus: new Map([["A", "published"]]) };
    expect(validateBestimmung(rec, spec, ctx2, 8).map(p => p.regel)).toContain("audit");
  });
  it("ein Prüfhinweis ist Meta-Verarbeitung und ändert Hash und Status nicht", () => {
    const orig = bestimmung({ anker: ["werk:w1", "begriff:b1"], spannungen: ["a"], grundlage: ["korpus:A"] });
    const ctx2 = { ...ctx, korpus: new Map([["A", "published"]]) };
    const notiz = `${HINWEIS_NOTIZ_PREFIX}Asymmetrie offen halten`;
    const rec = {
      ...orig,
      audit_trail: [
        ...orig.audit_trail,
        { event: "hinweis" as const, ts: TS, actor: "metawerk-pipeline", notiz },
      ],
    };
    expect(validateBestimmung(rec, spec, ctx2, 8).filter(p => p.regel === "audit")).toEqual([]);
    expect(rec.status).toBe("raw");
    expect(rec.content_hash).toBe(orig.content_hash);
    const mensch = { ...rec, audit_trail: [rec.audit_trail[0]!, { event: "hinweis" as const, ts: TS, actor: "markus", notiz }] };
    expect(validateBestimmung(mensch, spec, ctx2, 8).map(p => p.detail).join(" ")).toMatch(/metawerk-pipeline/);
    const ohnePrefix = { ...rec, audit_trail: [rec.audit_trail[0]!, { event: "hinweis" as const, ts: TS, actor: "metawerk-pipeline", notiz: "bitte Asymmetrie" }] };
    expect(validateBestimmung(ohnePrefix, spec, ctx2, 8).map(p => p.detail).join(" ")).toMatch(/Meta-Verarbeitung/);
  });
});
