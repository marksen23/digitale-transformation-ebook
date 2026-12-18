/**
 * Reine Prüfregeln des Resonanz-Validators. Die Dateisuche und der Report
 * bleiben in scripts/validate-resonanzen.ts; hier liegt nur, was ohne IO
 * entscheidet.
 */
import { contentHashFor } from "./resonanzen-utils.js";

const CORPUS_BUCKETS = ["raw", "published", "master"] as const;

/** Dialog-Schwerpunkte, die unter master/ als nodeId stehen, aber keine Begriffe sind. */
export const DIALOG_SCHWERPUNKT_IDS: ReadonlySet<string> = new Set(["freier", "weiterdenken"]);

/** raw/, published/ und master/ sind gültige Ablagen für denselben Endpoint. */
export function pathMatchesEndpoint(filePath: string, endpoint: string): boolean {
  return CORPUS_BUCKETS.some(bucket =>
    filePath.startsWith(`content/resonanzen/${bucket}/${endpoint}/`),
  );
}

/** Kapitel-IDs aus ebook_structured.json (`chapters[].id`). */
export function chapterIdsFromEbook(data: unknown): Set<string> {
  const ids = new Set<string>();
  if (!data || typeof data !== "object") return ids;
  const chapters = (data as { chapters?: unknown }).chapters;
  if (!Array.isArray(chapters)) return ids;
  for (const chapter of chapters) {
    if (!chapter || typeof chapter !== "object") continue;
    const id = (chapter as { id?: unknown }).id;
    if (typeof id === "string" && id.length > 0) ids.add(id);
  }
  return ids;
}

/**
 * Kanon-Begriffe gelten überall. Kapitel-IDs und die Dialog-Schwerpunkte
 * `freier` / `weiterdenken` nur in Dateien unter `master/` — dort sind sie
 * der Anker der Synthese, kein Begriff aus dem Netz.
 */
export function nodeIdIsKnown(
  filePath: string,
  nodeId: string,
  canonIds: ReadonlySet<string>,
  chapterIds: ReadonlySet<string>,
): boolean {
  if (canonIds.has(nodeId)) return true;
  if (!filePath.startsWith("content/resonanzen/master/")) return false;
  return chapterIds.has(nodeId) || DIALOG_SCHWERPUNKT_IDS.has(nodeId);
}

/**
 * Getrimmter Hash, und für `model: editorial` zusätzlich die Variante mit
 * einem abschließenden Zeilenumbruch der Antwort. Sechs redaktionelle
 * Einträge wurden so gehasht; die Quelldateien bleiben unverändert.
 */
export function hashesMatchContent(
  expected: string,
  prompt: string,
  response: string,
  model: string,
): boolean {
  if (contentHashFor(prompt, response) === expected) return true;
  return model === "editorial" && contentHashFor(prompt, `${response}\n`) === expected;
}

export function normalizeDuplicateText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export interface DuplicateIdentity {
  endpoint?: string;
  anchor?: string;
  prompt?: string;
  response?: string;
  content_hash?: string;
}

/**
 * Dieselbe Frage mit einer anderen Antwort ist keine Dublette.
 * Fehlt der Antworttext, trägt der Schlüssel ihren Hash.
 */
export function duplicateGroupKey(entry: DuplicateIdentity): string {
  const answer = entry.response != null && entry.response.trim() !== ""
    ? normalizeDuplicateText(entry.response)
    : String(entry.content_hash ?? "");
  return [
    entry.endpoint ?? "",
    entry.anchor ?? "",
    normalizeDuplicateText(entry.prompt ?? ""),
    answer,
  ].join("|");
}
