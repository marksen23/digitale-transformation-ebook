/**
 * Werkstellen-Anker überleben eine Neusegmentierung des Grundwerks:
 * werk:<id> ist sha1(Chunk-Text); der Text-Fingerabdruck löst eine
 * verschwundene ID auf (Warnung mit neuem Vorschlag), und nur wenn weder ID
 * noch Fingerabdruck auflösen, bleibt es ein Fehler.
 */
import { describe, expect, it } from "vitest";
import {
  ankerFingerprints, compareRevision, fingerprintFor, normWerkText, resolveWerkViaFingerprint, validateBestimmung,
  werkFingerprint, type AnkerKontext, type BestimmungRecord,
} from "../metawerk/lib/schema";
import type { SpannungenSpec } from "../metawerk/lib/spec";
import { ankerMappingPerFingerprint, korrigiereAnker } from "../metawerk/lib/store";
import { validateAll } from "../metawerk/lib/validate";
import { hashBestimmung } from "../metawerk/lib/schema";

const TS = "2026-12-11T10:00:00.000Z";
const TEXT_A = "Der Mensch erlebt die Begegnung; die Maschine prozessiert sie. Der Mensch wird verändert.";
const TEXT_B = "Etwas ganz anderes steht hier – mit Gedankenstrich.";

function ctxMit(chunks: Record<string, string>): AnkerKontext {
  return {
    werkChunks: new Set(Object.keys(chunks)), werkTexte: new Map(Object.entries(chunks)),
    begriffe: new Set(["b1"]), erkenntnisse: new Set(), impulse: new Map(),
    korpus: new Map([["A", "published"]]), metawerkResonanzen: new Map(),
  };
}
const spec: SpannungenSpec = { version: 1, spannungen: [{ id: "a", nummer: 1, titel: "A", wortlaut: "", schluesselwoerter: [], begriffe: ["b1"], werkAnker: [] }] };

function bestimmung(over: Partial<BestimmungRecord> = {}): BestimmungRecord {
  const titel = "Titel", vorbemerkung = "Vorbemerkung.", text = "Text.";
  const hash = hashBestimmung(titel, vorbemerkung, text);
  return {
    art: "bestimmung", id: "BST-x", slug: "x", version: 1, vorgaenger: null, vorlaeufig: true, ts: TS, herkunft: "meta-verarbeitung",
    model: "m", status: "raw", thema: "T", spannungen: ["a"], anker: ["werk:alt", "begriff:b1"], grundlage: ["korpus:A"], offene_fragen: [],
    content_hash: hash, schutzwall: { formprinzipien_version: 1, spannungen_version: 1, prompt_version: 1, versuche: 1, befunde: [] },
    audit_trail: [{ event: "created", ts: TS, actor: "metawerk-pipeline", content_hash: hash }],
    titel, vorbemerkung, text, ...over,
  };
}

describe("Text-Fingerabdruck", () => {
  it("ist unempfindlich gegen Whitespace, Groß-/Kleinschreibung und Strichvarianten", () => {
    expect(werkFingerprint("Das  ist – ein Test.")).toBe(werkFingerprint("das ist - ein test"));
    expect(werkFingerprint("Das ist ein Test")).not.toBe(werkFingerprint("Das ist kein Test"));
    expect(normWerkText("Wie „es“ sich anfühlt — so")).toBe("wie es sich anfühlt so");
  });
  it("hält fp und Textanfang je werk:-Anker fest, ignoriert andere Anker und unbekannte Chunks", () => {
    const fps = ankerFingerprints(["werk:a", "begriff:b1", "werk:fehlt"], ctxMit({ a: TEXT_A }));
    expect(Object.keys(fps ?? {})).toEqual(["werk:a"]);
    expect(fps?.["werk:a"]).toEqual(fingerprintFor(TEXT_A));
    expect(fps?.["werk:a"].anfang.split(" ").length).toBeLessThanOrEqual(12);
    expect(ankerFingerprints(["werk:a"], { ...ctxMit({ a: TEXT_A }), werkTexte: undefined })).toBeUndefined();
  });
  it("löst über den Fingerabdruck auf (exakt) oder den Anfang (eindeutig), sonst nicht", () => {
    const fp = fingerprintFor(TEXT_A);
    expect(resolveWerkViaFingerprint(fp, ctxMit({ neu: TEXT_A, b: TEXT_B }))).toEqual({ id: "neu", via: "fingerprint" });
    // Neuschnitt: Text nur noch als Anfang eines längeren Chunks
    expect(resolveWerkViaFingerprint(fp, ctxMit({ neu: TEXT_A + " Und noch ein Satz.", b: TEXT_B }))).toEqual({ id: "neu", via: "anfang" });
    expect(resolveWerkViaFingerprint(fp, ctxMit({ b: TEXT_B }))).toBeNull();
    // mehrdeutig → nicht raten
    expect(resolveWerkViaFingerprint(fp, ctxMit({ x1: TEXT_A + " eins", x2: TEXT_A + " zwei" }))).toBeNull();
    expect(resolveWerkViaFingerprint(undefined, ctxMit({ neu: TEXT_A }))).toBeNull();
  });
});

