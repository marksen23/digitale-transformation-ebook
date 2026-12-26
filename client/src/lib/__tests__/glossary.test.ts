import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { leadSegments, markFirstTerms, parseGlossaryEntries, separateGlossaryEntries } from "../glossary";
import { chapterBlocks } from "../werkChunks";

const book = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/ebook_structured.json"), "utf8"),
) as { chapters: { id: string; content?: string }[] };
const glossaryText = book.chapters.find(c => c.id === "glossar")!.content!;
const glossary = parseGlossaryEntries(glossaryText);
const terms = glossary.map(e => e.term);
const marked = (texts: string[], t = terms) =>
  markFirstTerms(texts, t).flat().filter(s => s.term).map(s => s.term);

describe("parseGlossaryEntries", () => {
  it("liest jeden Eintrag des Buchs mit Definition, ohne Vorspann", () => {
    expect(terms).toContain("Zwischen");
    expect(terms).toContain("Formale Bedingungen resonanter Erkenntnis");
    expect(new Set(terms).size).toBe(terms.length);
    for (const e of glossary) expect(e.definition.length, e.term).toBeGreaterThan(20);
  });
});

describe("markFirstTerms", () => {
  it("verändert am ganzen Buch kein Zeichen und markiert je Kapitel höchstens einmal", () => {
    for (const ch of book.chapters) {
      const texts = (ch.content ?? "").split("\n");
      const result = markFirstTerms(texts, terms);
      expect(result.map(p => p.map(s => s.text).join("")), ch.id).toEqual(texts);
      const hits = result.flat().filter(s => s.term).map(s => s.term);
      expect(new Set(hits).size, ch.id).toBe(hits.length);
    }
  });

  it("markiert nur das erste Vorkommen, auch über Absätze hinweg", () => {
    expect(marked(["Die Stille kommt.", "Die Stille bleibt."])).toEqual(["Stille"]);
  });

  it("trifft nur ganze Wörter", () => {
    expect(marked(["Fragen, Weltgrenze, Grenzen, Technik-Ethik, Übertechnik"])).toEqual([]);
    expect(marked(["(Technik), „Überführung“."])).toEqual(["Technik", "Überführung"]);
  });

  it("unterscheidet den Begriff Zwischen von der Präposition", () => {
    expect(marked(["Zwischen Mensch und Maschine, zwischen uns."])).toEqual([]);
    expect(marked(["Zwischen uns liegt das Zwischen."])).toEqual(["Zwischen"]);
  });

  it("bevorzugt den längeren Begriff", () => {
    expect(marked(["Die Arbeit am Mythos beginnt."])).toEqual(["Arbeit am Mythos"]);
  });
});

describe("Glossar-Kapitel in /werk", () => {
  it("gibt jedem Begriff einen eigenen Absatz, auch ohne Chunks vom Server", () => {
    const blocks = chapterBlocks(separateGlossaryEntries(glossaryText), []);
    const leads = blocks.map(b => leadSegments(b.text, terms)[0]).filter(s => s.lead).map(s => s.text);
    expect([...leads].sort()).toEqual([...terms].sort());
    const flat = (t: string) => t.replace(/\s+/g, "");
    expect(flat(blocks.map(b => b.text).join(""))).toBe(flat(glossaryText));
  });
});
