// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { bodyFont, DYSLEXIC, headingFont, loadReadingSettings } from "../readingSettings";

const KEY = "resonanzvernunft.reading";
beforeEach(() => localStorage.clear());

describe("Schriftwahl im Reader", () => {
  it("behält die Wahl aus der Zeit des Serif-Schalters", () => {
    expect(loadReadingSettings().font).toBe("serif");
    localStorage.setItem(KEY, JSON.stringify({ fontScale: 1.2, serifBody: false }));
    expect(loadReadingSettings()).toMatchObject({ font: "sans", fontScale: 1.2 });
  });

  it("übernimmt OpenDyslexic aus der früheren Ansicht, bis hier etwas gewählt ist", () => {
    localStorage.setItem("ebook-fontfamily", JSON.stringify("opendyslexic"));
    expect(loadReadingSettings().font).toBe("dyslexic");
    localStorage.setItem(KEY, JSON.stringify({ font: "serif" }));
    expect(loadReadingSettings().font).toBe("serif");
  });

  it("stellt bei OpenDyslexic auch die Überschriften um", () => {
    const s = { ...loadReadingSettings(), font: "dyslexic" as const };
    expect([bodyFont(s), headingFont(s)]).toEqual([DYSLEXIC, DYSLEXIC]);
  });
});