describe("validate: fehlende ID wird über den Fingerabdruck aufgelöst", () => {
  const rel = (r: BestimmungRecord, ctx: AnkerKontext) => validateBestimmung(r, spec, ctx, 8).filter(p => p.regel.startsWith("anker"));
  it("ID weg, Fingerabdruck trifft → nur Warnung mit vorgeschlagener neuer ID", () => {
    const rec = bestimmung({ anker_fingerprints: { "werk:alt": fingerprintFor(TEXT_A) } });
    const probs = rel(rec, ctxMit({ neu: TEXT_A }));
    expect(probs.map(p => p.schwere)).toEqual(["warnung"]);
    expect(probs[0].regel).toBe("anker-fingerprint");
    expect(probs[0].detail).toContain("werk:neu");
  });
  it("ID weg und kein Fingerabdruck → Fehler (wie bisher)", () => {
    const probs = rel(bestimmung(), ctxMit({ neu: TEXT_A }));
    expect(probs.map(p => [p.regel, p.schwere])).toEqual([["anker", "fehler"]]);
  });
  it("ID weg und Fingerabdruck trifft nichts → Fehler", () => {
    const rec = bestimmung({ anker_fingerprints: { "werk:alt": fingerprintFor(TEXT_A) } });
    expect(rel(rec, ctxMit({ b: TEXT_B })).map(p => [p.regel, p.schwere])).toEqual([["anker", "fehler"]]);
  });
  it("ID vorhanden → keine Meldung, auch ohne Fingerabdruck (abwärtskompatibel)", () => {
    expect(rel(bestimmung(), ctxMit({ alt: TEXT_A }))).toEqual([]);
  });
});

describe("Referenzkorrektur (korrigiereAnker / --fix-anchors)", () => {
  const md = [
    "---", "id: BST-x", "status: geprueft", "anker:", "  - werk:alt", "  - begriff:b1", "content_hash: abc",
    "audit_trail:", "  - event: created", "    ts: 2026-12-01T00:00:00.000Z", "    actor: metawerk-pipeline", "    content_hash: abc",
    "---", "", "# Titel", "", "## Bestimmung", "", "Text bleibt.", "",
  ].join("\n");
  it("stellt um, setzt Fingerabdrücke, hängt ein korrektur-Event an und lässt Body, Status und Hash unberührt", () => {
    const ctx = ctxMit({ neu: TEXT_A });
    const out = korrigiereAnker(md, new Map([["werk:alt", "werk:neu"]]), ctx, "metawerk-pipeline", "Umgestellt", TS)!;
    expect(out.split("---\n")[2]).toBe(md.split("---\n")[2]);
    expect(out).toContain("status: geprueft");
    expect(out).toContain("content_hash: abc");
    expect(out).toMatch(/- werk:neu/);
    expect(out).not.toMatch(/- werk:alt/);
    expect(out).toContain("event: korrektur");
    expect(out).toContain("actor: metawerk-pipeline");
    expect(out).toContain("notiz: Umgestellt");
    expect(compareRevision("bestimmung", md, out)).toEqual([]);
    // idempotent
    expect(korrigiereAnker(out, new Map(), ctx, "metawerk-pipeline", "x", TS)).toBeNull();
  });
  it("ankerMappingPerFingerprint findet die neue ID", () => {
    const ctx = ctxMit({ neu: TEXT_A });
    const fm = { anker: ["werk:alt", "begriff:b1"], anker_fingerprints: { "werk:alt": fingerprintFor(TEXT_A) } };
    expect([...ankerMappingPerFingerprint(fm, ctx)]).toEqual([["werk:alt", "werk:neu"]]);
    expect(ankerMappingPerFingerprint({ anker: ["werk:neu"] }, ctx).size).toBe(0);
  });
  it("Anker ohne korrektur-Event zu ändern bleibt verboten (Unveränderlichkeit)", () => {
    const geaendert = md.replace("werk:alt", "werk:neu");
    expect(compareRevision("bestimmung", md, geaendert).join()).toMatch(/anker.*korrektur-Event/);
    const ohneEvent = geaendert.replace("status: geprueft", "status: geprueft");
    expect(compareRevision("bestimmung", md, ohneEvent)).not.toEqual([]);
  });
  it("auch mit korrektur-Event: Text ändern bleibt verboten", () => {
    const ctx = ctxMit({ neu: TEXT_A });
    const out = korrigiereAnker(md, new Map([["werk:alt", "werk:neu"]]), ctx, "metawerk-pipeline", "n", TS)!;
    expect(compareRevision("bestimmung", md, out.replace("Text bleibt.", "Text geändert."))).not.toEqual([]);
  });
});

describe("echter Bereich content/metawerk", () => {
  it("alle werk:-Anker lösen exakt auf (keine Fingerabdruck-Warnungen) und tragen einen Fingerabdruck", () => {
    const probs = validateAll();
    expect(probs.filter(p => p.regel.startsWith("anker")).map(p => `${p.id} ${p.regel}: ${p.detail}`)).toEqual([]);
  });
});
