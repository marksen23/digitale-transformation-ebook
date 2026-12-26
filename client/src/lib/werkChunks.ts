/**
 * werkChunks.ts — geteilte Typen + Chunk-Helfer für den Werk-Reader.
 *
 * `chapterBlocks` ist die einzige Stelle, die aus Buchtext und Chunks die
 * Anzeige des Readers macht.
 */

export interface EbookChapter {
  id: string;
  title: string;
  subtitle: string | null;
  chapter: number | null;
  part: string;
  partTitle: string;
  content: string;
}

export interface EbookFile {
  meta: { title: string; subtitle: string; author: string; date: string; copyright: string };
  parts: Array<{ id: string; title: string; subtitle?: string }>;
  chapters: EbookChapter[];
}

export interface WerkChunk {
  id: string;
  chapter: string;
  part: string;
  position: number;
  text: string;
  chapterTitle?: string;
  /** 3072-dim Embedding — der Löwenanteil der Dateigröße; nur die semantische Suche liest es. */
  embedding?: number[];
}

export interface WerkChunksFile {
  chunkCount: number;
  chunks: WerkChunk[];
}

// Kapiteltext ohne Embeddings. Der Server liefert nur das angefragte Kapitel
// (`/api/werk/chunks`) bzw. eine id→Kapitel-Karte (`/api/werk/chunk-map`).
const chapterCache = new Map<string, WerkChunk[]>();
const chapterInflight = new Map<string, Promise<WerkChunk[] | null>>();

export function loadWerkChapterChunks(chapterId: string): Promise<WerkChunk[] | null> {
  const cached = chapterCache.get(chapterId);
  if (cached) return Promise.resolve(cached);
  const pending = chapterInflight.get(chapterId);
  if (pending) return pending;
  const job = fetch(`/api/werk/chunks?chapter=${encodeURIComponent(chapterId)}`)
    .then(r => r.ok ? r.json() as Promise<{ chunks?: WerkChunk[] }> : null)
    .then(data => {
      chapterInflight.delete(chapterId);
      if (!data?.chunks) return null;
      chapterCache.set(chapterId, data.chunks);
      return data.chunks;
    })
    .catch(() => {
      chapterInflight.delete(chapterId);
      return null;
    });
  chapterInflight.set(chapterId, job);
  return job;
}

let chunkIndexPromise: Promise<Map<string, string> | null> | null = null;

/** id → chapter, ohne Chunk-Text und ohne Vektoren. Für „Zur Passage". */
export function loadWerkChunkIndex(): Promise<Map<string, string> | null> {
  if (!chunkIndexPromise) {
    chunkIndexPromise = fetch("/api/werk/chunk-map")
      .then(r => r.ok ? r.json() as Promise<{ chunks?: Array<{ id: string; chapter: string }> }> : null)
      .then(data => {
        if (!data?.chunks) { chunkIndexPromise = null; return null; }
        const map = new Map<string, string>();
        for (const c of data.chunks) map.set(c.id, c.chapter);
        return map;
      })
      .catch(() => { chunkIndexPromise = null; return null; });
  }
  return chunkIndexPromise;
}

export interface WerkBlock {
  kind: "heading" | "paragraph";
  /** Überschriftenebene aus dem Buchtext (3 oder 4), nur bei `heading`. */
  level?: 3 | 4;
  text: string;
  /** RAG-Chunk, an dem Resonanzen, Randnotizen und Permalinks hängen. */
  chunkId?: string;
}

/** Buchtext ohne Leerraum, mit Rückverweis auf die Position im Original. */
function squeeze(text: string): { flat: string; at: number[] } {
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue;
    flat += text[i];
    at.push(i);
  }
  return { flat, at };
}

const PROBE = 24;

/** Findet einen Chunk im Buchtext. Der Chunker lässt Sätze unter 10 Zeichen
 *  aus; dann stimmen nur Anfang und Ende überein, und das genügt. */
