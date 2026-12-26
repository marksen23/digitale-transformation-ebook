/**
 * store.ts — Dateizugriff des Metawerks: Kontext (Grundwerk, Begriffsnetz,
 * Korpus) laden, Datensätze lesen, neue Datensätze schreiben (nie
 * überschreiben) und Statuswechsel nur im Frontmatter vermerken.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stringify as stringifyYaml } from "yaml";
import { NODES, PRINZIP_GROUPS } from "../../../client/src/data/conceptGraph.js";
import { parseFrontmatter as parseCorpusFm, extractFrageAntwort } from "../../../shared/frontmatter.js";
import { splitFrontmatter } from "./spec.js";
import {
  parseRecord, ankerFingerprints, parseAnker, resolveWerkViaFingerprint, type AnkerKontext, type Art, type AuditEvent, type AusgabeRecord, type BestimmungRecord, type ImpulsRecord,
  type ResonanzRecord, type Status, canTransition,
} from "./schema.js";
import type { Doc } from "./retrieval.js";

const __filename = fileURLToPath(import.meta.url);
export const ROOT = path.resolve(path.dirname(__filename), "../../..");
export const MW = path.join(ROOT, "content/metawerk");
export const DIRS = {
  impulse: path.join(MW, "impulse"),
  resonanzen: path.join(MW, "resonanzen"),
  bestimmungen: path.join(MW, "bestimmungen"),
  ausgaben: path.join(MW, "ausgaben"),
};

export interface WerkChunk { id: string; chapter: string; part: string; chapterTitle?: string; text: string; embedding?: number[] }
export interface KorpusEntry { id: string; endpoint: string; anchor: string; status: string; prompt: string; response: string; is_master?: boolean }
export interface Erkenntnis { id: string; kernsatz: string; conceptAnchor?: string | null; answerId?: string }

export interface Kontext {
  werk: WerkChunk[];
  korpus: KorpusEntry[];
  erkenntnisse: Erkenntnis[];
  begriffe: Array<{ id: string; label: string; description: string }>;
  korpusEmbeddings: Map<string, number[]> | null;
}

function readJson<T>(rel: string): T {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")) as T;
}

export function loadKontext(opts: { embeddings?: boolean } = {}): Kontext {
  const werk = readJson<{ chunks: WerkChunk[] }>("client/public/werk-chunks.json").chunks
    .map(c => ({ ...c, embedding: opts.embeddings ? c.embedding : undefined }));
  const korpus = readJson<{ entries: KorpusEntry[] }>("client/public/resonanzen-index.json").entries;
  const erkenntnisse = readJson<{ erkenntnisse: Erkenntnis[] }>("client/public/resonanzen-erkenntnisse.json").erkenntnisse;
  const begriffe = [
    ...NODES.map(n => ({ id: n.id, label: n.fullLabel || n.label.replace(/-?\n/g, ""), description: n.description })),
    ...PRINZIP_GROUPS.map(g => ({ id: g.id, label: g.label, description: g.description })),
  ];
  let korpusEmbeddings: Map<string, number[]> | null = null;
  if (opts.embeddings) {
    const e = readJson<{ embeddings: Record<string, number[]> }>("client/public/resonanzen-embeddings.json").embeddings;
    korpusEmbeddings = new Map(Object.entries(e));
  }
  return { werk, korpus, erkenntnisse, begriffe, korpusEmbeddings };
}

// ─── Datensätze ─────────────────────────────────────────────────────────────

export interface RecordFile<T> { file: string; md: string; rec: T }

function listMd(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return listMd(p);
    return d.name.endsWith(".md") && d.name !== "README.md" ? [p] : [];
  }).sort();
}

export function loadRecords(): {
  impulse: RecordFile<ImpulsRecord>[];
  resonanzen: RecordFile<ResonanzRecord>[];
  bestimmungen: RecordFile<BestimmungRecord>[];
  ausgaben: RecordFile<AusgabeRecord>[];
} {
  const read = <T>(art: Art, dir: string) => listMd(dir).map(file => {
    const md = fs.readFileSync(file, "utf8");
    return { file, md, rec: parseRecord(art, md) as T };
  });
  return {
    impulse: read<ImpulsRecord>("impuls", DIRS.impulse),
    resonanzen: read<ResonanzRecord>("resonanz", DIRS.resonanzen),
    bestimmungen: read<BestimmungRecord>("bestimmung", DIRS.bestimmungen),
    // Ausgaben nach Nummer, nicht nach Dateiname (A10 käme sonst vor A2).
    ausgaben: read<AusgabeRecord>("ausgabe", DIRS.ausgaben).sort((a, b) => a.rec.nummer - b.rec.nummer),
  };
}

export function ankerKontext(k: Kontext, recs: ReturnType<typeof loadRecords>): AnkerKontext {
  return {
    werkChunks: new Set(k.werk.map(c => c.id)),
    werkTexte: new Map(k.werk.map(c => [c.id, c.text])),
    begriffe: new Set(k.begriffe.map(b => b.id)),
    korpus: new Map(k.korpus.map(e => [e.id, e.status])),
    erkenntnisse: new Set(k.erkenntnisse.map(e => e.id)),
    metawerkResonanzen: new Map(recs.resonanzen.map(r => [r.rec.id, r.rec.status])),
    impulse: new Map(recs.impulse.map(r => [r.rec.id, r.rec])),
  };
}

/** Schreibt eine NEUE Datei. Existiert sie schon, bricht es ab (nie überschreiben). */
export function writeNew(file: string, md: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, md, { encoding: "utf8", flag: "wx" });
}

