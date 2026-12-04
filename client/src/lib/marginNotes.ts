/**
 * Rand der Werk-Seite: Erkenntnisse und Dialogfäden, die an einem Absatz
 * hängen, plus der Permalink und der Zitiersatz dieser Stelle.
 */
import { buildDialogThreads, type PublicDialogEntry } from "@/lib/dialogThreads";

export interface MarginErkenntnis {
  id: string;
  kernsatz: string;
  answerId: string;
  questionSourceId: string;
  actor?: string;
}

export interface MarginThread {
  id: string;
  conceptId: string;
  question: string;
  steps: number;
}

export function paragraphAnchor(chunkId: string): string {
  const safe = chunkId.replace(/[^A-Za-z0-9_-]/g, "");
  return `absatz-${safe || "stelle"}`;
}

export function paragraphPermalink(chapterId: string, chunkId: string, origin = ""): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/werk/${encodeURIComponent(chapterId)}#${paragraphAnchor(chunkId)}`;
}

/** Stabil, wenn der Server keine Chunk-Ids liefert. Hängt am Wortlaut. */
export function fallbackParagraphId(chapterId: string, text: string): string {
  let hash = 0;
  const source = `${chapterId}\n${text}`;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash, 31) + source.charCodeAt(i) | 0;
  return `${chapterId}-p${(hash >>> 0).toString(36)}`;
}

export function citeStelle(opts: { text: string; chapterTitle: string; url: string }): string {
  const flat = opts.text.replace(/\s+/g, " ").trim();
  const shown = flat.length > 280 ? `${flat.slice(0, 277).replace(/\s+\S*$/, "")}…` : flat;
  return `„${shown}"\n— ${opts.chapterTitle}, Resonanzvernunft. ${opts.url}`;
}

function chunkIdsOf(entry: PublicDialogEntry): string[] {
  const ids: string[] = [];
  const direct = entry.contextMeta?.passage_chunk_id;
  if (typeof direct === "string" && direct) ids.push(direct);
  const passages = entry.contextMeta?.werk_passages;
  if (Array.isArray(passages)) {
    for (const passage of passages) {
      const id = (passage as { id?: unknown })?.id;
      if (typeof id === "string" && id) ids.push(id);
    }
  }
  return ids;
}

export function erkenntnisseByChunk(
  entries: PublicDialogEntry[],
  erkenntnisse: MarginErkenntnis[],
): Map<string, MarginErkenntnis[]> {
  const chunksByEntry = new Map<string, string[]>();
  for (const entry of entries) chunksByEntry.set(entry.id, chunkIdsOf(entry));
  const map = new Map<string, MarginErkenntnis[]>();
  for (const satz of erkenntnisse) {
    const chunks = new Set<string>([
      ...(chunksByEntry.get(satz.answerId) ?? []),
      ...(chunksByEntry.get(satz.questionSourceId) ?? []),
    ]);
    for (const chunkId of chunks) {
      const list = map.get(chunkId) ?? [];
      if (!list.some(item => item.id === satz.id)) list.push(satz);
      map.set(chunkId, list);
    }
  }
  return map;
}

export function threadsByChunk(entries: PublicDialogEntry[]): Map<string, MarginThread[]> {
  const chunksByEntry = new Map<string, string[]>();
  const concepts = new Set<string>();
  for (const entry of entries) {
    chunksByEntry.set(entry.id, chunkIdsOf(entry));
    for (const id of entry.nodeIds ?? []) concepts.add(id);
  }
  const map = new Map<string, MarginThread[]>();
  for (const conceptId of concepts) {
    for (const thread of buildDialogThreads(entries, conceptId)) {
      const note: MarginThread = {
        id: thread.id,
        conceptId,
        question: thread.steps[0]?.question ?? "",
        steps: thread.steps.length,
      };
      const chunks = new Set<string>();
      for (const step of thread.steps) {
        for (const chunkId of chunksByEntry.get(step.id) ?? []) chunks.add(chunkId);
      }
      for (const chunkId of chunks) {
        const list = map.get(chunkId) ?? [];
        if (!list.some(item => item.id === note.id)) list.push(note);
        map.set(chunkId, list);
      }
    }
  }
  return map;
}
