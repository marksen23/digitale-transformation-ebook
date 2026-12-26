import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getBookmarks, getCompletedChapters, getNotes, isAutoReadable, setBookmark, setChapterComplete, setNote,
} from "@/lib/readingProgress";

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("readingProgress", () => {
  it("reads what the old desktop reader stored", () => {
    store.set("ebook-completed", '["vorwort"]');
    store.set("ebook-bookmarks", '["teil5"]');
    store.set("ebook-notes", '{"teil6":"Rosa nachlesen"}');
    expect(getCompletedChapters()).toEqual(["vorwort"]);
    expect(getBookmarks()).toEqual(["teil5"]);
    expect(getNotes()).toEqual({ teil6: "Rosa nachlesen" });
  });

  it("changes one entry and keeps the others", () => {
    store.set("ebook-notes", '{"teil6":"alt","teil7":"bleibt"}');
    setNote("teil6", "neu");
    expect(getNotes()).toEqual({ teil6: "neu", teil7: "bleibt" });
    setNote("teil6", "");
    expect(getNotes()).toEqual({ teil7: "bleibt" });
    setBookmark("teil5", true); setBookmark("teil5", true); setBookmark("teil6", true); setBookmark("teil5", false);
    expect(getBookmarks()).toEqual(["teil6"]);
    setChapterComplete("teil5", true); setChapterComplete("teil5", false);
    expect(getCompletedChapters()).toEqual([]);
  });

  it("reports a note the browser refuses to store", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("quota"); } });
    expect(setNote("teil6", "wichtig")).toBe(false);
  });

  it("survives broken storage and never auto-marks reference parts", () => {
    store.set("ebook-notes", "[1]"); store.set("ebook-bookmarks", "{kaputt");
    expect(getNotes()).toEqual({});
    expect(getBookmarks()).toEqual([]);
    expect(isAutoReadable("literatur")).toBe(false);
    expect(isAutoReadable("teil5")).toBe(true);
  });
});
