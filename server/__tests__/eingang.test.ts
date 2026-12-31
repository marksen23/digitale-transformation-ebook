/**
 * Eingang, Schritt 1: mit EINGANG_REPO geht eine Leser-Eingabe in ein privates
 * Repository und in keinen öffentlichen Index. Ohne Schalter bleibt alles wie
 * bisher.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ingestScoreLines, readIngestScores, resolveLogTarget } from "../lib/eingang.js";
import { _resetCacheForTest, ingestSignals } from "../lib/echoDetector.js";
import { logResonanz } from "../lib/resonanzLog.js";
import { parseFrontmatter } from "../../shared/frontmatter.js";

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

describe("Gate-Werte beim Eingang (Schritt 2)", () => {
  const saved = { token: process.env.GITHUB_TOKEN, eingang: process.env.EINGANG_REPO, key: process.env.GEMINI_API_KEY };
  afterEach(() => {
    vi.unstubAllGlobals();
    _resetCacheForTest();
    for (const [key, value] of [["GITHUB_TOKEN", saved.token], ["EINGANG_REPO", saved.eingang], ["GEMINI_API_KEY", saved.key]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  // Ein kleiner Korpus in zwei Dimensionen. Zehn Kuratierte entlang [1,0] tragen
  // die Werk-Stimme, ein abgelehnter liegt genau auf dem neuen Eintrag.
  const curated = Array.from({ length: 10 }, (_, i) => ({ id: `K${i}`, status: "published", anchor: "a", endpoint: "dialog" }));
  const index = { entries: [...curated, { id: "ROH", status: "raw", anchor: "b", endpoint: "dialog" }, { id: "WEG", status: "rejected", anchor: "c", endpoint: "dialog" }] };
  const embeddings: Record<string, number[]> = {
    ...Object.fromEntries(curated.map(e => [e.id, [1, 0]])),
    ROH: [0.6, 0.8], WEG: [0, 1], "chapter:eins": [0.8, 0.6], "chapter:zwei": [1, 0],
  };
  const concepts = { embeddings: { resonanz: [0, 1], echo: [0.6, 0.8] } };

  /** GitHub-Raw, Gemini und die Contents-API in einer Attrappe. `vec` ist das Embedding des neuen Eintrags. */
  function welt(vec: number[], opts: { ohneBegriffe?: boolean } = {}) {
    process.env.GITHUB_TOKEN = "test-token";
    process.env.GEMINI_API_KEY = "test-key";
    _resetCacheForTest();
    const bodies: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("generativelanguage")) return Response.json({ embedding: { values: vec } });
      if (u.endsWith("resonanzen-embeddings.json")) return Response.json({ embeddings });
      if (u.endsWith("resonanzen-index.json") && init?.method !== "PUT") return Response.json(index);
      if (u.endsWith("concepts-embeddings.json")) return opts.ohneBegriffe ? new Response("fehlt", { status: 404 }) : Response.json(concepts);
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        if (!u.includes("resonanzen-index.json")) bodies.push(Buffer.from(body.content, "base64").toString("utf8"));
        return new Response(JSON.stringify({ content: { sha: "neu" } }), { status: 201 });
      }
      return new Response("{}", { status: 404 });
    });
    return bodies;
  }

  it("rechnet Buch-, Begriffs- und Werk-Nähe aus einem Embedding", async () => {
    welt([0, 1]);
    const { scores, echoes } = await ingestSignals("Frage", "Antwort");
    expect(scores).toBeDefined();
    expect(scores!.corpusVoiceScore).toBeCloseTo(0.6, 12);   // nächstes Kapitel [0.8,0.6]
    expect(scores!.conceptVoiceScore).toBeCloseTo(1, 12);    // Begriff resonanz [0,1]
    expect(scores!.conceptAnchor).toBe("resonanz");
    expect(scores!.werkVoiceScore).toBeCloseTo(0, 12);       // Centroid der zehn Kuratierten [1,0]
    expect(scores!.curatedReference).toBe(10);
    // WEG liegt exakt auf dem Eintrag: als Echo gemeldet wie bisher ...
    expect(echoes.map(e => e.id)).toEqual(["WEG"]);
    // ... zählt aber nicht als Nachbar. Der nächste gültige ist ROH (0.8).
    expect(scores!.topNeighbour).toBeCloseTo(0.8, 12);
    expect(scores!.novelty).toBe(false);
  });

  it("meldet novelty, wenn kein gültiger Nachbar über der Schwelle liegt", async () => {
    welt([-1, 0]);
    const { scores } = await ingestSignals("Frage", "Antwort");
    expect(scores!.topNeighbour).toBe(0);
    expect(scores!.novelty).toBe(true);
  });

  it("lässt conceptVoice weg, wenn die Begriffs-Embeddings fehlen", async () => {
    welt([0, 1], { ohneBegriffe: true });
    const { scores } = await ingestSignals("Frage", "Antwort");
    expect(scores!.conceptVoiceScore).toBeUndefined();
    expect(scores!.corpusVoiceScore).toBeCloseTo(0.6, 12);
  });

  async function schreibe(prompt: string, eingang?: string): Promise<string> {
    if (eingang === undefined) delete process.env.EINGANG_REPO; else process.env.EINGANG_REPO = eingang;
    const bodies = welt([0, 1]);
    await logResonanz({
      endpoint: "dialog", anchor: "dialog:freiheit+werden", nodeIds: ["freiheit", "werden"], prompt,
      response: "Eine ausreichend lange Antwort, die im Korpus landen soll.", model: "gemini-2.5-flash",
    });
    await new Promise(r => setTimeout(r, 150));
    expect(bodies).toHaveLength(1);
    return bodies[0];
  }

  it("schreibt die Werte ins Markdown des Eingangs, lesbar für den geteilten Parser", async () => {
    const md = await schreibe("Welche Werte trägt ein privater Eintrag?", "marksen23/eingang");
    const { fm } = parseFrontmatter(md);
    // Der geteilte Parser liefert verschachtelte Werte als Zeichenketten ...
    expect((fm.ingest_scores as Record<string, unknown>).corpus_voice).toBe("0.6");
    // ... der Leser neben dem Schreiber macht daraus wieder, was das Gate braucht.
    expect(readIngestScores(fm.ingest_scores)).toEqual({
      corpusVoiceScore: 0.6, conceptVoiceScore: 1, conceptAnchor: "resonanz", werkVoiceScore: 0,
      novelty: false, topNeighbour: 0.8, curatedReference: 10,
    });
    expect(fm.echoes_of).toEqual(["WEG"]);
    expect(fm.status).toBe("raw");
  });

  it("lässt öffentliche Einträge unverändert: dort rechnet der Rebuild", async () => {
    const md = await schreibe("Was steht im öffentlichen Markdown?");
    expect(md).not.toContain("ingest_scores");
  });

  it("schreibt nur vorhandene Werte und rundet auf vier Stellen", () => {
    expect(ingestScoreLines({ corpusVoiceScore: 0.123456, novelty: true, topNeighbour: 0.5, curatedReference: 3 })).toEqual([
      "ingest_scores:", "  corpus_voice: 0.1235", "  novelty: true", "  top_neighbour: 0.5", "  curated_reference: 3",
    ]);
  });

  it("liest keinen halben Block: fehlt novelty oder der Nachbarwert, gibt es keine Werte", () => {
    expect(readIngestScores(undefined)).toBeNull();
    expect(readIngestScores({ corpus_voice: "0.6" })).toBeNull();
    expect(readIngestScores({ novelty: "vielleicht", top_neighbour: "0.5", curated_reference: "3" })).toBeNull();
    expect(readIngestScores({ novelty: "true", top_neighbour: "0.5", curated_reference: "3", corpus_voice: "kaputt" }))
      .toEqual({ novelty: true, topNeighbour: 0.5, curatedReference: 3 });
  });
});
