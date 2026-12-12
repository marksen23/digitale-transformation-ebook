/**
 * schema.ts — Datensätze, Status-Gate, Anker-Auflösung, Versionierung und
 * Herkunft des Metawerks. Reine Funktionen (IO liegt in store.ts).
 *
 * Drei Arten:
 *  - Impuls      (content/metawerk/impulse/IMP-….md)        herkunft: human-impuls
 *  - Resonanz    (content/metawerk/resonanzen/RST-….md)     herkunft: human-made-resonanz
 *  - Bestimmung  (content/metawerk/bestimmungen/<slug>/vN.md) herkunft: meta-verarbeitung
 *                (oder human-redaktion, wenn ein Mensch eine neue Fassung schreibt)
 *
 * Das Metawerk ist nie vollendet: es gibt keinen Status „final“, und jede
 * Bestimmung trägt `vorlaeufig: true`.
 */
import crypto from "node:crypto";
import { stringify as stringifyYaml } from "yaml";
import { splitFrontmatter, section, type SpannungenSpec, spannungAnker } from "./spec.js";
import type { Befund } from "./guardrails.js";

// ─── Hash (gleiche Konvention wie der Resonanz-Korpus) ──────────────────────

/** sha256(prompt + "\n---\n" + response), 16 Hex — wie scripts/lib/resonanzen-utils.ts. */
export function contentHashFor(prompt: string, response: string): string {
  return crypto.createHash("sha256").update(prompt).update("\n---\n").update(response).digest("hex").slice(0, 16);
}

export function hashImpuls(text: string): string { return contentHashFor("", text.trim()); }
export function hashResonanz(impulsText: string, vorbemerkung: string, text: string): string {
  return contentHashFor(impulsText.trim(), `${vorbemerkung.trim()}\n\n${text.trim()}`);
}
export function hashBestimmung(titel: string, vorbemerkung: string, text: string): string {
  return contentHashFor(titel.trim(), `${vorbemerkung.trim()}\n\n${text.trim()}`);
}

// ─── Text-Fingerabdruck der Werkstellen ─────────────────────────────────────

/**
 * Werk-Chunk-IDs sind sha1(Chunk-Text). Ändert sich die Segmentierung
 * (Neuerzeugung von ebook_structured.json / werk-chunks.json), verschwinden
 * IDs, obwohl die Stelle im Grundwerk steht. Deshalb trägt jeder Datensatz
 * zu jedem werk:-Anker einen Text-Fingerabdruck (optionales Feld
 * `anker_fingerprints`, abwärtskompatibel): fp = Hash des normalisierten
 * Chunk-Textes, anfang = die ersten Wörter des normalisierten Textes.
 */
export interface AnkerFingerprint { fp: string; anfang: string }
export type AnkerFingerprints = Record<string, AnkerFingerprint>;

/** Normalisierung: klein, Anführungs-/Gedankenstriche vereinheitlicht, alles Nicht-Alphanumerische → Leerzeichen. */
export function normWerkText(t: string): string {
  return t.toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[^a-zäöüß0-9]+/g, " ")
    .trim();
}
export function werkFingerprint(text: string): string {
  return crypto.createHash("sha256").update(normWerkText(text)).digest("hex").slice(0, 16);
}
const ANFANG_WOERTER = 12;
export function werkAnfang(text: string): string {
  return normWerkText(text).split(" ").slice(0, ANFANG_WOERTER).join(" ");
}
export function fingerprintFor(text: string): AnkerFingerprint {
  return { fp: werkFingerprint(text), anfang: werkAnfang(text) };
}

