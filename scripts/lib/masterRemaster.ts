/**
 * masterRemaster.ts — reine Re-Master-Regeln für `/api/admin/synthesize-master`.
 *
 * Der Admin-Pfad schreibt das Master-Markdown neu. Ohne diese Regeln fällt
 * `auto_published` weg (Frontmatter → Index-Feld `autoPublished`), und ein
 * zurückgezogener Master könnte über eine neue ID wieder auftauchen.
 *
 * Schema: nur `auto_published: true` im Frontmatter. Der Index-Builder mappt
 * das auf `autoPublished`. Felder wie autoPublishedAt / autoPublishScore
 * existieren nicht.
 */
import { createHash } from "node:crypto";
import { parseFrontmatter } from "./frontmatter.js";

export interface PreviousMasterMeta {
  id: string;
  autoPublished: boolean;
  status: string;
  anchor: string;
}

export interface WithdrawnLookup {
  /** false = Liste nicht lesbar; dann niemals auto-publizieren. */
  known: boolean;
  masterIds: readonly string[];
}

/** true nur bei explizitem `auto_published: true` (boolean oder String). */
export function isAutoPublishedFlag(value: unknown): boolean {
  return value === true || value === "true";
}

/** Index-Builder-Bedingung: Frontmatter → `autoPublished`. */
export function autoPublishedFromFrontmatter(fm: Record<string, unknown>): boolean {
  return isAutoPublishedFlag(fm.auto_published);
}

export function parsePreviousMaster(content: string): PreviousMasterMeta | null {
  const { fm } = parseFrontmatter(content);
  const id = typeof fm.id === "string" ? fm.id.trim() : "";
  if (!id) return null;
  return {
    id,
    autoPublished: autoPublishedFromFrontmatter(fm),
    status: typeof fm.status === "string" && fm.status.trim() ? fm.status.trim() : "raw",
    anchor: typeof fm.anchor === "string" ? fm.anchor.trim() : "",
  };
}

/**
 * Withdrawn-Liste speichert Master-IDs. Zusätzlich den Anker prüfen, falls
 * eine Sperre dort landet — ein zurückgezogener Master darf nie erneut
 * automatisch veröffentlicht werden.
 */
export function isMasterWithdrawn(opts: {
  masterId?: string | null;
  anchor?: string | null;
  withdrawn: WithdrawnLookup;
}): boolean {
  if (!opts.withdrawn.known) return false;
  const held = new Set(opts.withdrawn.masterIds);
  if (opts.masterId && held.has(opts.masterId)) return true;
  if (opts.anchor && held.has(opts.anchor)) return true;
  return false;
}

/**
 * `auto_published` nur übernehmen, wenn der Vorgänger es trug UND weder
 * Master-ID noch Anker auf der Withdrawn-Liste stehen. Unbekannte Liste:
 * nicht übernehmen (kein stilles Wieder-Veröffentlichen).
 */
export function shouldCarryAutoPublished(opts: {
  previous: PreviousMasterMeta | null;
  withdrawn: WithdrawnLookup;
}): boolean {
  if (!opts.withdrawn.known) return false;
  if (!opts.previous?.autoPublished) return false;
  if (isMasterWithdrawn({
    masterId: opts.previous.id,
    anchor: opts.previous.anchor,
    withdrawn: opts.withdrawn,
  })) return false;
  return true;
}

export function masterContentHash(prompt: string, response: string): string {
  return createHash("sha256")
    .update(prompt)
    .update("\n---\n")
    .update(response)
    .digest("hex")
    .slice(0, 16);
}

export function newAdminMasterId(anchor: string, now: string): string {
  return `MASTER-${createHash("sha256").update(anchor + now).digest("hex").slice(0, 8).toUpperCase()}`;
}

/**
 * Baut das Master-Markdown für den Admin-Synthese-Pfad.
 * Re-Master: dieselbe ID (Permalinks + Withdrawn-Liste), `auto_published`
 * nur nach `shouldCarryAutoPublished`. Zurückgezogene Master bleiben `raw`
 * und ohne Auto-Publish-Flag.
 */
export function buildAdminMasterMarkdown(opts: {
  endpoint: string;
  anchor: string;
  now: string;
  variantIds: string[];
  synthesisText: string;
  model: string;
  previous: PreviousMasterMeta | null;
  withdrawn: WithdrawnLookup;
}): { markdown: string; masterId: string; autoPublished: boolean; status: string } {
  const previous = opts.previous;
  const reMaster = previous !== null;
  const masterId = previous ? previous.id : newAdminMasterId(opts.anchor, opts.now);
  const withdrawn = previous !== null && isMasterWithdrawn({
    masterId: previous.id,
    anchor: previous.anchor || opts.anchor,
    withdrawn: opts.withdrawn,
  });
  const autoPublished = shouldCarryAutoPublished({
    previous,
    withdrawn: opts.withdrawn,
  });
  const status = withdrawn && previous
    ? (previous.status === "published" ? "raw" : previous.status)
    : "published";
  const variantIds = opts.variantIds;
  const masterPrompt = `Synthese von ${variantIds.length} Varianten zu: ${opts.anchor}`;
  const masterHash = masterContentHash(masterPrompt, opts.synthesisText);
  const auditEvent = [
    `  - event: ${reMaster ? "re-synthesized" : "synthesized"}`,
    `    ts: ${opts.now}`,
    `    actor: admin`,
    `    source_ids: [${variantIds.join(", ")}]`,
  ].join("\n");
  const nodeIds = (opts.anchor.split(":")[1] ?? "").split("+").join(", ");
  const lines = [
    `---`,
    `id: ${masterId}`,
    `ts: ${opts.now}`,
    `created_at: ${opts.now}`,
    `endpoint: ${opts.endpoint}`,
    `anchor: ${opts.anchor}`,
    `is_master: true`,
    `master_of: [${variantIds.join(", ")}]`,
    `variant_count: ${variantIds.length}`,
    `nodeIds: [${nodeIds}]`,
    `status: ${status}`,
  ];
  if (autoPublished) lines.push(`auto_published: true`);
  lines.push(
    `content_hash: ${masterHash}`,
    `llm: ${opts.model}`,
    `audit_trail:`,
    auditEvent,
    `---`,
    ``,
    `## Frage`,
    ``,
    masterPrompt,
    ``,
    `## Antwort`,
    ``,
    opts.synthesisText,
    ``,
  );
  return { markdown: lines.join("\n"), masterId, autoPublished, status };
}
