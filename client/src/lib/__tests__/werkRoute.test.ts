import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEbookMarkdown } from "../parseEbook";
import { resolveWerkChapter } from "../werkRoute";

const publicDir = resolve(__dirname, "../../../public");
const structured = JSON.parse(readFileSync(resolve(publicDir, "ebook_structured.json"), "utf8")) as {
  chapters: { id: string; content?: string; part?: string }[];
};
const searched = parseEbookMarkdown(readFileSync(resolve(publicDir, "ebook_content.md"), "utf8"));

describe("resolveWerkChapter", () => {
  it("findet für jedes Kapitel, das die Suche nennt, ein lesbares Ziel im selben Teil", () => {
    for (const ch of searched.chapters) {
      const hit = resolveWerkChapter(structured.chapters, ch.id);
      expect(hit?.content, ch.id).toBeTruthy();
      expect(hit?.part, ch.id).toBe(ch.part);
      if (!ch.isTitlePage) expect(hit?.id).toBe(ch.id);
    }
  });

  it("erfindet kein Ziel für unbekannte Kapitel", () => {
    expect(resolveWerkChapter(structured.chapters, "gibt-es-nicht")).toBeNull();
  });
});
