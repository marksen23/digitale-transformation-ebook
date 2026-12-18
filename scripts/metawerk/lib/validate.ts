/**
 * validate.ts — Gesamtprüfung von content/metawerk (CLI `validate`, CI, Test).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadSpec, keywordsFor, bewegungenFor } from "./spec.js";
import { checkProse, LIMITS, type TextArt } from "./guardrails.js";
import {
  ausgabeKatalog, compareRevision, tensionCoverage, validateAusgabe, validateAusgabenKette, validateBestimmung, validateImpuls,
  validateResonanz, validateVersionChain, type Art, type Problem,
} from "./schema.js";
import { ROOT, ankerKontext, loadKontext, loadRecords } from "./store.js";
import { validateApparatInMetawerk, type ApparatKontext } from "../apparat/validate.js";

const rel = (p: string) => path.relative(ROOT, p);

/**
 * Pfad → Art für die Basis-Vergleiche. Exportiert, weil eine Art, die hier
 * fehlt, stillschweigend ungeprüft bleibt (`st === "M"` fällt durch) — genau
 * das Muster, das in diesem Repo schon dreimal zugeschlagen hat.
 */
export function artForFile(f: string): Art | null {
  if (f.startsWith("content/metawerk/impulse/")) return "impuls";
  if (f.startsWith("content/metawerk/resonanzen/")) return "resonanz";
  if (f.startsWith("content/metawerk/bestimmungen/")) return "bestimmung";
  if (f.startsWith("content/metawerk/ausgaben/")) return "ausgabe";
  return null;
}

/** Prüft den ganzen Bereich content/metawerk; optional die Unveränderlichkeit gegenüber `base`. */
export function validateAll(base?: string): Problem[] {
  const spec = loadSpec(ROOT);
  const k = loadKontext();
  const recs = loadRecords();
  const ctx = ankerKontext(k, recs);
  const probs: Problem[] = [];
  for (const r of recs.impulse) {
    probs.push(...validateImpuls(r.rec));
    if (path.basename(r.file, ".md") !== r.rec.id) probs.push({ id: r.rec.id, schwere: "fehler", regel: "pfad", detail: `Datei ${rel(r.file)} ≠ id` });
  }
  const fugen = k.begriffe.flatMap(b => [b.id, b.label, ...b.label.split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean)]);
  const proseCheck = (id: string, text: string, art: TextArt, sp: string[], version: number) => {
    const b = checkProse(text, art, keywordsFor(spec.spannungen, sp), {
      bewegungen: bewegungenFor(spec.spannungen, sp),
      fugenAusnahmen: fugen,
    });
    for (const x of b) probs.push({ id, regel: `form:${x.regel}`, detail: `[${x.prinzip}] ${x.detail}`, schwere: version === spec.formprinzipienVersion ? x.schwere : "warnung" });
  };
  for (const r of recs.resonanzen) {
    probs.push(...validateResonanz(r.rec, spec.spannungen, ctx, LIMITS.resonanz.maxAnker));
    proseCheck(r.rec.id, r.rec.text, "resonanz", r.rec.spannungen ?? [], r.rec.schutzwall?.formprinzipien_version);
  }
  const slugs = new Map<string, number[]>();
  for (const r of recs.bestimmungen) {
    const parts = rel(r.file).split(path.sep);
    const pfadSlug = parts[parts.length - 2];
    const pfadVersion = Number(path.basename(r.file, ".md").replace(/^v/, ""));
    probs.push(...validateBestimmung(r.rec, spec.spannungen, ctx, LIMITS.bestimmung.maxAnker, pfadSlug, pfadVersion));
    proseCheck(`${r.rec.id}@v${r.rec.version}`, r.rec.text, "bestimmung", r.rec.spannungen ?? [], r.rec.schutzwall?.formprinzipien_version);
    slugs.set(pfadSlug, [...(slugs.get(pfadSlug) ?? []), pfadVersion]);
  }
  for (const [slug, vs] of slugs) probs.push(...validateVersionChain(slug, vs));
  // Ausgaben: der erklärte Werkstand (docs/metawerk-ausgaben.md)
  const kat = ausgabeKatalog({ impulse: recs.impulse.map(r => r.rec), resonanzen: recs.resonanzen.map(r => r.rec), bestimmungen: recs.bestimmungen.map(r => r.rec) });
  for (const a of recs.ausgaben) {
    const pfadNummer = Number(path.basename(a.file, ".md").replace(/^A/, ""));
    probs.push(...validateAusgabe(a.rec, kat, Number.isInteger(pfadNummer) ? pfadNummer : undefined));
  }
  if (recs.ausgaben.length) probs.push(...validateAusgabenKette(recs.ausgaben.map(a => a.rec.nummer)));
  // Abdeckung der Spannungen über die Zeit (Warnung, kein Fehler)
  if (recs.bestimmungen.length) {
    const cov = tensionCoverage(spec.spannungen, recs.bestimmungen.map(b => b.rec));
    const offen = [...cov.entries()].filter(([, n]) => n === 0).map(([id]) => id);
    if (offen.length) probs.push({ id: "metawerk", schwere: "warnung", regel: "abdeckung", detail: `noch keine Bestimmung bewegt sich in: ${offen.join(", ")}` });
  }
  // Begründungsgang (Apparat): eigene Regeln, gleiche Unveränderlichkeit.
  // Der Kontext ist schon geladen — werk-chunks.json wird nicht ein zweites Mal gelesen.
  const apparatCtx: ApparatKontext = {
    werkTexte: ctx.werkTexte ?? new Map<string, string>(),
    begriffe: ctx.begriffe,
    korpus: new Set(ctx.korpus.keys()),
    erkenntnisse: ctx.erkenntnisse,
    spannungen: new Set(spec.spannungen.spannungen.map(s => s.id)),
    metawerkResonanzen: new Set(ctx.metawerkResonanzen.keys()),
  };
  probs.push(...validateApparatInMetawerk(base, apparatCtx));
  // Unveränderlichkeit gegenüber der Basis
  if (base) {
    const out = execFileSync("git", ["diff", "--name-status", "--no-renames", base, "--", "content/metawerk"], { cwd: ROOT, encoding: "utf8" });
    for (const line of out.split("\n").filter(Boolean)) {
      const [st, f] = line.split("\t");
      const art = artForFile(f);
      if (!art) continue;
      if (st === "D") { probs.push({ id: f, schwere: "fehler", regel: "unveraendert", detail: "bestehende Fassung gelöscht (Fassungen bleiben erhalten; verwerfen per review)" }); continue; }
      if (st !== "M") continue;
      const oldMd = execFileSync("git", ["show", `${base}:${f}`], { cwd: ROOT, encoding: "utf8" });
      const newMd = fs.readFileSync(path.join(ROOT, f), "utf8");
      for (const e of compareRevision(art, oldMd, newMd)) probs.push({ id: f, schwere: "fehler", regel: "unveraendert", detail: e });
    }
  }
  return probs;
}
