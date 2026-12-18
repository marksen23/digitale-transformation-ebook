import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { contentHashFor } from "../lib/resonanzen-utils.js";
import {
  chapterIdsFromEbook,
  duplicateGroupKey,
  hashesMatchContent,
  nodeIdIsKnown,
  pathMatchesEndpoint,
} from "../lib/validate-resonanzen-utils.js";

describe("pathMatchesEndpoint", () => {
  it("erkennt raw, published und master als gültige Ablage", () => {
    expect(pathMatchesEndpoint("content/resonanzen/raw/analyse/x/2026.md", "analyse")).toBe(true);
    expect(pathMatchesEndpoint("content/resonanzen/published/chapter/2026.md", "chapter")).toBe(true);
    expect(pathMatchesEndpoint("content/resonanzen/master/analyse/analyse_antwort-resonanz.md", "analyse")).toBe(true);
    expect(pathMatchesEndpoint("content/resonanzen/master/dialog/dialog_freier.md", "dialog")).toBe(true);
  });

  it("lehnt einen Endpoint ab, der nicht zum Ordner passt", () => {
    expect(pathMatchesEndpoint("content/resonanzen/master/analyse/analyse_x.md", "dialog")).toBe(false);
    expect(pathMatchesEndpoint("content/resonanzen/raw/analyse/x.md", "chapter")).toBe(false);
  });
});

describe("nodeIdIsKnown", () => {
  const canon = new Set(["resonanz", "schweigen"]);
  const chapters = new Set(["band1-kap5", "vorwort", "teil4", "schlussreflexion"]);

  it("lässt Kanon-Begriffe in jeder Ablage zu", () => {
    expect(nodeIdIsKnown("content/resonanzen/raw/analyse/x.md", "resonanz", canon, chapters)).toBe(true);
    expect(nodeIdIsKnown("content/resonanzen/master/analyse/x.md", "schweigen", canon, chapters)).toBe(true);
  });

  it("lässt Kapitel-IDs und Dialog-Schwerpunkte nur unter master/ zu", () => {
    const masterChapter = "content/resonanzen/master/chapter/chapter_band1-kap5.md";
    const masterDialog = "content/resonanzen/master/dialog/dialog_freier.md";
    const raw = "content/resonanzen/raw/chapter/x.md";
    expect(nodeIdIsKnown(masterChapter, "band1-kap5", canon, chapters)).toBe(true);
    expect(nodeIdIsKnown(masterChapter, "schlussreflexion", canon, chapters)).toBe(true);
    expect(nodeIdIsKnown(masterDialog, "freier", canon, chapters)).toBe(true);
    expect(nodeIdIsKnown("content/resonanzen/master/dialog/dialog_weiterdenken.md", "weiterdenken", canon, chapters)).toBe(true);
    expect(nodeIdIsKnown(raw, "band1-kap5", canon, chapters)).toBe(false);
    expect(nodeIdIsKnown(raw, "freier", canon, chapters)).toBe(false);
    expect(nodeIdIsKnown(masterChapter, "kein-kapitel", canon, chapters)).toBe(false);
  });

  it("liest die echten Kapitel-IDs aus ebook_structured.json", () => {
    const ebook = JSON.parse(fs.readFileSync(
      path.resolve("client/public/ebook_structured.json"),
      "utf8",
    ));
    const ids = chapterIdsFromEbook(ebook);
    expect(ids.has("band1-kap5")).toBe(true);
    expect(ids.has("vorwort")).toBe(true);
    expect(ids.has("teil4")).toBe(true);
    expect(ids.has("schlussreflexion")).toBe(true);
    expect(chapterIdsFromEbook({ chapters: [{ id: "x" }, { id: "" }, {}] })).toEqual(new Set(["x"]));
    expect(chapterIdsFromEbook(null)).toEqual(new Set());
  });
});

describe("hashesMatchContent", () => {
  const prompt = "Kann ein System widersprechen?";
  const response = "Der Widerspruch und das Werkzeug";

  it("akzeptiert bei editorial den getrimmten Hash und die Variante mit abschließendem Zeilenumbruch", () => {
    const trimmed = contentHashFor(prompt, response);
    const withNewline = contentHashFor(prompt, `${response}\n`);
    expect(withNewline).not.toBe(trimmed);
    expect(hashesMatchContent(trimmed, prompt, response, "editorial")).toBe(true);
    expect(hashesMatchContent(withNewline, prompt, response, "editorial")).toBe(true);
  });

  it("akzeptiert den abschließenden Zeilenumbruch nicht bei anderen Modellen", () => {
    const withNewline = contentHashFor(prompt, `${response}\n`);
    expect(hashesMatchContent(withNewline, prompt, response, "gemini-2.5-flash")).toBe(false);
    expect(hashesMatchContent("0000000000000000", prompt, response, "editorial")).toBe(false);
  });
});

describe("duplicateGroupKey", () => {
  const shared = {
    endpoint: "dialog",
    anchor: "dialog:licht+schatten",
    prompt: "Welche neue Form der Ethik?",
  };

  it("trennt unterschiedliche Antworten auf dieselbe Frage", () => {
    const a = duplicateGroupKey({ ...shared, response: "Erste Antwort, die anders ausgeht." });
    const b = duplicateGroupKey({ ...shared, response: "Zweite Antwort, anderer Gedanke." });
    expect(a).not.toBe(b);
  });

  it("fasst dieselbe Antwort trotz Leerraum zusammen", () => {
    const a = duplicateGroupKey({ ...shared, response: "Dieselbe  Antwort." });
    const b = duplicateGroupKey({ ...shared, response: "dieselbe antwort." });
    expect(a).toBe(b);
  });

  it("weicht ohne Antworttext auf den Hash aus", () => {
    const a = duplicateGroupKey({ ...shared, response: "  ", content_hash: "aaa" });
    const b = duplicateGroupKey({ ...shared, response: "", content_hash: "bbb" });
    expect(a).not.toBe(b);
  });
});
