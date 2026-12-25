import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chapterBlocks, type EbookFile, type WerkChunk } from "@/lib/werkChunks";

const A = "Der erste Satz ist lang genug für einen Chunk.";
const B = "Der zweite Satz folgt ihm im selben Absatz nach.";
const C = "Der dritte Satz schließt den Absatz ruhig ab.";
const D = "Der vierte Satz steht schon im nächsten Fenster.";
const bare = (s: string) => s.replace(/\s+/g, "");

describe("chapterBlocks", () => {
  it("shows overlapping chunks once and keeps both anchors", () => {
    const blocks = chapterBlocks([A, B, C, D].join(" "), [
      { id: "eins", text: [A, B, C].join(" ") },
      { id: "zwei", text: [C, D].join(" ") },
    ]);
    expect(blocks).toEqual([
      { kind: "paragraph", text: [A, B, C].join(" "), chunkId: "eins" },
      { kind: "paragraph", text: D, chunkId: "zwei" },
    ]);
  });

  it("keeps headings and short paragraphs that have no chunk", () => {
    const blocks = chapterBlocks(`### Handeln als Antwort\n\n${A}\n\nBuber, Martin: Ich und Du. 1923.`, [
      { id: "eins", text: A },
    ]);
    expect(blocks).toEqual([
      { kind: "heading", level: 3, text: "Handeln als Antwort" },
      { kind: "paragraph", text: A, chunkId: "eins" },
      { kind: "paragraph", text: "Buber, Martin: Ich und Du. 1923." },
    ]);
  });

  it("puts a short sentence the chunker dropped back into its paragraph", () => {
    const blocks = chapterBlocks(`${A} Ja. ${B}`, [{ id: "eins", text: `${A} ${B}` }]);
    expect(blocks).toEqual([{ kind: "paragraph", text: `${A} Ja. ${B}`, chunkId: "eins" }]);
  });

  it("still shows everything when a chunk is stale or none are loaded", () => {
    for (const chunks of [[], [{ id: "alt", text: "Dieser Text steht nicht mehr im Buch, er wurde geändert." }]]) {
      expect(chapterBlocks(`${A}\n\n${B}`, chunks).map(b => b.text)).toEqual([A, B]);
    }
  });
});

describe("chapterBlocks am ganzen Buch", () => {
  const read = (f: string) => JSON.parse(readFileSync(path.resolve(__dirname, "../../../public", f), "utf8"));
  const book = read("ebook_structured.json") as EbookFile;
  const chunks = (read("werk-chunks.json") as { chunks: WerkChunk[] }).chunks;
  const chapters = book.chapters.filter(c => c.content);

  it("loses, doubles and reorders nothing", () => {
    for (const ch of chapters) {
      const own = chunks.filter(c => c.chapter === ch.id).sort((a, b) => a.position - b.position);
      const shown = chapterBlocks(ch.content, own).map(b => b.text).join("");
      expect(bare(shown), ch.id).toBe(bare(ch.content.replace(/^#{1,6}\s+/gm, "")));
    }
  });

  it("keeps the anchor of every chunk, so resonances and permalinks survive", () => {
    for (const ch of chapters) {
      const own = chunks.filter(c => c.chapter === ch.id).sort((a, b) => a.position - b.position);
      const anchored = new Set(chapterBlocks(ch.content, own).map(b => b.chunkId).filter(Boolean));
      expect(own.filter(c => !anchored.has(c.id)).map(c => c.id), ch.id).toEqual([]);
    }
  });
});
