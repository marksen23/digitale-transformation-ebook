/**
 * Auto-Curate am 19.12.2026: „HTTP 500: {}". Ein geworfener Fehler im
 * async-Handler brach den ganzen Lauf ab und kam als HTML-Seite an.
 */
import fs from "node:fs";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { describeError } from "../lib/describeError.js";
import { apiErrorHandler } from "../middleware/apiErrors.js";
import { classifyForAutoCurate, synthesizedVariants } from "../routes/admin/helpers.js";

const ADMIN = "test-admin-token";
const GH = "test-github-token-secret";
const IDS = ["AAAA-1", "BBBB-2", "CCCC-3"];
const saved = { admin: process.env.ADMIN_TOKEN, gh: process.env.GITHUB_TOKEN };

function post(port: number, urlPath: string, body: string, token?: string): Promise<{ status: number; type: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1", port, method: "POST", path: urlPath,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, res => {
      let text = "";
      res.on("error", reject); // Abbruch mitten in der Antwort
      res.setEncoding("utf8");
      res.on("data", c => { text += c; });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, type: String(res.headers["content-type"]), body: text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

const listen = (server: Server) => new Promise<number>(resolve => {
  server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
});
const close = (server: Server) => new Promise<void>(resolve => { server.close(() => resolve()); });

function networkError(): TypeError {
  return new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) });
}

/** GitHub-Attrappe. `failTreeCall` = welcher Tree-Abruf (1-basiert) abreißt. */
function stubGithub(opts: {
  failTreeCall?: number; withoutScore?: boolean; masterOf?: string[];
  /** Status, den das Markdown schon trägt, während der Index noch `raw` sagt. */
  mdStatus?: string;
  /** So viele Markdown-Schreibvorgänge weist GitHub zuerst mit 409 ab. */
  conflicts?: number;
  /** Antwort des Richters; ohne sie ist ein LLM-Abruf ein Fehler. */
  judge?: string;
}): { written: string[]; bodies: string[]; indexWrites: string[] } {
  const written: string[] = [];
  const bodies: string[] = [];
  const indexWrites: string[] = [];
  let conflicts = opts.conflicts ?? 0;
  const decode = (init?: RequestInit) =>
    Buffer.from(String((JSON.parse(String(init?.body)) as { content: string }).content), "base64").toString("utf-8");
  let trees = 0;
  const b64 = (s: string) => Buffer.from(s, "utf-8").toString("base64");
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("raw.githubusercontent.com")) return reply({}, 404);
    if (url.includes("/git/trees/")) {
      if (++trees === opts.failTreeCall) throw networkError();
      return reply({ tree: IDS.map(id => ({ type: "blob", path: `content/resonanzen/raw/${id}.md` })) });
    }
    if (opts.judge && url.includes("generativelanguage.googleapis.com")) {
      return reply({ candidates: [{ content: { parts: [{ text: opts.judge }] }, finishReason: "STOP" }] });
    }
    if (url.includes("resonanzen-index.json")) {
      if (init?.method === "PUT") { indexWrites.push(decode(init)); return reply({}); }
      const guete = opts.masterOf ? { ai_score: 5, corpusVoiceScore: 0.9 } : { ai_score: 1 };
      const entries: unknown[] = IDS.map(id => ({ id, status: "raw", prompt: "Frage", ...(opts.withoutScore ? {} : guete) }));
      if (opts.masterOf) entries.push({ id: "MASTER-1", status: "published", prompt: "Synthese", is_master: true, master_of: opts.masterOf });
      return reply({ sha: "index-sha", encoding: "base64", content: b64(JSON.stringify({ entries })) });
    }
    const id = IDS.find(i => url.includes(i));
    if (id && init?.method === "PUT") {
      if (conflicts-- > 0) return reply({ message: "is at 0714 but expected 1702" }, 409);
      written.push(id); bodies.push(decode(init)); return reply({});
    }
    if (id) return reply({ sha: `${id}-sha`, content: b64(`---\nid: ${id}\nstatus: ${opts.mdStatus ?? "raw"}\n---\n\n## Antwort\n\nText\n`) });
    throw new Error(`unerwarteter Abruf: ${url}`);
  });
  return { written, bodies, indexWrites };
}