/** Fingerabdrücke für alle werk:-Anker einer Liste (nur wo der Chunk-Text bekannt ist). */
export function ankerFingerprints(anker: string[], ctx: AnkerKontext): AnkerFingerprints | undefined {
  if (!ctx.werkTexte) return undefined;
  const out: AnkerFingerprints = {};
  for (const a of anker) {
    const p = parseAnker(a);
    if (p?.typ !== "werk") continue;
    const t = ctx.werkTexte.get(p.id);
    if (t !== undefined) out[a] = fingerprintFor(t);
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Löst einen fehlenden Werk-Anker über den gespeicherten Fingerabdruck auf:
 * 1. exakter Text-Fingerabdruck eines aktuellen Chunks,
 * 2. sonst eindeutiger Chunk, dessen Text mit dem gespeicherten Anfang beginnt.
 * Liefert die vorgeschlagene neue ID oder null.
 */
export function resolveWerkViaFingerprint(fp: AnkerFingerprint | undefined, ctx: AnkerKontext): { id: string; via: "fingerprint" | "anfang" } | null {
  if (!fp || !ctx.werkTexte) return null;
  const exact: string[] = [];
  const begin: string[] = [];
  for (const [id, text] of ctx.werkTexte) {
    if (fp.fp && werkFingerprint(text) === fp.fp) exact.push(id);
    else if (fp.anfang && normWerkText(text).startsWith(fp.anfang)) begin.push(id);
  }
  if (exact.length === 1) return { id: exact[0], via: "fingerprint" };
  if (exact.length === 0 && begin.length === 1) return { id: begin[0], via: "anfang" };
  return null;
}

// ─── Status-Gate ────────────────────────────────────────────────────────────

export const STATUS = ["raw", "geprueft", "aufgenommen", "verworfen"] as const;
export type Status = typeof STATUS[number];

/** Erlaubte Übergänge. Es gibt keinen Endzustand „final“ — aufgenommen bleibt vorläufig. */
export const TRANSITIONS: Record<Status, Status[]> = {
  raw: ["geprueft", "verworfen"],
  geprueft: ["aufgenommen", "verworfen", "raw"],
  aufgenommen: ["verworfen"],
  verworfen: ["raw"],
};

/** Status, die als „geprüft“ gelten und in die Werkfortschreibung dürfen. */
export const GEPRUEFT: Status[] = ["geprueft", "aufgenommen"];

export function canTransition(from: Status, to: Status): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

const VERBOTENE_STATUS = /^(final|fertig|abgeschlossen|vollendet|kanonisch|endgueltig|endgültig)$/i;

// ─── Herkunft ───────────────────────────────────────────────────────────────

export const HERKUNFT = ["human-impuls", "human-made-resonanz", "meta-verarbeitung", "human-redaktion"] as const;
export type Herkunft = typeof HERKUNFT[number];

export type Art = "impuls" | "resonanz" | "bestimmung" | "ausgabe";

export const HERKUNFT_FUER: Record<Art, Herkunft[]> = {
  impuls: ["human-impuls"],
  resonanz: ["human-made-resonanz"],
  bestimmung: ["meta-verarbeitung", "human-redaktion"],
  ausgabe: ["human-redaktion"],
};

// ─── Audit ──────────────────────────────────────────────────────────────────

export interface AuditEvent {
  event: "created" | "status-changed" | "korrektur" | "hinweis";
  ts: string;
  actor: string;
  content_hash?: string;
  from?: Status;
  to?: Status;
  notiz?: string;
}

/**
 * Prüfhinweis im Audit: Meta-Verarbeitung, kein humaner Impuls.
 * Der actor bleibt die Pipeline, damit die Notiz nicht wie eine Autorenschaft
 * aussieht. Der Wortlaut des Hinweises steht nur in der Notiz.
 */
export const HINWEIS_ACTOR = "metawerk-pipeline";
export const HINWEIS_NOTIZ_PREFIX = "Meta-Verarbeitung, Prüfhinweis (kein humaner Impuls): ";

export function hinweisAudit(ts: string, hinweis: string): AuditEvent {
  return { event: "hinweis", ts, actor: HINWEIS_ACTOR, notiz: HINWEIS_NOTIZ_PREFIX + hinweis };
}

// ─── Datensätze ─────────────────────────────────────────────────────────────

export interface ImpulsRecord {
  art: "impuls";
  id: string;
  ts: string;
  impuls_art: "frage" | "passage" | "beobachtung";
  herkunft: Herkunft;
  eingereicht_von: string;
  /** Wer den Impuls ausgewählt hat, wenn nicht der Mensch selbst (Transparenz). */
  ausgewaehlt_von?: string;
  quelle?: string;
  content_hash: string;
  text: string;
}

export interface Schutzwall {
  formprinzipien_version: number;
  spannungen_version: number;
  prompt_version: number;
  versuche: number;
  befunde: Befund[];
}

export interface ResonanzRecord {
  art: "resonanz";
  id: string;
  ts: string;
  impuls_id: string;
  herkunft: Herkunft;
  model: string;
  status: Status;
  spannungen: string[];
  anker: string[];
  /** Optional (abwärtskompatibel): Text-Fingerabdruck je werk:-Anker, siehe oben. */
  anker_fingerprints?: AnkerFingerprints;
  offene_fragen: string[];
  content_hash: string;
  schutzwall: Schutzwall;
  audit_trail: AuditEvent[];
  impuls_text: string;
  vorbemerkung: string;
  text: string;
}

export interface BestimmungRecord {
  art: "bestimmung";
  id: string; // BST-<slug>
  slug: string;
  version: number;
  vorgaenger: string | null; // BST-<slug>@v<N-1>
  vorlaeufig: true;
  ts: string;
  herkunft: Herkunft;
  model: string;
  status: Status;
  thema: string;
  spannungen: string[];
  anker: string[];
  /** Optional (abwärtskompatibel): Text-Fingerabdruck je werk:-Anker, siehe oben. */
  anker_fingerprints?: AnkerFingerprints;
  grundlage: string[];
  offene_fragen: string[];
  content_hash: string;
  schutzwall: Schutzwall;
  audit_trail: AuditEvent[];
  titel: string;
  vorbemerkung: string;
  text: string;
}

export type AnyRecord = ImpulsRecord | ResonanzRecord | BestimmungRecord | AusgabeRecord;

// ─── IDs ────────────────────────────────────────────────────────────────────

export function ymd(ts: string): string { return ts.slice(0, 10).replace(/-/g, ""); }
export function shortHash(s: string, n = 6): string {
  return crypto.createHash("sha1").update(s).digest("hex").slice(0, n).toUpperCase();
}
export function impulsId(ts: string, text: string): string { return `IMP-${ymd(ts)}-${shortHash(text)}`; }
export function resonanzId(ts: string, impulsId: string, text: string): string { return `RST-${ymd(ts)}-${shortHash(impulsId + text)}`; }
export function bestimmungId(slug: string): string { return `BST-${slug}`; }

export function slugify(s: string): string {
  return s.toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
}

// ─── Markdown-Serialisierung ────────────────────────────────────────────────

function fmBlock(obj: Record<string, unknown>): string {
  return `---\n${stringifyYaml(obj, { lineWidth: 0 }).trimEnd()}\n---\n`;
}

export function renderImpuls(r: ImpulsRecord): string {
  const { text, art: _a, ...fm } = r;
  return `${fmBlock(fm)}\n## Impuls\n\n${text.trim()}\n`;
}

export function renderResonanz(r: ResonanzRecord): string {
  const { impuls_text, vorbemerkung, text, art: _a, ...fm } = r;
  return `${fmBlock(fm)}\n## Impuls\n\n${impuls_text.trim()}\n\n## Vorbemerkung\n\n${vorbemerkung.trim()}\n\n## Resonanz\n\n${text.trim()}\n`;
}

export function renderBestimmung(r: BestimmungRecord): string {
  const { titel, vorbemerkung, text, art: _a, ...fm } = r;
  return `${fmBlock(fm)}\n# ${titel.trim()}\n\n## Vorbemerkung\n\n${vorbemerkung.trim()}\n\n## Bestimmung\n\n${text.trim()}\n`;
}

export function renderAusgabe(r: AusgabeRecord): string {
  const { titel, vorwort, art: _a, ...fm } = r;
  return `${fmBlock(fm)}\n# ${titel.trim()}\n\n${vorwort.trim()}\n`;
}

export function parseRecord(art: Art, md: string): AnyRecord {
  const { fm, body } = splitFrontmatter(md);
  const base = fm as Record<string, unknown>;
  if (art === "impuls") return { ...(base as object), art, text: section(body, "Impuls") } as ImpulsRecord;
  if (art === "resonanz") {
    return {
      ...(base as object), art,
      impuls_text: section(body, "Impuls"), vorbemerkung: section(body, "Vorbemerkung"), text: section(body, "Resonanz"),
    } as ResonanzRecord;
  }
  if (art === "ausgabe") {
    const { titel, vorwort } = ausgabeBody(body);
    return { ...(base as object), art, titel, vorwort } as AusgabeRecord;
  }
  const titel = (body.match(/^# (.+)$/m)?.[1] ?? "").trim();
  return { ...(base as object), art, titel, vorbemerkung: section(body, "Vorbemerkung"), text: section(body, "Bestimmung") } as BestimmungRecord;
}

/** Der Teil der Datei, der nach der Erzeugung nie mehr geändert werden darf. */
export function immutableBody(md: string): string {
  return splitFrontmatter(md).body.trim();
}

// ─── Anker ──────────────────────────────────────────────────────────────────

export interface AnkerKontext {
  werkChunks: Set<string>;
  /** id → Chunk-Text (optional; ohne ihn greift der Fingerabdruck-Fallback nicht). */
  werkTexte?: Map<string, string>;
  begriffe: Set<string>;
  /** id → status für den Resonanz-Korpus (resonanzen-index.json) */
  korpus: Map<string, string>;
  erkenntnisse: Set<string>;
  /** id → status für Metawerk-Resonanzen */
  metawerkResonanzen: Map<string, Status>;
  impulse: Map<string, ImpulsRecord>;
}

const ANKER_RE = /^(werk|begriff|korpus|erk|rst):([A-Za-zÄÖÜäöüß0-9_-]+)$/;

export function parseAnker(a: string): { typ: string; id: string } | null {
  const m = a.trim().match(ANKER_RE);
  return m ? { typ: m[1], id: m[2] } : null;
}

export function resolveAnker(a: string, ctx: AnkerKontext): string | null {
  const p = parseAnker(a);
  if (!p) return `Anker „${a}“ hat kein gültiges Format (werk:|begriff:|korpus:|erk:|rst:)`;
  switch (p.typ) {
    case "werk": return ctx.werkChunks.has(p.id) ? null : `Werkstelle ${p.id} existiert nicht in werk-chunks.json`;
    case "begriff": return ctx.begriffe.has(p.id) ? null : `Begriff ${p.id} existiert nicht im Begriffsnetz`;
    case "korpus": return ctx.korpus.has(p.id) ? null : `Korpus-Eintrag ${p.id} existiert nicht im Index`;
    case "erk": return ctx.erkenntnisse.has(p.id) ? null : `Erkenntnis ${p.id} existiert nicht`;
    case "rst": return ctx.metawerkResonanzen.has(p.id) ? null : `Metawerk-Resonanz ${p.id} existiert nicht`;
  }
  return `Anker „${a}“ unbekannt`;
}

/** Grundlage einer Bestimmung muss menschlich geprüft sein. */
export function resolveGrundlage(g: string, ctx: AnkerKontext): string | null {
  const p = parseAnker(g);
  if (!p || !["korpus", "erk", "rst"].includes(p.typ)) return `Grundlage „${g}“ muss korpus:, erk: oder rst: sein`;
  const missing = resolveAnker(g, ctx);
  if (missing) return missing;
  if (p.typ === "korpus") {
    const st = ctx.korpus.get(p.id);
    return st === "approved" || st === "published" ? null : `Korpus-Eintrag ${p.id} ist „${st}“, nicht geprüft (approved/published)`;
  }
  if (p.typ === "rst") {
    const st = ctx.metawerkResonanzen.get(p.id)!;
    return GEPRUEFT.includes(st) ? null : `Metawerk-Resonanz ${p.id} ist „${st}“, nicht geprüft`;
  }
  return null; // Erkenntnisse sind bestätigte Kernsätze
}

// ─── Validierung eines Datensatzes ──────────────────────────────────────────

export interface Problem { id: string; schwere: "fehler" | "warnung"; regel: string; detail: string }

function prob(out: Problem[], id: string, regel: string, detail: string, schwere: "fehler" | "warnung" = "fehler"): void {
  out.push({ id, regel, detail, schwere });
}

function checkAudit(out: Problem[], id: string, status: Status, hash: string, trail: AuditEvent[] | undefined): void {
  if (!Array.isArray(trail) || trail.length === 0) { prob(out, id, "audit", "audit_trail fehlt"); return; }
  const first = trail[0];
  if (first.event !== "created") prob(out, id, "audit", "erstes Audit-Event ist nicht „created“");
  let cur: Status = "raw";
  let curHash = first.content_hash;
  for (const ev of trail.slice(1)) {
    if (ev.event === "korrektur") {
      if (!ev.actor) prob(out, id, "audit", "korrektur braucht einen actor");
      if (!ev.content_hash) prob(out, id, "audit", "korrektur braucht den neuen content_hash");
      if (!ev.notiz) prob(out, id, "audit", "korrektur braucht eine notiz");
      curHash = ev.content_hash;
      continue;
    }
    if (ev.event === "hinweis") {
      // Meta-Verarbeitung: ändert weder Status noch Hash, trägt keinen menschlichen actor.
      if (ev.actor !== HINWEIS_ACTOR) prob(out, id, "audit", `Prüfhinweis ist Meta-Verarbeitung und trägt den actor ${HINWEIS_ACTOR}`);
      if (!ev.notiz?.startsWith(HINWEIS_NOTIZ_PREFIX) || ev.notiz.length <= HINWEIS_NOTIZ_PREFIX.length) {
        prob(out, id, "audit", "Prüfhinweis braucht eine Notiz, die ihn als Meta-Verarbeitung ausweist und den Hinweis nennt");
      }
      continue;
    }
    if (ev.event !== "status-changed") { prob(out, id, "audit", `unbekanntes Audit-Event ${ev.event}`); continue; }
    if (ev.from !== cur) prob(out, id, "audit", `status-changed.from ${ev.from} ≠ vorheriger Status ${cur}`);
    if (!ev.to || !canTransition(cur, ev.to)) prob(out, id, "status-gate", `Übergang ${cur} → ${ev.to} ist nicht erlaubt`);
    if (!ev.actor || ev.actor === "system") prob(out, id, "status-gate", "Statuswechsel braucht einen menschlichen actor");
    cur = (ev.to ?? cur) as Status;
  }
  if (cur !== status) prob(out, id, "audit", `status ${status} ≠ letzter Audit-Status ${cur}`);
  if (curHash !== hash) prob(out, id, "audit", `content_hash ${hash} ≠ letzter Audit-Hash ${curHash}`);
}

function checkCommon(out: Problem[], r: ResonanzRecord | BestimmungRecord, art: Art, spec: SpannungenSpec, ctx: AnkerKontext, maxAnker: number): void {
  if (VERBOTENE_STATUS.test(String(r.status)) || !STATUS.includes(r.status)) prob(out, r.id, "status", `Status „${r.status}“ nicht erlaubt (nie vollendet: ${STATUS.join("/")})`);
  if (!HERKUNFT_FUER[art].includes(r.herkunft)) prob(out, r.id, "herkunft", `herkunft „${r.herkunft}“ passt nicht zu ${art} (${HERKUNFT_FUER[art].join("|")})`);
  if (!r.model) prob(out, r.id, "herkunft", "model fehlt");
  // Spannungen
  const ids = new Set(spec.spannungen.map(s => s.id));
  if (!Array.isArray(r.spannungen) || r.spannungen.length === 0) prob(out, r.id, "spannungen", "mindestens eine bestimmende Spannung nennen");
  for (const s of r.spannungen ?? []) if (!ids.has(s)) prob(out, r.id, "spannungen", `unbekannte Spannung ${s}`);
  // Anker
  const anker = r.anker ?? [];
  if (anker.length > maxAnker) prob(out, r.id, "genealogie", `${anker.length} Anker > ${maxAnker} (sparsame Genealogie)`);
  if (!anker.some(a => a.startsWith("begriff:"))) prob(out, r.id, "kopplung", "kein Begriffsnetz-Anker (Kopplung ans Grundwerk)");
  if (!anker.some(a => a.startsWith("werk:"))) prob(out, r.id, "kopplung", "keine Werkstelle als Anker");
  for (const a of anker) {
    const e = resolveAnker(a, ctx);
    if (!e) continue;
    if (a.startsWith("werk:")) {
      // Segmentierung geändert? Dann über den Text-Fingerabdruck auflösen: nur Warnung mit neuem ID-Vorschlag.
      const neu = resolveWerkViaFingerprint(r.anker_fingerprints?.[a], ctx);
      if (neu) {
        prob(out, r.id, "anker-fingerprint", `${e}; Text steht jetzt in werk:${neu.id} (per ${neu.via === "fingerprint" ? "Text-Fingerabdruck" : "Textanfang"}) — \`pnpm metawerk validate --fix-anchors\` stellt um`, "warnung");
        continue;
      }
    }
    prob(out, r.id, "anker", e);
  }
  // Jede deklarierte Spannung ist über ihre Begriffe/Werkstellen angebunden
  for (const sid of r.spannungen ?? []) {
    const s = spec.spannungen.find(x => x.id === sid);
    if (s && !spannungAnker(s).some(a => anker.includes(a))) prob(out, r.id, "spannung-anker", `Spannung ${sid} hat keinen ihrer Anker (${spannungAnker(s).slice(0, 3).join(", ")} …)`);
  }
  if (!Array.isArray(r.offene_fragen)) prob(out, r.id, "schema", "offene_fragen fehlt (darf leer sein)");
  if (!r.schutzwall || typeof r.schutzwall.formprinzipien_version !== "number") prob(out, r.id, "schema", "schutzwall-Metadaten fehlen");
}

export function validateImpuls(r: ImpulsRecord): Problem[] {
  const out: Problem[] = [];
  if (!/^IMP-\d{8}-[0-9A-F]{6}$/.test(r.id)) prob(out, r.id, "schema", "id-Format IMP-YYYYMMDD-XXXXXX");
  if (r.herkunft !== "human-impuls") prob(out, r.id, "herkunft", "Impuls muss herkunft human-impuls tragen");
  if (!["frage", "passage", "beobachtung"].includes(r.impuls_art)) prob(out, r.id, "schema", `impuls_art ${r.impuls_art}`);
  if (!r.eingereicht_von) prob(out, r.id, "herkunft", "eingereicht_von fehlt (wer ist der Mensch hinter dem Impuls?)");
  if (!r.text.trim()) prob(out, r.id, "schema", "Impuls-Text leer");
  if (hashImpuls(r.text) !== r.content_hash) prob(out, r.id, "unveraendert", "content_hash passt nicht zum Impuls-Text (humaner Input verändert?)");
  return out;
}

export function validateResonanz(r: ResonanzRecord, spec: SpannungenSpec, ctx: AnkerKontext, maxAnker: number): Problem[] {
  const out: Problem[] = [];
  if (!/^RST-\d{8}-[0-9A-F]{6}$/.test(r.id)) prob(out, r.id, "schema", "id-Format RST-YYYYMMDD-XXXXXX");
  const imp = ctx.impulse.get(r.impuls_id);
  if (!imp) prob(out, r.id, "impuls", `Impuls ${r.impuls_id} existiert nicht`);
  else if (imp.text.trim() !== r.impuls_text.trim()) prob(out, r.id, "unveraendert", "Impuls-Text in der Resonanz weicht vom gespeicherten Impuls ab");
  const h = hashResonanz(r.impuls_text, r.vorbemerkung, r.text);
  if (h !== r.content_hash) prob(out, r.id, "hash", `content_hash ${r.content_hash} ≠ berechnet ${h} (Text nach Erzeugung verändert?)`);
  checkCommon(out, r, "resonanz", spec, ctx, maxAnker);
  checkAudit(out, r.id, r.status, r.content_hash, r.audit_trail);
  return out;
}

export function validateBestimmung(r: BestimmungRecord, spec: SpannungenSpec, ctx: AnkerKontext, maxAnker: number, pfadSlug?: string, pfadVersion?: number): Problem[] {
  const out: Problem[] = [];
  const key = `${r.id}@v${r.version}`;
  if (r.id !== bestimmungId(r.slug)) prob(out, key, "schema", `id ${r.id} ≠ BST-${r.slug}`);
  if (pfadSlug && pfadSlug !== r.slug) prob(out, key, "schema", `Ordner ${pfadSlug} ≠ slug ${r.slug}`);
  if (pfadVersion !== undefined && pfadVersion !== r.version) prob(out, key, "version", `Datei v${pfadVersion} ≠ version ${r.version}`);
  if (r.vorlaeufig !== true) prob(out, key, "nie-vollendet", "vorlaeufig muss true sein");
  if (!Number.isInteger(r.version) || r.version < 1) prob(out, key, "version", "version muss ganze Zahl ≥ 1 sein");
  if (r.version === 1 && r.vorgaenger) prob(out, key, "version", "v1 hat keinen Vorgänger");
  if (r.version > 1 && r.vorgaenger !== `${r.id}@v${r.version - 1}`) prob(out, key, "version", `vorgaenger muss ${r.id}@v${r.version - 1} sein`);
  if (!r.titel) prob(out, key, "schema", "Titel fehlt");
  if (/:/.test(r.titel)) prob(out, key, "form", "Titel trägt ein Doppelpunkt-Etikett");
  const h = hashBestimmung(r.titel, r.vorbemerkung, r.text);
  if (h !== r.content_hash) prob(out, key, "hash", `content_hash ${r.content_hash} ≠ berechnet ${h}`);
  if (r.herkunft === "meta-verarbeitung") {
    if (!Array.isArray(r.grundlage) || r.grundlage.length === 0) prob(out, key, "grundlage", "Meta-Verarbeitung braucht geprüfte Grundlage");
    for (const g of r.grundlage ?? []) { const e = resolveGrundlage(g, ctx); if (e) prob(out, key, "grundlage", e); }
  }
  checkCommon(out, { ...r, id: key }, "bestimmung", spec, ctx, maxAnker);
  checkAudit(out, key, r.status, r.content_hash, r.audit_trail);
  return out;
}

/** Versionskette pro slug: v1..vN lückenlos. */
export function validateVersionChain(slug: string, versions: number[]): Problem[] {
  const out: Problem[] = [];
  const sorted = [...versions].sort((a, b) => a - b);
  sorted.forEach((v, i) => { if (v !== i + 1) prob(out, `BST-${slug}`, "version", `Versionskette lückenhaft: ${sorted.join(",")}`); });
  return out.slice(0, 1);
}

// ─── Unveränderlichkeit gegenüber einem Basis-Stand ─────────────────────────

/** Frontmatter-Felder, die sich nach der Erzeugung ändern dürfen (Review). */
const MUTABLE_FM = new Set(["status", "audit_trail"]);
/** Referenzfelder: dürfen sich nur ändern, wenn dazu ein neues korrektur-Event angehängt wurde (Inhalt bleibt, Verweis wird nachgezogen). */
const KORREKTUR_FM = new Set(["anker", "anker_fingerprints"]);

/**
 * Vergleicht eine Datei mit ihrem Stand auf der Basis (z. B. origin/main).
 * Impulse: byte-identisch. Resonanzen/Bestimmungen: Body identisch, nur
 * status/audit_trail dürfen sich ändern, audit_trail nur anhängen.
 */
export function compareRevision(art: Art, oldMd: string, newMd: string): string[] {
  const errs: string[] = [];
  if (art === "impuls" || art === "ausgabe") {
    // Impulse sind humaner Input, Ausgaben ein erklärter Werkstand: beide ändern
    // sich nach der Erzeugung nicht. Eine Korrektur ist die nächste Ausgabe.
    if (oldMd.replace(/\r\n?/g, "\n") !== newMd.replace(/\r\n?/g, "\n")) {
      errs.push(art === "impuls"
        ? "humaner Impuls wurde verändert (Impulse sind unveränderlich)"
        : "bestehende Ausgabe wurde verändert (eine Korrektur ist die nächste Ausgabe A(N+1))");
    }
    return errs;
  }
  if (immutableBody(oldMd) !== immutableBody(newMd)) errs.push("Text einer bestehenden Fassung wurde überschrieben (neue Fassung als neue Version anlegen)");
  const a = splitFrontmatter(oldMd).fm, b = splitFrontmatter(newMd).fm;
  const ta = (a.audit_trail as unknown[]) ?? [], tb = (b.audit_trail as unknown[]) ?? [];
  const neueKorrektur = tb.slice(ta.length).some(e => (e as AuditEvent)?.event === "korrektur");
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (MUTABLE_FM.has(k)) continue;
    if (KORREKTUR_FM.has(k) && neueKorrektur) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) errs.push(KORREKTUR_FM.has(k)
      ? `Feld „${k}“ einer bestehenden Fassung geändert, ohne dass ein korrektur-Event im audit_trail es begründet`
      : `Feld „${k}“ einer bestehenden Fassung geändert`);
  }
  if (tb.length < ta.length || ta.some((e, i) => JSON.stringify(e) !== JSON.stringify(tb[i]))) errs.push("audit_trail wurde umgeschrieben statt ergänzt");
  return errs;
}

// ─── Abdeckung der Spannungen ───────────────────────────────────────────────

export function tensionCoverage(spec: SpannungenSpec, bestimmungen: BestimmungRecord[]): Map<string, number> {
  const latest = new Map<string, BestimmungRecord>();
  for (const b of bestimmungen) {
    const cur = latest.get(b.slug);
    if (!cur || b.version > cur.version) latest.set(b.slug, b);
  }
  const cov = new Map(spec.spannungen.map(s => [s.id, 0]));
  for (const b of latest.values()) {
    if (b.status === "verworfen") continue;
    for (const s of b.spannungen) cov.set(s, (cov.get(s) ?? 0) + 1);
  }
  return cov;
}

/** Nächste Spannung für die Werkfortschreibung: die am wenigsten abgedeckte (stabil nach Nummer). */
export function nextTension(spec: SpannungenSpec, cov: Map<string, number>): string {
  return [...spec.spannungen].sort((a, b) => (cov.get(a.id) ?? 0) - (cov.get(b.id) ?? 0) || a.nummer - b.nummer)[0].id;
}

// ─── Ausgabe: der erklärte Werkstand ────────────────────────────────────────

/**
 * Eine Ausgabe (`content/metawerk/ausgaben/A<N>.md`) kopiert keinen Text. Sie
 * zeigt auf Fassungen, die schon unveränderlich daliegen, und bündelt sie zu
 * einem Stand, den ein Mensch erklärt hat: „so stand das Metawerk am …“.
 *
 * Der Grund für diese Art: ein Werk ist nicht die Summe seiner jüngsten Teile.
 * Steht Bestimmung A auf v3 und B noch auf v1, ist der heutige Zustand eine
 * Mischung, die niemand so verantwortet hat. Erst die Ausgabe tut das — und
 * weil sie ein Akt mit einem Grund ist (`anlass`, Vorwort), trägt sie Prosa
 * und keinen Zeitstempel. Plan und Begründung: docs/metawerk-ausgaben.md.
 *
 * Eine Ausgabe wird nie geändert. Eine Rücknahme ist A(N+1), die auf die
 * ältere Fassung zeigt — sichtbar statt rückgängig, dieselbe Haltung wie das
 * fehlende `final` und die Anlagerung im Begriffsnetz.
 */
export interface AusgabeRecord {
  art: "ausgabe";
  id: string; // MWA-A<N>
  nummer: number;
  ts: string;
  herkunft: Herkunft; // human-redaktion: eine Ausgabe ist ein Autoren-Akt
  actor: string;
  vorgaenger: string | null; // MWA-A<N-1>
  anlass: string;
  /** Fassungs-Referenzen BST-<slug>@v<N>, je slug genau eine. */
  bestimmungen: string[];
  resonanzen: string[];
  impulse: string[];
  /** Abdruck des Korpus-Zustands, aus dem das Metawerk gespeist wurde. */
  grundlage_korpus: { commit: string; kuratiert: number };
  content_hash: string;
  audit_trail: AuditEvent[];
  titel: string;
  vorwort: string;
}

export function ausgabeId(nummer: number): string { return `MWA-A${nummer}`; }
export function hashAusgabe(titel: string, anlass: string, vorwort: string): string {
  return contentHashFor(titel.trim(), `${anlass.trim()}\n\n${vorwort.trim()}`);
}

/** Titel und Vorwort aus dem Body (eine Ausgabe hat keine Abschnitts-Überschriften). */
export function ausgabeBody(body: string): { titel: string; vorwort: string } {
  const m = body.match(/^#\s+(.+)$/m);
  if (!m) return { titel: "", vorwort: body.trim() };
  return { titel: m[1].trim(), vorwort: body.slice((m.index ?? 0) + m[0].length).trim() };
}

/** Mindestlänge des Anlasses: eine Ausgabe, die nicht sagt warum, ist Buchhaltung. */
export const ANLASS_MIN = 40;
/** Darunter ist das Vorwort kürzer als ein Absatz — Warnung, kein Fehler. */
export const VORWORT_KURZ = 400;

const MASCHINEN_ACTOR = /^system$|bot|pipeline|automat|agent/i;
const BESTIMMUNG_REF = /^(BST-([a-z0-9-]+))@v(\d+)$/;

export function parseBestimmungRef(ref: string): { id: string; slug: string; version: number } | null {
  const m = ref.trim().match(BESTIMMUNG_REF);
  return m ? { id: m[1], slug: m[2], version: Number(m[3]) } : null;
}

/** Was eine Ausgabe listen darf: Fassungs-Schlüssel → Status. */
export interface AusgabeKatalog {
  bestimmungen: Map<string, Status>; // "BST-<slug>@v<N>"
  resonanzen: Map<string, Status>;
  impulse: Set<string>;
}

export function ausgabeKatalog(recs: {
  impulse: ImpulsRecord[]; resonanzen: ResonanzRecord[]; bestimmungen: BestimmungRecord[];
}): AusgabeKatalog {
  return {
    bestimmungen: new Map(recs.bestimmungen.map(b => [`${b.id}@v${b.version}`, b.status])),
    resonanzen: new Map(recs.resonanzen.map(r => [r.id, r.status])),
    impulse: new Set(recs.impulse.map(i => i.id)),
  };
}

function checkAusgabeAudit(out: Problem[], id: string, actor: string, hash: string, trail: AuditEvent[] | undefined): void {
  if (!Array.isArray(trail) || trail.length === 0) { prob(out, id, "audit", "audit_trail fehlt"); return; }
  const first = trail[0];
  if (first.event !== "created") prob(out, id, "audit", "erstes Audit-Event ist nicht „created“");
  if (first.content_hash !== hash) prob(out, id, "audit", `content_hash ${hash} ≠ Audit-Hash ${first.content_hash}`);
  if (first.actor !== actor) prob(out, id, "audit", `created.actor ${first.actor} ≠ actor ${actor}`);
  if (trail.length > 1) prob(out, id, "unveraendert", "eine Ausgabe wird nie geändert: der audit_trail trägt nur das created-Event (Korrektur = nächste Ausgabe)");
}

/**
 * Prüft eine Ausgabe. Die fünf Regeln aus docs/metawerk-ausgaben.md:
 * nie geändert (compareRevision + Audit), nur Geprüftes gelistet, jede
 * Referenz existiert, Kette lückenlos (validateAusgabenKette), je slug
 * genau eine Fassung.
 *
 * Regel 2 (nur `geprueft`/`aufgenommen`) liegt auf derselben Linie wie
 * PUBLISH_STATUSES in marksen23/resonanzvernunft (scripts/lib/content.mjs).
 * Wer sie hier ändert, muss sie dort mitändern — sonst listet eine Ausgabe
 * Texte, welche die Seite nicht zeigt.
 */
export function validateAusgabe(r: AusgabeRecord, kat: AusgabeKatalog, pfadNummer?: number): Problem[] {
  const out: Problem[] = [];
  const id = r.id;
  if (!Number.isInteger(r.nummer) || r.nummer < 1) prob(out, id, "schema", "nummer muss ganze Zahl ≥ 1 sein");
  if (r.id !== ausgabeId(r.nummer)) prob(out, id, "schema", `id ${r.id} ≠ ${ausgabeId(r.nummer)}`);
  if (pfadNummer !== undefined && pfadNummer !== r.nummer) prob(out, id, "schema", `Datei A${pfadNummer} ≠ nummer ${r.nummer}`);
  if (r.nummer === 1 && r.vorgaenger) prob(out, id, "kette", "A1 hat keinen Vorgänger");
  if (r.nummer > 1 && r.vorgaenger !== ausgabeId(r.nummer - 1)) prob(out, id, "kette", `vorgaenger muss ${ausgabeId(r.nummer - 1)} sein`);
  if (!HERKUNFT_FUER.ausgabe.includes(r.herkunft)) prob(out, id, "herkunft", `herkunft „${r.herkunft}“ passt nicht zu einer Ausgabe (${HERKUNFT_FUER.ausgabe.join("|")})`);
  if (!r.actor || MASCHINEN_ACTOR.test(r.actor)) prob(out, id, "herkunft", "eine Ausgabe ist ein Autoren-Akt und braucht einen menschlichen actor");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(String(r.ts))) prob(out, id, "schema", "ts fehlt oder ist kein ISO-Zeitstempel");
  if (!r.titel?.trim()) prob(out, id, "schema", "Titel fehlt");
  else if (/:/.test(r.titel)) prob(out, id, "form", "Titel trägt ein Doppelpunkt-Etikett");
  if ((r.anlass ?? "").trim().length < ANLASS_MIN) prob(out, id, "anlass", `anlass fehlt oder ist kürzer als ${ANLASS_MIN} Zeichen (warum gibt es diese Ausgabe?)`);
  if (!r.vorwort?.trim()) prob(out, id, "vorwort", "Vorwort fehlt (eine Ausgabe erklärt sich selbst)");
  else if (r.vorwort.trim().length < VORWORT_KURZ) prob(out, id, "vorwort", `Vorwort ist kürzer als ${VORWORT_KURZ} Zeichen`, "warnung");
  const h = hashAusgabe(r.titel ?? "", r.anlass ?? "", r.vorwort ?? "");
  if (h !== r.content_hash) prob(out, id, "hash", `content_hash ${r.content_hash} ≠ berechnet ${h}`);
  const gk = r.grundlage_korpus;
  if (!gk || !/^[0-9a-f]{7,40}$/.test(String(gk.commit ?? "")) || !Number.isInteger(gk.kuratiert) || gk.kuratiert < 0) {
    prob(out, id, "grundlage", "grundlage_korpus braucht commit (Hex-SHA) und kuratiert (Anzahl) — ohne sie ist die Differenz zweier Ausgaben nicht deutbar");
  }
  // Bestimmungen: Format, Existenz, geprüft, je slug genau eine Fassung
  if (!Array.isArray(r.bestimmungen) || r.bestimmungen.length === 0) prob(out, id, "werkstand", "eine Ausgabe listet mindestens eine Bestimmungs-Fassung");
  const slugs = new Map<string, string>();
  for (const ref of r.bestimmungen ?? []) {
    const p = parseBestimmungRef(ref);
    if (!p) { prob(out, id, "werkstand", `„${ref}“ ist keine Fassungs-Referenz (BST-<slug>@v<N>)`); continue; }
    const st = kat.bestimmungen.get(ref);
    if (st === undefined) { prob(out, id, "werkstand", `Fassung ${ref} existiert nicht`); continue; }
    if (!GEPRUEFT.includes(st)) prob(out, id, "nur-geprueft", `Fassung ${ref} ist „${st}“ — eine Ausgabe listet nur ${GEPRUEFT.join("/")}`);
    const vorher = slugs.get(p.slug);
    if (vorher) prob(out, id, "werkstand", `zwei Fassungen desselben Themas: ${vorher} und ${ref} (ein Werkstand enthält von jeder Bestimmung genau eine)`);
    else slugs.set(p.slug, ref);
  }
  for (const rid of r.resonanzen ?? []) {
    const st = kat.resonanzen.get(rid);
    if (st === undefined) prob(out, id, "werkstand", `Resonanz ${rid} existiert nicht`);
    else if (!GEPRUEFT.includes(st)) prob(out, id, "nur-geprueft", `Resonanz ${rid} ist „${st}“ — eine Ausgabe listet nur ${GEPRUEFT.join("/")}`);
  }
  for (const iid of r.impulse ?? []) {
    if (!kat.impulse.has(iid)) prob(out, id, "werkstand", `Impuls ${iid} existiert nicht`);
  }
  for (const feld of ["bestimmungen", "resonanzen", "impulse"] as const) {
    const xs = r[feld] ?? [];
    if (new Set(xs).size !== xs.length) prob(out, id, "werkstand", `${feld} nennt eine ID doppelt`);
  }
  checkAusgabeAudit(out, id, r.actor, r.content_hash, r.audit_trail);
  return out;
}

/** Die Ausgaben-Kette: A1..AN lückenlos, keine Ausgabe verschwindet. */
export function validateAusgabenKette(nummern: number[]): Problem[] {
  const out: Problem[] = [];
  const sorted = [...nummern].sort((a, b) => a - b);
  if (sorted.some((n, i) => n !== i + 1)) prob(out, "metawerk", "kette", `Ausgaben-Kette lückenhaft: A${sorted.join(", A")} (erwartet A1..A${sorted.length})`);
  return out;
}

/**
 * Der prüfbare Werkstand von jetzt: je Thema die jüngste **geprüfte** Fassung,
 * dazu die geprüften Resonanzen und die Impulse, auf die sie antworten.
 * Vorbefüllung für `pnpm metawerk ausgabe` — `anlass` und Vorwort bleiben beim
 * Menschen. `offeneThemen` nennt, was die Ausgabe auslässt, weil nichts daran
 * geprüft ist; das gehört ins Vorwort und nicht in das Schweigen.
 */
export function werkstand(bestimmungen: BestimmungRecord[], resonanzen: ResonanzRecord[]): {
  bestimmungen: string[]; resonanzen: string[]; impulse: string[]; offeneThemen: string[];
} {
  const neueste = new Map<string, BestimmungRecord>();
  for (const b of bestimmungen) {
    if (!GEPRUEFT.includes(b.status)) continue;
    const cur = neueste.get(b.slug);
    if (!cur || b.version > cur.version) neueste.set(b.slug, b);
  }
  const res = resonanzen.filter(r => GEPRUEFT.includes(r.status));
  return {
    bestimmungen: [...neueste.values()].sort((a, b) => a.slug.localeCompare(b.slug)).map(b => `${b.id}@v${b.version}`),
    resonanzen: res.map(r => r.id).sort(),
    impulse: [...new Set(res.map(r => r.impuls_id))].sort(),
    offeneThemen: [...new Set(bestimmungen.map(b => b.slug))].filter(s => !neueste.has(s)).sort(),
  };
}
