import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseEbookMarkdown } from "../../client/src/lib/parseEbook";
import { buildStructuredEbook, verifyBookStructure } from "../lib/ebook-structure";

const ROOT = path.resolve(__dirname, "../..");
const raw = fs.readFileSync(path.join(ROOT, "client/public/ebook_content.md"), "utf-8");
const built = buildStructuredEbook(raw);
const ids = built.chapters.map(c => c.id);

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

describe("Trilogie-Struktur (client/public/ebook_content.md)", () => {
  it("hat keine Befunde der Struktur-Prüfung", () => {
    expect(verifyBookStructure(built.chapters, raw)).toEqual([]);
  });

  it("jeder Band endet mit seiner eigenen Reflexion, danach folgt der nächste Band", () => {
    for (const [n, next] of [[1, "band2-intro"], [2, "band3-intro"], [3, "teil4"]] as const) {
      const i = ids.indexOf("band" + n + "-reflexion");
      expect(i).toBeGreaterThan(-1);
      expect(ids[i + 1]).toBe(next);
      expect(built.chapters[i].part).toBe("band" + n);
    }
  });

  it("Reflexionen sind inhaltlich nicht vertauscht", () => {
    const body = (id: string) => built.chapters.find(c => c.id === id)!.content;
    expect(body("band1-reflexion")).toMatch(/Blumenberg/);
    expect(body("band2-reflexion")).toMatch(/Kants Aufklärung/);
    expect(body("band3-reflexion")).toMatch(/Heidegger liefert die Diagnose/);
    expect(new Set(["band1-reflexion", "band2-reflexion", "band3-reflexion"].map(body)).size).toBe(3);
  });

  it("Band III Kapitel 1 ist ein eigenes Kapitel und nicht im Prolog verschwunden", () => {
    const kap1 = built.chapters.find(c => c.id === "band3-kap1")!;
    expect(kap1.content).toMatch(/^Im endlosen Strom des/);
    expect(built.chapters.find(c => c.id === "band3-prolog")!.content).not.toMatch(/Im endlosen Strom des/);
  });

  it("Inhaltsverzeichnis erzeugt keine Phantom-Kapitel", () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(built.chapters.every(c => c.id === "band1-intro" || c.id === "band2-intro" || c.id === "band3-intro" || c.content.length > 0)).toBe(true);
    expect(built.chapters.find(c => c.id === "band3-intro")!.content).toBe("");
  });

  it("die committete ebook_structured.json ist aktuell (sonst: pnpm build:ebook)", () => {
    const committed = fs.readFileSync(path.join(ROOT, "client/public/ebook_structured.json"), "utf-8");
    expect(committed).toBe(JSON.stringify(built, null, 2));
  });

  it("stimmt mit dem Reader-Parser (parseEbook.ts) in Reihenfolge, Zuordnung und Text überein", () => {
    const runtime = parseEbookMarkdown(raw).chapters;
    expect(runtime.map(c => c.id.replace(/-title$/, "-intro"))).toEqual(ids);
    runtime.forEach((rc, i) => {
      expect(rc.part).toBe(built.chapters[i].part);
      if (!/-title$/.test(rc.id)) expect(norm(rc.content)).toBe(norm(built.chapters[i].content));
    });
  });
});

describe("verifyBookStructure — erkennt die Fehler, die der Reader gezeigt hat", () => {
  const ch = (id: string, content = "x".repeat(3000)) => ({ id, part: id.startsWith("band") ? id.slice(0, 5) : id, content });
  const good = built.chapters.map(c => ({ id: c.id, part: c.part, content: c.content }));

  it("meldet vertauschte/doppelte Band-Reflexion (alte band1-reflexion ×3)", () => {
    const bad = good.map(c => (c.id === "band3-reflexion" || c.id === "band2-reflexion" ? { ...c, id: "band1-reflexion" } : c));
    const problems = verifyBookStructure(bad).join("\n");
    expect(problems).toMatch(/Doppelte Kapitel-IDs: band1-reflexion/);
    expect(problems).toMatch(/Band II: erwartet/);
    expect(problems).toMatch(/Band III: erwartet/);
  });

  it("meldet fehlendes Kapitel und Phantom aus dem Inhaltsverzeichnis", () => {
    const noKap1 = good.filter(c => c.id !== "band3-kap1");
    expect(verifyBookStructure(noKap1).join("\n")).toMatch(/Band III: erwartet/);
    expect(verifyBookStructure([ch("vorwort", ""), ...good]).join("\n")).toMatch(/Doppelte Kapitel-IDs: vorwort/);
  });

  it("meldet fehlende persönliche Passagen", () => {
    const noNora = good.map(c => (c.id === "band3-substory" ? { ...c, content: "kurz" } : c));
    expect(verifyBookStructure(noNora).join("\n")).toMatch(/Substory Band III/);
  });

  it("meldet eine Reflexion, die im Quelltext im falschen Band steht", () => {
    const swapped = raw.replace("Reflexion zu Band II: Die digitale", "Reflexion zu Band III: Die digitale");
    expect(verifyBookStructure(good, swapped).join("\n")).toMatch(/Quelltext/);
  });
});
