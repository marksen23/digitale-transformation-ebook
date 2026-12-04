/**
 * Landeseiten für Kapitel und Begriffe: eigener Titel, eigene Beschreibung,
 * interne Links. Keine Domain- oder Redirect-Änderung.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EDGES, NODES, type ConceptNode } from "../../client/src/data/conceptGraph.js";

export interface ChapterLanding {
  id: string;
  title: string;
  partTitle: string;
  description: string;
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
}

export interface ConceptLanding {
  id: string;
  fullLabel: string;
  description: string;
  related: Array<{ id: string; fullLabel: string }>;
}

interface RawChapter {
  id: string;
  title: string;
  partTitle?: string;
  content?: string;
}

const EBOOK = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../client/public/ebook_structured.json",
);

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return flat.slice(0, max - 1).trimEnd() + "…";
}

let chapterCache: RawChapter[] | null = null;

function chapters(): RawChapter[] {
  if (chapterCache) return chapterCache;
  try {
    const data = JSON.parse(fs.readFileSync(EBOOK, "utf8")) as { chapters?: RawChapter[] };
    const byId = new Map<string, RawChapter>();
    for (const ch of data.chapters ?? []) {
      if (!ch.id || !ch.title || !(ch.content ?? "").trim()) continue;
      const prev = byId.get(ch.id);
      if (!prev || (ch.content ?? "").length > (prev.content ?? "").length) byId.set(ch.id, ch);
    }
    chapterCache = [...byId.values()];
  } catch {
    chapterCache = [];
  }
  return chapterCache;
}

export function listChapters(): ChapterLanding[] {
  const list = chapters();
  return list.map((ch, index) => ({
    id: ch.id,
    title: ch.title,
    partTitle: ch.partTitle ?? "",
    description: clip(ch.content ?? "", 160),
    prev: index > 0 ? { id: list[index - 1].id, title: list[index - 1].title } : null,
    next: index < list.length - 1 ? { id: list[index + 1].id, title: list[index + 1].title } : null,
  }));
}

export function chapterLanding(id: string): ChapterLanding | null {
  return listChapters().find(ch => ch.id === id) ?? null;
}

function nodeById(id: string): ConceptNode | undefined {
  return NODES.find(node => node.id === id);
}

export function listConcepts(): ConceptLanding[] {
  return NODES.map(node => conceptFrom(node)).sort((a, b) => a.fullLabel.localeCompare(b.fullLabel, "de"));
}

function conceptFrom(node: ConceptNode): ConceptLanding {
  const relatedIds = new Set<string>();
  for (const edge of EDGES) {
    if (edge.source === node.id) relatedIds.add(edge.target);
    if (edge.target === node.id) relatedIds.add(edge.source);
  }
  const related = [...relatedIds]
    .map(id => nodeById(id))
    .filter((n): n is ConceptNode => Boolean(n))
    .map(n => ({ id: n.id, fullLabel: n.fullLabel }))
    .sort((a, b) => a.fullLabel.localeCompare(b.fullLabel, "de"));
  return {
    id: node.id,
    fullLabel: node.fullLabel,
    description: clip(node.description, 160),
    related,
  };
}

export function conceptLanding(id: string): ConceptLanding | null {
  const node = nodeById(id);
  return node ? conceptFrom(node) : null;
}
