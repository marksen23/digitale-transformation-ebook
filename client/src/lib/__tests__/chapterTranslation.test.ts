import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  alignTranslation, isTranslatable, READER_LANGUAGES, sectionSource, translationSections, type SourceBlock,
} from "../chapterTranslation";
import { chapterBlocks } from "../werkChunks";
import { TRANSLATE_LANGS, TRANSLATE_TEXT_MAX } from "../../../../server/lib/translateRequest";

const read = (f: string) => JSON.parse(readFileSync(resolve(__dirname, "../../../public", f), "utf8"));
const chunks = read("werk-chunks.json").chunks as { id: string; chapter: string; position: number; text: string }[];
const chapters = (read("ebook_structured.json").chapters as { id: string; content?: string }[])
  .filter(c => c.content && isTranslatable(c.id))
  .map(c => ({
    id: c.id,
    blocks: chapterBlocks(c.content!, chunks.filter(k => k.chapter === c.id).sort((a, b) => a.position - b.position))
      .map((b, i): SourceBlock => ({ id: String(i), kind: b.kind, level: b.kind === "heading" ? b.level : undefined, text: b.text })),
  }));

describe("Kapitel-Übersetzung", () => {
  it("bietet nur Sprachen an, die der Server kennt", () => {
    expect(READER_LANGUAGES.map(l => l.code).sort()).toEqual(Object.keys(TRANSLATE_LANGS).sort());
  });

  it("teilt jedes Kapitel lückenlos in Abschnitte, die der Server annimmt", () => {
    for (const ch of chapters) {
      const sections = translationSections(ch.blocks);
      expect(sections.flat(), ch.id).toEqual(ch.blocks);
      for (const s of sections) {
        expect(sectionSource(s).length, ch.id).toBeLessThan(TRANSLATE_TEXT_MAX);
        // Eine Überschrift am Ende stünde ohne ihren Absatz da.
        if (s !== sections[sections.length - 1]) expect(s[s.length - 1].kind, ch.id).toBe("paragraph");
      }
    }
  });

  it("ordnet eine Übersetzung mit gleicher Gliederung wieder den Absätzen zu", () => {
    for (const ch of chapters) for (const s of translationSections(ch.blocks)) {
      const back = alignTranslation(s, sectionSource(s));
      expect(back.map(b => [b.id, b.kind]), ch.id).toEqual(s.map(b => [b.id, b.kind]));
    }
  });

  it("zeigt bei anderer Gliederung alles, aber ohne falsche Zuordnung", () => {
    const section: SourceBlock[] = [{ id: "a", kind: "heading", level: 3, text: "Titel" }, { id: "b", kind: "paragraph", text: "Eins." }];
    expect(alignTranslation(section, "### Title\n\nOne.\n\nTwo.")).toEqual([
      { kind: "heading", level: 3, text: "Title" }, { kind: "paragraph", text: "One." }, { kind: "paragraph", text: "Two." },
    ]);
  });
});
