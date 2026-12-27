import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { leserLaufContext, LESER_LAUF_HEADER, mitLeserLauf } from "../lib/leserLauf.js";
import { logResonanz } from "../lib/resonanzLog.js";

/** Wie in den Routen: erst antworten, dann nach einem await protokollieren. */
async function protokolliert(header?: string): Promise<Record<string, unknown> | undefined> {
  const app = express();
  let fertig: (v: Record<string, unknown> | undefined) => void = () => {};
  const eintrag = new Promise<Record<string, unknown> | undefined>(r => { fertig = r; });
  app.use(express.json());
  app.use(leserLaufContext);
  app.post("/x", async (_req, res) => {
    await new Promise(r => setTimeout(r, 5));
    res.json({ ok: true });
    await new Promise(r => setTimeout(r, 5));
    fertig(mitLeserLauf({ contextMeta: { kind: "weiterdenken" } }).contextMeta);
  });
  const server = app.listen(0);
  await new Promise(r => server.once("listening", r));
  try {
    await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/x`, {
      method: "POST", body: "{}", headers: { "Content-Type": "application/json", ...(header ? { [LESER_LAUF_HEADER]: header } : {}) },
    });
    return await eintrag;
  } finally {
    server.close();
  }
}

describe("Kennzeichen des Leser-Laufs", () => {
  it("steht im Eintrag, auch wenn erst nach der Antwort protokolliert wird", async () => {
    expect(await protokolliert("2026-12-27-3")).toEqual({ kind: "weiterdenken", leser_lauf: "2026-12-27-3" });
  });

  it("fehlt bei echten Lesern und bei unzulässigen Werten", async () => {
    expect(await protokolliert()).toEqual({ kind: "weiterdenken" });
    expect(await protokolliert("editorial: ja")).toEqual({ kind: "weiterdenken" });
  });
});

describe("Commit eines Leser-Laufs", () => {
  const token = process.env.GITHUB_TOKEN;
  afterEach(() => {
    vi.unstubAllGlobals();
    if (token === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = token;
  });

  /** Schreibt einen Eintrag durch den echten Logger und gibt seine Commit-Meldung zurück. */
  async function meldung(prompt: string, lauf?: string): Promise<string> {
    process.env.GITHUB_TOKEN = "test-token";
    const meldungen: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method !== "PUT") return new Response("{}", { status: 404 });
      if (!String(url).includes("resonanzen-index.json")) meldungen.push(JSON.parse(String(init.body)).message);
      return new Response(JSON.stringify({ content: { sha: "neu" } }), { status: 201 });
    });
    const schreibe = () => logResonanz({
      endpoint: "dialog", anchor: "dialog:freiheit+werden", nodeIds: ["freiheit", "werden"], prompt,
      response: "Eine ausreichend lange Antwort, die im Korpus landen soll.", model: "gemini-2.5-flash",
    });
    await new Promise<void>((fertig, fehler) => {
      const req = { headers: lauf ? { [LESER_LAUF_HEADER]: lauf } : {} } as unknown as express.Request;
      leserLaufContext(req, {} as express.Response, () => { schreibe().then(() => fertig(), fehler); });
    });
    expect(meldungen).toHaveLength(1);
    return meldungen[0];
  }

  it("startet keinen eigenen Rebuild und bleibt als log(resonanz) zählbar", async () => {
    const text = await meldung("Was trägt eine erfundene Frage bei?", "2026-12-27-3");
    expect(text).toMatch(/^log\(resonanz\): dialog dialog:freiheit\+werden \S+\n\n\[skip ci\]$/);
  });

  it("der Eintrag eines echten Lesers startet ihn weiterhin", async () => {
    expect(await meldung("Was trägt eine echte Frage bei?")).not.toContain("[skip ci]");
  });
});
