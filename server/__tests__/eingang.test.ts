/**
 * Eingang, Schritt 1: mit EINGANG_REPO geht eine Leser-Eingabe in ein privates
 * Repository und in keinen öffentlichen Index. Ohne Schalter bleibt alles wie
 * bisher.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveLogTarget } from "../lib/eingang.js";
import { logResonanz } from "../lib/resonanzLog.js";

describe("resolveLogTarget", () => {
  it("schreibt ohne Schalter ins öffentliche Repository", () => {
    expect(resolveLogTarget({ GITHUB_REPO_BRANCH: "korpus-live" })).toEqual({
      kind: "public", owner: "marksen23", repo: "digitale-transformation-ebook", branch: "korpus-live",
    });
  });

  it("schreibt mit Schalter in den Eingang, Zweig main wenn keiner genannt ist", () => {
    expect(resolveLogTarget({ EINGANG_REPO: " marksen23/eingang ", GITHUB_REPO_BRANCH: "korpus-live" }))
      .toEqual({ kind: "eingang", owner: "marksen23", repo: "eingang", branch: "main" });
    expect(resolveLogTarget({ EINGANG_REPO: "marksen23/eingang", EINGANG_BRANCH: "neu" }))
      .toMatchObject({ kind: "eingang", branch: "neu" });
  });

  it.each([
    ["eingang"],
    ["a/b/c"],
    ["marksen23/"],
    ["https://github.com/marksen23/eingang"],
    ["marksen23/ein gang"],
  ])("weist %s ab, statt öffentlich zu schreiben", (wert) => {
    expect(resolveLogTarget({ EINGANG_REPO: wert }).kind).toBe("invalid");
  });

  it("weist das öffentliche Repository als Eingang ab", () => {
    expect(resolveLogTarget({ EINGANG_REPO: "Marksen23/Digitale-Transformation-Ebook" }).kind).toBe("invalid");
  });
});

describe("logResonanz mit Eingang", () => {
  const saved = { token: process.env.GITHUB_TOKEN, eingang: process.env.EINGANG_REPO };
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const [key, value] of [["GITHUB_TOKEN", saved.token], ["EINGANG_REPO", saved.eingang]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  /** Schreibt einen Eintrag durch den echten Logger und gibt die Adressen aller PUTs zurück. */
  async function schreibe(prompt: string, eingang?: string): Promise<string[]> {
    process.env.GITHUB_TOKEN = "test-token";
    if (eingang === undefined) delete process.env.EINGANG_REPO;
    else process.env.EINGANG_REPO = eingang;
    const puts: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method !== "PUT") return new Response("{}", { status: 404 });
      puts.push(String(url));
      return new Response(JSON.stringify({ content: { sha: "neu" } }), { status: 201 });
    });
    await logResonanz({
      endpoint: "dialog", anchor: "dialog:freiheit+werden", nodeIds: ["freiheit", "werden"], prompt,
      response: "Eine ausreichend lange Antwort, die im Korpus landen soll.", model: "gemini-2.5-flash",
    });
    // appendToIndex läuft fire-and-forget: kurz warten, damit ein Index-PUT sichtbar würde.
    await new Promise(r => setTimeout(r, 150));
    return puts;
  }

  it("schreibt das Markdown in den Eingang und nichts in den öffentlichen Index", async () => {
    const puts = await schreibe("Was bleibt privat, bis jemand es freigibt?", "marksen23/eingang");
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatch(/^https:\/\/api\.github\.com\/repos\/marksen23\/eingang\/contents\/content\/resonanzen\/raw\//);
    expect(puts.join("\n")).not.toContain("digitale-transformation-ebook");
    expect(puts.join("\n")).not.toContain("resonanzen-index.json");
  });

  it("schreibt bei unlesbarem Schalter nirgends hin", async () => {
    expect(await schreibe("Was geschieht bei einem Tippfehler im Schalter?", "kein-repo")).toEqual([]);
  });

  it("schreibt ohne Schalter weiter öffentlich, samt Index", async () => {
    const puts = await schreibe("Was bleibt ohne Schalter, wie es war?");
    expect(puts.some(u => u.includes("/repos/marksen23/digitale-transformation-ebook/contents/content/resonanzen/raw/"))).toBe(true);
    expect(puts.every(u => u.includes("/repos/marksen23/digitale-transformation-ebook/"))).toBe(true);
  });
});