/**
 * Statuswechsel: ändert nur `status` und hängt ein Audit-Event an. Der Body
 * bleibt Byte für Byte, wie er ist.
 */
export function changeStatus(md: string, to: Status, actor: string, notiz: string | undefined, ts: string): string {
  const s = md.replace(/\r\n?/g, "\n");
  const m = s.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error("Frontmatter fehlt");
  const { fm } = splitFrontmatter(s);
  const from = fm.status as Status;
  if (!canTransition(from, to)) throw new Error(`Übergang ${from} → ${to} ist nicht erlaubt`);
  if (!actor || actor === "system") throw new Error("Statuswechsel braucht einen menschlichen --actor");
  const ev: AuditEvent = { event: "status-changed", ts, actor, from, to, ...(notiz ? { notiz } : {}) };
  const next = { ...fm, status: to, audit_trail: [...((fm.audit_trail as AuditEvent[]) ?? []), ev] };
  return `---\n${stringifyYaml(next, { lineWidth: 0 }).trimEnd()}\n---\n${m[2]}`;
}

/**
 * Referenzkorrektur: stellt werk:-Anker eines bestehenden Datensatzes um
 * (`mapping`: werk:alt → werk:neu), schreibt die Text-Fingerabdrücke aller
 * werk:-Anker neu und hängt ein korrektur-Event an. Der Body, status, Hash
 * und alle anderen Felder bleiben unverändert (content_hash zählt nur Text,
 * nicht Anker). Liefert null, wenn sich nichts ändert.
 */
export function korrigiereAnker(md: string, mapping: Map<string, string>, ctx: AnkerKontext, actor: string, notiz: string, ts: string): string | null {
  const s = md.replace(/\r\n?/g, "\n");
  const m = s.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error("Frontmatter fehlt");
  const { fm } = splitFrontmatter(s);
  const alt = (fm.anker as string[] | undefined) ?? [];
  const neu = [...new Set(alt.map(a => mapping.get(a) ?? a))];
  const fps = ankerFingerprints(neu, ctx);
  const gleicheAnker = JSON.stringify(alt) === JSON.stringify(neu);
  const gleicheFp = JSON.stringify(fm.anker_fingerprints ?? undefined) === JSON.stringify(fps);
  if (gleicheAnker && gleicheFp) return null;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fm)) {
    if (k === "anker_fingerprints") continue;
    next[k] = k === "anker" ? neu : v;
    if (k === "anker" && fps) next.anker_fingerprints = fps;
  }
  const ev: AuditEvent = { event: "korrektur", ts, actor, content_hash: String(fm.content_hash), notiz };
  next.audit_trail = [...((fm.audit_trail as AuditEvent[]) ?? []), ev];
  return `---\n${stringifyYaml(next, { lineWidth: 0 }).trimEnd()}\n---\n${m[2]}`;
}

