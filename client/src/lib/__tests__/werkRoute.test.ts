import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEbookMarkdown, titlePageDescription } from "../parseEbook";
import { bandTitleId, isBandTitle, readingOrder, resolveWerkChapter, resolveWerkPage } from "../werkRoute";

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

describe("Band-Titelseiten", () => {
  it("sind unter beiden Namen erreichbar, mit derselben Zeile wie im Buch", () => {
    const titles = searched.chapters.filter(c => c.isTitlePage);
    expect(titles).toHaveLength(3);
    for (const t of titles) {
      const hit = resolveWerkPage(structured.chapters, t.id);
      expect(hit?.id).toBe(bandTitleId(t.part));
      expect(resolveWerkPage(structured.chapters, hit!.id)).toBe(hit);
      expect(titlePageDescription(hit!.id)).toBe(t.description);
      expect(t.description).toBeTruthy();
    }
  });

  it("stehen beim Blättern direkt vor dem Prolog ihres Bandes", () => {
    const ids = readingOrder(structured.chapters).map(c => c.id);
    for (const n of [1, 2, 3]) expect(ids[ids.indexOf(`band${n}-intro`) + 1]).toBe(`band${n}-prolog`);
    expect(ids.filter(isBandTitle)).toHaveLength(3);
  });

  it("andere Teile haben keine", () => {
    expect(bandTitleId("teil5")).toBeNull();
    expect(resolveWerkPage(structured.chapters, "gibt-es-nicht")).toBeNull();
    expect(titlePageDescription("teil5")).toBeUndefined();
  });
});
