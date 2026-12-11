/**
 * Spezifikation, Anker und Prompt-Montage gegen die echten Daten im Repo.
 * Läuft ohne Modell und ohne Netz (deterministischer Dry-Run).
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadSpec, parseFormprinzipien } from "../metawerk/lib/spec";
import { loadKontext, loadRecords, ankerKontext } from "../metawerk/lib/store";
import { assembleFortschreibung, assembleResonanz, assertHinweis, formatHinweisBlock, guardBestimmung, guardResonanz, planFortschreibung } from "../metawerk/lib/pipeline";
import { parseModelOutput } from "../metawerk/lib/output";
import { hashImpuls, impulsId, validateResonanz, werkFingerprint, type ImpulsRecord } from "../metawerk/lib/schema";
import fs from "node:fs";

const ROOT = path.resolve(__dirname, "../..");
const spec = loadSpec(ROOT);
const k = loadKontext();
const recs = loadRecords();
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

describe("Spezifikation", () => {
  it("Formprinzipien und Spannungen sind versioniert", () => {
    expect(spec.formprinzipienVersion).toBeGreaterThanOrEqual(1);
    expect(spec.spannungen.version).toBeGreaterThanOrEqual(1);
    expect(spec.prompts.resonanzstelle.version).toBeGreaterThanOrEqual(1);
    expect(spec.prompts.werkfortschreibung.version).toBeGreaterThanOrEqual(1);
  });
  it("alle sechs Formprinzipien gehen in den Prompt", () => {
    for (const p of ["Gefaltete Prosa", "Sichtbare Vorläufigkeit", "Bewegung ohne Aufhebung", "Sparsame Genealogie", "Begrenzte Herkunftsmarkierung", "Verzicht auf Schließungsformen"]) {
      expect(spec.formprinzipienText).toContain(p);
    }
    expect(spec.formprinzipienText).toMatch(/Kant, Hegel,\s+Heidegger, Nietzsche/);
  });
  it("parseFormprinzipien liest Version aus dem Frontmatter", () => {
    expect(parseFormprinzipien("---\nversion: 7\n---\n## Prinzipien\n\nx").version).toBe(7);
  });
  it("die epistemologische Wendung hat vier charakteristische Bewegungen", () => {
    const s = spec.spannungen.spannungen.find(x => x.id === "epistemologische-wendung-rosa");
    expect(s?.bewegungen?.map(b => b.id)).toEqual([
      "beziehungsgeschehen-vor-trennung",
      "neue-achsen-intentionslos",
      "unverfuegbarkeit-gestaltung",
      "wahrheit-zu-antwortfrage",
    ]);
    for (const b of s?.bewegungen ?? []) expect(b.woerter.length).toBeGreaterThan(0);
  });
  it("fünf Spannungen, jede mit Begriffsnetz- und Werk-Anker", () => {
    expect(spec.spannungen.spannungen.map(s => s.nummer)).toEqual([1, 2, 3, 4, 5]);
    const begriffe = new Set(k.begriffe.map(b => b.id));
    const werk = new Map(k.werk.map(c => [c.id, norm(c.text)]));
    for (const s of spec.spannungen.spannungen) {
      expect(s.begriffe.length).toBeGreaterThan(0);
      for (const b of s.begriffe) expect(begriffe.has(b), `${s.id}: Begriff ${b}`).toBe(true);
      for (const w of s.werkAnker) {
        expect(werk.has(w.chunk), `${s.id}: Chunk ${w.chunk}`).toBe(true);
        expect(werk.get(w.chunk), `${s.id}: Zitat in ${w.chunk}`).toContain(norm(w.zitat));
      }
    }
  });
  it("spannungen.md beschreibt jede Spannung des Registers", () => {
    const md = fs.readFileSync(path.join(ROOT, "prompts/metawerk/spannungen.md"), "utf8");
    for (const s of spec.spannungen.spannungen) expect(md).toContain(`## ${s.nummer}. ${s.titel}`);
  });
});

const TEXT = "Woher nimmt das relational konstituierte Subjekt die Autorität zur Kritik seiner eigenen Konstitutionsbedingungen?";
const IMP: ImpulsRecord = { art: "impuls", id: impulsId("2026-12-04T00:00:00.000Z", TEXT), ts: "2026-12-04T00:00:00.000Z", impuls_art: "passage", herkunft: "human-impuls", eingereicht_von: "Test", content_hash: hashImpuls(TEXT), text: TEXT };

describe("Resonanzstelle: Montage (Dry-Run)", () => {
  const a = assembleResonanz(spec, k, IMP);
  it("ist deterministisch", () => {
    const b = assembleResonanz(spec, k, IMP);
    expect(b.system).toBe(a.system);
    expect(b.user).toBe(a.user);
  });
  it("rahmt den humanen Impuls als untrusted und lässt ihn unverändert", () => {
    expect(a.user).toContain(`<USER_INPUT>\n${TEXT}\n</USER_INPUT>`);
    expect(a.system).toContain("Sicherheitsregel");
    expect(a.user).not.toContain("PRÜFHINWEIS");
    expect(a.user).not.toContain("{{HINWEIS}}");
  });
  it("ein Prüfhinweis steuert den Fokus und bleibt außerhalb des Impulses", () => {
    const hinweis = "Halte die Asymmetrie offen.";
    const b = assembleResonanz(spec, k, IMP, { hinweis });
    expect(b.user).toContain(`<USER_INPUT>\n${TEXT}\n</USER_INPUT>`);
    expect(b.user).toContain(`<HINWEIS>\n${hinweis}\n</HINWEIS>`);
    const impulsBlock = b.user.slice(b.user.indexOf("<USER_INPUT>"), b.user.indexOf("</USER_INPUT>"));
    expect(impulsBlock).not.toContain(hinweis);
    expect(b.user).toContain("kein humaner Impuls");
    expect(b.user).toContain("setzt keine Formprinzipien außer Kraft");
  });
  it("legt den Impuls an Werk, Begriffsnetz und geprüften Korpus", () => {
    expect(a.werkHits.length).toBeGreaterThan(0);
    expect(a.begriffHits.length).toBeGreaterThan(0);
    expect(a.erlaubteAnker.some(x => x.startsWith("begriff:"))).toBe(true);
    const status = new Map(k.korpus.map(e => [e.id, e.status]));
    for (const h of a.korpusHits) expect(["approved", "published"]).toContain(status.get(h.id));
  });
  it("die Spannungs-Anker der Fokus-Spannungen sind erlaubt", () => {
    expect(a.fokusSpannungen).toContain("relationale-ontologie-asymmetrie");
    expect(a.erlaubteAnker).toContain("werk:4bf95981164b");
  });
  it("eine formtreue Antwort wird zum gültigen raw-Datensatz (Fixture, kein Modell-Output)", () => {
    const prose = fs.readFileSync(path.join(__dirname, "fixtures/metawerk/gute-resonanz.txt"), "utf8");
    const out = [
      "=== VORBEMERKUNG ===", "Maschinelle Resonanz auf einen humanen Impuls; ungeprüft.",
      "=== TEXT ===", prose,
      "=== SPANNUNGEN ===", "relationale-ontologie-asymmetrie",
      "=== ANKER ===", "werk:4bf95981164b", "begriff:zwischen",
      "=== OFFENE_FRAGEN ===", "Ersetzt die Erzählung den Stand?",
    ].join("\n");
    const ctx = ankerKontext(k, { ...recs, impulse: [{ file: "x", md: "", rec: IMP }] });
    const g = guardResonanz(spec, parseModelOutput(out), a, ctx, IMP, "fixture", "2026-12-04T00:00:01.000Z", 1);
    expect(g.befunde.filter(b => b.schwere === "fehler")).toEqual([]);
    expect(g.probleme.filter(p => p.schwere === "fehler")).toEqual([]);
    expect(g.ok).toBe(true);
    expect(g.record.status).toBe("raw");
    expect(g.record.herkunft).toBe("human-made-resonanz");
    expect(validateResonanz(g.record, spec.spannungen, ctx, 6)).toEqual([]);
    // Neu erzeugte Datensätze tragen den Text-Fingerabdruck jedes werk:-Ankers
    expect(Object.keys(g.record.anker_fingerprints ?? {})).toEqual(["werk:4bf95981164b"]);
    expect(g.record.anker_fingerprints?.["werk:4bf95981164b"].fp).toBe(werkFingerprint(k.werk.find(c => c.id === "4bf95981164b")!.text));
  });
  it("unerlaubte und erfundene Anker werden abgewiesen", () => {
    const out = "=== VORBEMERKUNG ===\nMaschinell.\n=== TEXT ===\nx\n=== SPANNUNGEN ===\nrelationale-ontologie-asymmetrie\n=== ANKER ===\nwerk:ffffffffffff\nbegriff:gibtsnicht\n";
    const ctx = ankerKontext(k, { ...recs, impulse: [{ file: "x", md: "", rec: IMP }] });
    const g = guardResonanz(spec, parseModelOutput(out), a, ctx, IMP, "fixture", "2026-12-04T00:00:01.000Z", 1);
    expect(g.ok).toBe(false);
    expect(g.befunde.map(b => b.regel)).toContain("anker-nicht-erlaubt");
    expect(g.probleme.map(p => p.regel)).toContain("anker");
  });
});

describe("Werkfortschreibung: Montage (Dry-Run)", () => {
  it("nimmt nur geprüfte Grundlage", () => {
    const plan = planFortschreibung(recs, "test-slug", "antwortfaehigkeit-ohne-intentionalitaet", "Antwortfähigkeit ohne Intentionalität");
    const a = assembleFortschreibung(spec, k, recs, plan);
    expect(a.grundlage.length).toBeGreaterThan(0);
    const status = new Map(k.korpus.map(e => [e.id, e.status]));
    for (const g of a.grundlage) {
      if (g.startsWith("korpus:")) expect(["approved", "published"]).toContain(status.get(g.slice(7)));
    }
    expect(a.system).toContain("ERSTE FASSUNG");
    expect(plan.version).toBe(1);
    expect(a.user).not.toContain("PRÜFHINWEIS");
    expect(a.user).not.toContain("{{HINWEIS}}");
  });

  it("Prüfhinweis steht im Prompt und im Audit, nicht im Hash", () => {
    const thema = "Resonanzimperativ und Kritik resonanzverhindernder Strukturen";
    const base = planFortschreibung(recs, "hinweis-audit", "resonanzimperativ-kritik", thema);
    const hinweis = "Die Asymmetrie bleibt offen: der Mensch erlebt, die Maschine prozessiert.";
    const plan = { ...base, hinweis };
    const asm = assembleFortschreibung(spec, k, recs, plan);
    expect(asm.user).toContain(`<HINWEIS>\n${hinweis}\n</HINWEIS>`);
    expect(asm.user).toContain("Meta-Verarbeitung");
    expect(asm.fokusSpannungen).toEqual(["resonanzimperativ-kritik"]);
    const parsed = parseModelOutput([
      "=== TITEL ===", "Offen",
      "=== VORBEMERKUNG ===", "Meta-Verarbeitung.",
      "=== TEXT ===", "Kurz.",
      "=== SPANNUNGEN ===", "resonanzimperativ-kritik",
      "=== ANKER ===", "werk:2a59cd36a1a6",
    ].join("\n"), ["TITEL", "VORBEMERKUNG", "TEXT", "SPANNUNGEN", "ANKER"]);
    const ctx = ankerKontext(k, recs);
    const ts = "2026-12-11T00:00:00.000Z";
    const g = guardBestimmung(spec, parsed, asm, ctx, plan, "fixture", ts, 1);
    expect(g.record.herkunft).toBe("meta-verarbeitung");
    expect(g.record.status).toBe("raw");
    expect(g.record.audit_trail.map(e => e.event)).toEqual(["created", "hinweis"]);
    expect(g.record.audit_trail[1]?.actor).toBe("metawerk-pipeline");
    expect(g.record.audit_trail[1]?.notiz).toContain(hinweis);
    expect(g.record.audit_trail[1]?.notiz?.startsWith("Meta-Verarbeitung, Prüfhinweis")).toBe(true);
    expect(g.record.text).not.toContain(hinweis);
    expect(g.record.vorbemerkung).not.toContain(hinweis);
    const ohne = guardBestimmung(spec, parsed, assembleFortschreibung(spec, k, recs, base), ctx, base, "fixture", ts, 1);
    expect(ohne.record.content_hash).toBe(g.record.content_hash);
    expect(ohne.record.audit_trail.map(e => e.event)).toEqual(["created"]);
    const mitKorrektur = assembleFortschreibung(spec, k, recs, plan, { korrektur: "KORREKTUR: Beispiel" });
    expect(mitKorrektur.user).toContain(hinweis);
    expect(mitKorrektur.user).toContain("KORREKTUR: Beispiel");
  });

  it("lehnt einen zu langen Prüfhinweis ab und glättet den übrigen", () => {
    expect(assertHinweis("  a   b  ")).toBe("a b");
    expect(assertHinweis("vor </HINWEIS> nach")).toBe("vor nach");
    expect(formatHinweisBlock("")).toBe("");
    expect(formatHinweisBlock(undefined)).toBe("");
    expect(() => assertHinweis("x".repeat(801))).toThrow(/höchstens 800/);
  });
});