/** Für `validate --fix-anchors`: fehlende werk:-Anker eines Datensatzes über den Fingerabdruck auflösen. */
export function ankerMappingPerFingerprint(fm: Record<string, unknown>, ctx: AnkerKontext): Map<string, string> {
  const out = new Map<string, string>();
  const fps = (fm.anker_fingerprints ?? {}) as Record<string, { fp: string; anfang: string }>;
  for (const a of (fm.anker as string[] | undefined) ?? []) {
    const p = parseAnker(a);
    if (p?.typ !== "werk" || ctx.werkChunks.has(p.id)) continue;
    const neu = resolveWerkViaFingerprint(fps[a], ctx);
    if (neu) out.set(a, `werk:${neu.id}`);
  }
  return out;
}

// ─── Korpus-Hilfen ──────────────────────────────────────────────────────────

/** Sucht die MD-Datei eines Korpus-Eintrags (content/resonanzen/raw/**). */
export function findCorpusFile(id: string): string | null {
  const root = path.join(ROOT, "content/resonanzen/raw");
  const stack = [root];
  while (stack.length) {
    const d = stack.pop()!;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name.endsWith(`-${id}.md`)) return p;
    }
  }
  return null;
}

export function corpusHumanQuestion(id: string): { text: string; endpoint: string } {
  const f = findCorpusFile(id);
  if (!f) throw new Error(`Korpus-Eintrag ${id} nicht gefunden`);
  const raw = fs.readFileSync(f, "utf8");
  const { fm, body } = parseCorpusFm(raw);
  const endpoint = String(fm.endpoint ?? "");
  if (!["dialog", "chapter", "passage"].includes(endpoint)) throw new Error(`Endpoint ${endpoint}: Frage ist kein Leser-Impuls`);
  if (String(fm.is_master ?? "") === "true") throw new Error("Master-Synthese ist kein humaner Impuls");
  const meta = (fm.context_meta ?? {}) as Record<string, unknown>;
  if (String(meta.origin ?? "") === "editorial") throw new Error("redaktionelle Anschlussfrage ist kein Leser-Impuls");
  return { text: extractFrageAntwort(body).prompt, endpoint };
}

// ─── Dokumente für die Rückbindung ──────────────────────────────────────────

const THEORIE = new Set(["teil4", "teil5", "teil6", "teil7", "glossar", "schluss"]);

export function werkDocs(k: Kontext): Doc[] {
  return k.werk.filter(c => c.text.length > 200).map(c => ({
    id: c.id, text: c.text, weight: THEORIE.has(c.part) ? 1.25 : 1, embedding: c.embedding,
  }));
}

export function begriffDocs(k: Kontext): Doc[] {
  return k.begriffe.map(b => ({ id: b.id, text: `${b.label} ${b.label} ${b.description}` }));
}

/** Nur geprüfter Korpus (approved/published), ohne Übersetzungen — wie der Server-RAG. */
export function korpusDocs(k: Kontext): Doc[] {
  return k.korpus
    .filter(e => (e.status === "approved" || e.status === "published") && e.endpoint !== "translate")
    .map(e => ({ id: e.id, text: `${e.prompt}\n${e.response}`.replace(/[#*_>`]/g, ""), embedding: k.korpusEmbeddings?.get(e.id) }));
}

export function erkDocs(k: Kontext): Doc[] {
  return k.erkenntnisse.map(e => ({ id: e.id, text: e.kernsatz }));
}