describe("auto-curate bei Netzwerkfehlern", () => {
  let server: Server;
  let port = 0;
  let dir = "";

  beforeAll(async () => {
    process.env.ADMIN_TOKEN = ADMIN;
    process.env.GITHUB_TOKEN = GH;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dt-curate-"));
    ({ server } = createApp(path.join(dir, "server")));
    port = await listen(server);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  afterAll(async () => {
    await close(server);
    fs.rmSync(dir, { recursive: true, force: true });
    if (saved.admin === undefined) delete process.env.ADMIN_TOKEN; else process.env.ADMIN_TOKEN = saved.admin;
    if (saved.gh === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = saved.gh;
  });

  it("überspringt den betroffenen Eintrag, nennt den Grund und kuratiert den Rest", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { written } = stubGithub({ failTreeCall: 2 });
    const hit = await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply" }), ADMIN);
    expect(hit.status).toBe(200);
    const { applied } = JSON.parse(hit.body) as { applied: Array<{ id: string; ok: boolean; error?: string }> };
    expect(applied.map(a => [a.id, a.ok])).toEqual([["AAAA-1", true], ["BBBB-2", false], ["CCCC-3", true]]);
    expect(applied[1].error).toContain("ECONNRESET");
    expect(written).toEqual(["AAAA-1", "CCCC-3"]);
    expect(log.mock.calls.flat().join("\n")).toContain("BBBB-2");
  });

  it("meldet fehlgeschlagene Pre-Scores, statt sie zu verschweigen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubGithub({ failTreeCall: 1, withoutScore: true });
    const hit = await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply", limit: 1 }), ADMIN);
    expect(hit.status).toBe(200);
    const { scoreFailed } = JSON.parse(hit.body) as { scoreFailed: Array<{ id: string; error: string }> };
    expect(scoreFailed).toHaveLength(1);
    expect(scoreFailed[0]).toMatchObject({ id: "AAAA-1", error: expect.stringContaining("ECONNRESET") });
  });

  it("lässt Varianten eines veröffentlichten Masters liegen, auch wenn er außerhalb des Fensters steht", async () => {
    const { written } = stubGithub({ masterOf: ["AAAA-1", "CCCC-3"] });
    const hit = await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply" }), ADMIN);
    expect(hit.status).toBe(200);
    const r = JSON.parse(hit.body) as { approve: Array<{ id: string }>; review: Array<{ id: string }> };
    expect(r.approve.map(a => a.id)).toEqual(["BBBB-2"]);
    expect(r.review.map(a => a.id)).toEqual(["AAAA-1", "CCCC-3"]);
    expect(written).toEqual(["BBBB-2"]);
  });

  // 29./30.12.2026: Der Index führte 13 freigegebene Einträge wieder als `raw`,
  // der nächste Lauf gab sie ein zweites Mal frei („approved → approved“).
  it("schreibt nichts, wenn der Status schon im Markdown steht, und zieht nur den Index nach", async () => {
    const { written, indexWrites } = stubGithub({ mdStatus: "rejected" });
    const hit = await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply" }), ADMIN);
    expect(hit.status).toBe(200);
    const { applied } = JSON.parse(hit.body) as { applied: Array<{ id: string; ok: boolean; unchanged?: boolean }> };
    expect(applied.map(a => [a.id, a.ok, a.unchanged])).toEqual(IDS.map(id => [id, true, true]));
    expect(written).toEqual([]);
    expect(indexWrites).toHaveLength(IDS.length);
    for (const body of indexWrites) expect(body).toContain('"rejected"');
  });

  it("trägt bei einem echten Wechsel genau ein Ereignis ein", async () => {
    const { bodies } = stubGithub({});
    await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply", limit: 1 }), ADMIN);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].match(/event: status-changed/g)).toHaveLength(1);
    expect(bodies[0]).toMatch(/from: raw\n\s+to: rejected/);
  });

  it("wiederholt einen von GitHub als veraltet abgewiesenen Schreibvorgang", async () => {
    const { written } = stubGithub({ conflicts: 1 });
    const hit = await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply", limit: 1 }), ADMIN);
    const { applied } = JSON.parse(hit.body) as { applied: Array<{ id: string; ok: boolean }> };
    expect(applied).toEqual([{ id: "AAAA-1", to: "rejected", ok: true }]);
    expect(written).toEqual(["AAAA-1"]);
  });

  it("verliert keine KI-Note an einen solchen Konflikt", async () => {
    const key = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-key";
    try {
      const { bodies } = stubGithub({ withoutScore: true, conflicts: 1, judge: "SCHWÄCHE: referiert nur.\nSCORE: 3\nBEGRÜNDUNG: Paraphrase ohne eigenen Schritt." });
      const hit = await post(port, "/api/admin/auto-curate", JSON.stringify({ mode: "apply", limit: 1, scoreOnly: true }), ADMIN);
      const r = JSON.parse(hit.body) as { scored: number; scoreFailed: unknown[] };
      expect(r.scoreFailed).toEqual([]);
      expect(r.scored).toBe(1);
      expect(bodies[0]).toContain("ai_score: 3");
    } finally {
      if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key;
    }
  });

  it("ungültiges JSON bleibt ein 400er, jetzt mit JSON-Antwort", async () => {
    const hit = await post(port, "/api/admin/auto-curate", "{kaputt");
    expect(hit.status).toBe(400);
    expect(JSON.parse(hit.body)).toEqual({ error: "Ungültige Anfrage" });
  });
});

describe("classifyForAutoCurate", () => {
  const limits = { aiMin: 4, corpusMin: 0.55, aiReject: 2, corpusReject: 0.3, werkMin: 0.55, conceptMin: 0.65, conceptReject: 0.62 };
  const keine = new Map<string, string>();
  const bad = { id: "X", status: "raw", prompt: "Frage", ai_score: 1, corpusVoiceScore: 0.8 };

  it("lehnt redaktionelle und Leser-Texte nie ab, KI-Texte weiterhin", () => {
    expect(classifyForAutoCurate({ ...bad, contextMeta: { origin: "editorial" } }, limits, keine).decision).toBe("review");
    expect(classifyForAutoCurate({ ...bad, contextMeta: { kind: "duell" } }, limits, keine).decision).toBe("review");
    expect(classifyForAutoCurate(bad, limits, keine).decision).toBe("reject");
  });

  it("gibt redaktionelle und Leser-Texte auch nicht automatisch frei", () => {
    const good = { ...bad, ai_score: 5, contextMeta: { origin: "editorial" } };
    expect(classifyForAutoCurate(good, limits, keine).decision).toBe("review");
  });

  it("gibt eine Variante eines veröffentlichten Masters nicht automatisch frei", () => {
    const good = { ...bad, ai_score: 5 };
    expect(classifyForAutoCurate(good, limits, keine).decision).toBe("approve");
    const drin = synthesizedVariants([{ id: "MASTER-1", status: "published", is_master: true, master_of: ["X"] }]);
    const urteil = classifyForAutoCurate(good, limits, drin);
    expect(urteil.decision).toBe("review");
    expect(urteil.reason).toContain("MASTER-1");
    // Klar Schlechtes bleibt abgelehnt, auch als Variante.
    expect(classifyForAutoCurate(bad, limits, drin).decision).toBe("reject");
  });

  it("ein verworfener Master und ein Nicht-Master halten nichts zurück", () => {
    expect(synthesizedVariants([
      { id: "MASTER-1", status: "rejected", is_master: true, master_of: ["X"] },
      { id: "E", status: "published", master_of: ["X"] },
    ]).size).toBe(0);
  });
});

describe("apiErrorHandler", () => {
  let server: Server;
  let port = 0;

  beforeAll(async () => {
    process.env.ADMIN_TOKEN = ADMIN;
    process.env.GITHUB_TOKEN = GH;
    const app = express();
    app.post("/api/wirft", async () => { throw new Error(`kaputt mit ${GH}`); });
    app.post("/api/strom", async (_req, res) => { res.write("data: a\n\n"); throw new Error("mitten im Strom"); });
    app.use(apiErrorHandler);
    server = http.createServer(app);
    port = await listen(server);
  });
  afterEach(() => { vi.restoreAllMocks(); });
  afterAll(async () => {
    await close(server);
    if (saved.admin === undefined) delete process.env.ADMIN_TOKEN; else process.env.ADMIN_TOKEN = saved.admin;
    if (saved.gh === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = saved.gh;
  });

  it("zeigt den Grund nur mit Admin-Token und nie ein Secret", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const anon = await post(port, "/api/wirft", "{}");
    expect(anon.status).toBe(500);
    expect(anon.type).toContain("application/json");
    expect(JSON.parse(anon.body)).toEqual({ error: "Interner Serverfehler" });

    const admin = await post(port, "/api/wirft", "{}", ADMIN);
    expect(JSON.parse(admin.body)).toEqual({ error: "Interner Serverfehler: kaputt mit [redacted]" });

    const logged = log.mock.calls.flat().join("\n");
    expect(logged).toContain("POST /api/wirft → 500");
    expect(logged).not.toContain(GH);
  });

  it("schreibt nicht in eine Antwort, die schon läuft", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(post(port, "/api/strom", "{}")).rejects.toThrow();
  });
});

describe("describeError", () => {
  it("holt den Grund aus cause", () => {
    expect(describeError(networkError())).toBe("fetch failed (ECONNRESET: read ECONNRESET)");
    expect(describeError(new Error("schlicht"))).toBe("schlicht");
    expect(describeError("Text")).toBe("Text");
  });
});