function locate(flat: string, chunk: string, from: number): [number, number] | null {
  const exact = flat.indexOf(chunk, from);
  if (exact >= 0) return [exact, exact + chunk.length];
  const start = flat.indexOf(chunk.slice(0, PROBE), from);
  if (start < 0) return null;
  const tail = chunk.slice(-PROBE);
  const end = flat.indexOf(tail, start);
  if (end < 0 || end + tail.length - start > chunk.length * 1.5) return null;
  return [start, end + tail.length];
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** Zwischenüberschrift: `###`-Zeile oder eine kurze Zeile ohne Satzende. */
function headingOf(paragraph: string): { level: 3 | 4; text: string } | null {
  const text = paragraph.trim();
  const marked = /^(#{1,6})\s+(.+)$/.exec(text);
  if (marked) return { level: marked[1].length >= 4 ? 4 : 3, text: oneLine(marked[2]) };
  if (text.length < 80 && !text.includes("\n") && /^[A-ZÄÖÜ\d]/.test(text) && !/[.:,;!?]$/.test(text)) {
    return { level: 3, text: oneLine(text) };
  }
  return null;
}

/**
 * Kapiteltext als Blöcke für die Anzeige.
 *
 * Quelle ist immer der Buchtext; die RAG-Chunks liefern nur die Anker. Früher
 * wurden die Chunks selbst angezeigt. Der Chunker verwirft aber Absätze unter
 * 80 Zeichen, und so fehlten im Reader Zwischenüberschriften und Einträge des
 * Literaturverzeichnisses. Zusage: Jedes Zeichen des Kapitels steht in genau
 * einem Block, auch wenn Chunks fehlen, veralten oder nicht auffindbar sind.
 */
export function chapterBlocks(content: string, chunks: Pick<WerkChunk, "id" | "text">[]): WerkBlock[] {
  const { flat, at } = squeeze(content);
  const blocks: WerkBlock[] = [];

  const push = (raw: string, chunkId?: string) => {
    for (const part of raw.split(/\n\s*\n/)) {
      if (!part.trim()) continue;
      // `###`-Zeile und Fließtext können ohne Leerzeile aufeinander folgen.
      const lead = /^\s*(#{1,6}\s+[^\n]+)\n([\s\S]*\S[\s\S]*)$/.exec(part);
      for (const piece of lead ? [lead[1], lead[2]] : [part]) {
        const heading = headingOf(piece);
        blocks.push(heading ? { kind: "heading", ...heading } : { kind: "paragraph", text: oneLine(piece) });
      }
    }
    if (!chunkId) return;
    // Der Anker gehört an den Fließtext des Chunks, sonst an die Überschrift.
    const last = blocks[blocks.length - 1];
    if (last) last.chunkId = chunkId;
  };

  let shown = 0;      // bis hier (ohne Leerraum) ist der Text ausgegeben
  let searchFrom = 0; // Chunks überlappen: ab dem Anfang des vorigen suchen
  for (const chunk of chunks) {
    const hit = locate(flat, squeeze(chunk.text).flat, searchFrom);
    if (!hit) continue; // sein Text erscheint in der nächsten Lücke
    const [start, end] = hit;
    searchFrom = start;
    if (end <= shown) continue;
    const from = Math.max(start, shown);
    if (from > shown) {
      const gap = content.slice(at[shown], at[from - 1] + 1);
      const before = shown > 0 ? content.slice(at[shown - 1] + 1, at[shown]) : "\n\n";
      const previous = blocks[blocks.length - 1];
      if (previous?.kind === "paragraph" && !/\n\s*\n/.test(before) && !/\n\s*\n/.test(gap)) {
        previous.text += ` ${oneLine(gap)}`; // ausgelassener Kurzsatz im selben Absatz
      } else {
        push(gap);
      }
    }
    push(content.slice(at[from], at[end - 1] + 1), chunk.id);
    shown = end;
  }
  if (shown < flat.length) push(content.slice(at[shown]));
  return blocks;
}
