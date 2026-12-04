/**
 * similarity.ts — Cosine-Ranking über bereits geladene Vektoren.
 * Rein, ohne I/O: die Router-Schicht lädt die Korpora und embeddet die Anfrage.
 */
import { cosineSim } from "./embeddingClient.js";

export interface ScoredHit {
  id: string;
  score: number;
}

export function topSimilar(
  query: number[],
  entries: Array<{ id: string; vector?: number[] | null }>,
  opts: { minScore: number; limit: number },
): ScoredHit[] {
  const scored: ScoredHit[] = [];
  for (const e of entries) {
    const v = e.vector;
    if (!v || v.length === 0) continue;
    const score = cosineSim(query, v);
    if (score < opts.minScore) continue;
    scored.push({ id: e.id, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(0, opts.limit));
}

export interface WerkChapterHit {
  /** Kapitel-ID — ein Treffer pro Kapitel (bester Chunk). */
  id: string;
  score: number;
  chunkId: string;
  text: string;
}

/** Bester Chunk je Kapitel, dann die stärksten Kapitel. Entspricht der
 *  bisherigen Client-Suche in search/sources/chapters.ts. */
export function topWerkChapters(
  query: number[],
  chunks: Array<{ id: string; chapter: string; text: string; embedding?: number[] | null }>,
  opts: { minScore: number; limit: number },
): WerkChapterHit[] {
  const best = new Map<string, WerkChapterHit>();
  for (const c of chunks) {
    if (!c.embedding || c.embedding.length === 0) continue;
    const score = cosineSim(query, c.embedding);
    if (score < opts.minScore) continue;
    const prev = best.get(c.chapter);
    if (!prev || score > prev.score) {
      best.set(c.chapter, { id: c.chapter, score, chunkId: c.id, text: c.text });
    }
  }
  return Array.from(best.values()).sort((a, b) => b.score - a.score).slice(0, Math.max(0, opts.limit));
}

export interface PublicWerkChunk {
  id: string;
  chapter: string;
  part: string;
  position: number;
  text: string;
  chapterTitle?: string;
}

export interface WerkPassageHit {
  id: string;
  chapter: string;
  chapterTitle: string;
  text: string;
  score: number;
}

/**
 * Einzelne Werk-Stellen, stärkste zuerst. Dieselbe Cosine-Ordnung wie der
 * Werk-Teil von scripts/eval-rag.ts (dort mal 1.05, das ändert die Reihenfolge
 * unter den Stellen nicht).
 */
export function topWerkPassages(
  query: number[],
  chunks: Array<{ id: string; chapter: string; text: string; chapterTitle?: string; embedding?: number[] | null }>,
  opts: { minScore: number; limit: number; exceptId?: string },
): WerkPassageHit[] {
  const scored: WerkPassageHit[] = [];
  for (const c of chunks) {
    if (opts.exceptId && c.id === opts.exceptId) continue;
    if (!c.embedding || c.embedding.length === 0) continue;
    const score = cosineSim(query, c.embedding);
    if (score < opts.minScore) continue;
    scored.push({
      id: c.id,
      chapter: c.chapter,
      chapterTitle: c.chapterTitle ?? "",
      text: c.text,
      score,
    });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, Math.max(0, opts.limit));
}

/** Anteil der Anfragen, deren erwartete Stelle in den ersten drei Treffern liegt. */
export function top3HitRate(rankedIds: string[][], expectedIds: string[][]): number {
  const n = Math.min(rankedIds.length, expectedIds.length);
  if (n === 0) return 1;
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const top = new Set(rankedIds[i].slice(0, 3));
    if (expectedIds[i].some(id => top.has(id))) hits += 1;
  }
  return hits / n;
}

/** Lesetext ohne Vektor. `embedding` darf nicht in der Antwort stehen. */
export function chunkForReader(c: {
  id: string;
  chapter: string;
  part: string;
  position: number;
  text: string;
  chapterTitle?: string;
}): PublicWerkChunk {
  const out: PublicWerkChunk = {
    id: c.id,
    chapter: c.chapter,
    part: c.part,
    position: c.position,
    text: c.text,
  };
  if (c.chapterTitle) out.chapterTitle = c.chapterTitle;
  return out;
}
