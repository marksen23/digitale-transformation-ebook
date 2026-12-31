/**
 * Eingang, Schritt 3: bewerten, entscheiden und bei Freigabe ins öffentliche
 * Repository verschieben. Abgelehntes bleibt privat.
 */
import fs from "node:fs";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import YAML from "yaml";
import { CONFIG_FIELDS, type AutoCurateThresholds } from "../lib/adminConfig.js";
import { eingangTarget, listEingangFiles, toCandidate } from "../lib/eingangStore.js";
import { promoteFromEingang, rejectInEingang, runEingangAutoCurate } from "../routes/admin/eingang.js";

const EINGANG = "/repos/marksen23/eingang/";
const PUBLIC = "/repos/marksen23/digitale-transformation-ebook/";
const feld = (key: string) => CONFIG_FIELDS.find(f => f.key === key)!.default as number;
const T: AutoCurateThresholds = {
  aiMin: feld("AUTO_CURATE_AI_MIN"), corpusMin: feld("AUTO_CURATE_CORPUS_MIN"), aiReject: feld("AUTO_CURATE_AI_REJECT"),
  corpusReject: feld("AUTO_CURATE_CORPUS_REJECT"), werkMin: feld("AUTO_CURATE_WERK_MIN"),
  conceptMin: feld("AUTO_CURATE_CONCEPT_MIN"), conceptReject: feld("AUTO_CURATE_CONCEPT_REJECT"),
};

function md(id: string, extra: string[] = [], scores = "  corpus_voice: 0.8\n  concept_voice: 0.75\n  werk_voice: 0.8\n  novelty: false\n  top_neighbour: 0.8\n  curated_reference: 500"): string {
  return [
    "---", `id: ${id}`, "ts: 2026-12-31T10:00:00.000Z", "endpoint: dialog", 'anchor: "dialog:freiheit+werden"',
    'nodeIds: ["freiheit", "werden"]', "status: raw", 'content_hash: "67488783e3172707"',
    ...extra, ...(scores ? ["ingest_scores:", scores] : []),
    "audit_trail:", "  - event: created", "    ts: 2026-12-31T10:00:00.000Z", "    actor: system",
    "---", "", "## Frage", "", `Frage zu ${id}?`, "", "## Antwort", "", "Eine Antwort, lang genug für den Korpus.", "",
  ].join("\n");
}
/** Frontmatter mit der yaml-Bibliothek gelesen: Listen bleiben Listen, Zahlen Zahlen. */
const parseFrontmatter = (text: string) => ({ fm: YAML.parse(text.match(/^---\n([\s\S]*?)\n---/)![1]) as Record<string, unknown> });
const pfad = (id: string) => `content/resonanzen/raw/dialog/freiheit+werden/2026-12-31-${id}.md`;

/** Zwei Repositories in einer Attrappe: der private Eingang und das öffentliche. */
function welt(opts: { eingang: Record<string, string>; public?: Record<string, string>; judge?: string; index?: boolean; failPublicPut?: boolean; failDelete?: boolean; conflictOnce?: boolean }) {
  const eingang = new Map(Object.entries(opts.eingang).map(([id, content]) => [pfad(id), { content, sha: `sha-${id}-1` }]));
  const pub = new Map(Object.entries(opts.public ?? {}).map(([id, content]) => [pfad(id), content]));
  const log: string[] = [];
  let conflict = opts.conflictOnce === true;
  const b64 = (s: string) => Buffer.from(s, "utf-8").toString("base64");
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("generativelanguage.googleapis.com")) {
      if (!opts.judge) throw new Error("kein Richter erwartet");
      return reply({ candidates: [{ content: { parts: [{ text: opts.judge }] }, finishReason: "STOP" }] });
    }
    if (url.includes("raw.githubusercontent.com")) return reply({}, 404);
    if (url.includes("resonanzen-index.json")) {
      if (method !== "GET" || !opts.index) return reply({ message: "Not Found" }, 404);
      return reply({ sha: "index-sha", encoding: "base64", content: b64(JSON.stringify({ entries: [] })) });
    }
    const path = decodeURIComponent(url.split("/contents/")[1]?.split("?")[0] ?? "");
    if (url.includes(EINGANG)) {
      if (url.includes("/git/trees/")) return reply({ tree: [...eingang.keys()].map(p => ({ type: "blob", path: p })) });
      const have = eingang.get(path);
      if (method === "GET") return have ? reply({ sha: have.sha, content: b64(have.content) }) : reply({}, 404);
      const body = JSON.parse(String(init?.body)) as { sha?: string; content?: string; message: string };
      if (method === "DELETE") {
        if (opts.failDelete) return reply({ message: "kaputt" }, 422);
        if (!have) return reply({}, 404);
        eingang.delete(path); log.push(`eingang DELETE ${path}`); return reply({});
      }
      if (conflict) { conflict = false; return reply({ message: "is at 0714 but expected 1702" }, 409); }
      if (have && body.sha !== have.sha) return reply({ message: "sha passt nicht" }, 409);
      eingang.set(path, { content: Buffer.from(body.content ?? "", "base64").toString("utf-8"), sha: `${have?.sha ?? "sha"}-n` });
      log.push(`eingang PUT ${body.message}`); return reply({});
    }
    if (url.includes(PUBLIC)) {
      if (method === "GET") return pub.has(path) ? reply({ sha: "pub-sha", content: b64(pub.get(path)!) }) : reply({}, 404);
      if (method === "PUT") {
        if (opts.failPublicPut) return reply({ message: "Server Error" }, 500);
        const body = JSON.parse(String(init?.body)) as { content: string; message: string; sha?: string };
        pub.set(path, Buffer.from(body.content, "base64").toString("utf-8"));
        log.push(`public PUT ${body.message}`); return reply({});
      }
    }
    throw new Error(`unerwarteter Abruf: ${method} ${url}`);
  });
  return { eingang, pub, log };
}

describe("Kuratierung aus dem Eingang", () => {
  const saved = { token: process.env.GITHUB_TOKEN, eingang: process.env.EINGANG_REPO, key: process.env.GEMINI_API_KEY };
  beforeEach(() => {
    process.env.GITHUB_TOKEN = "test-token";
    process.env.EINGANG_REPO = "marksen23/eingang";
    process.env.GEMINI_API_KEY = "test-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals(); vi.restoreAllMocks();
    for (const [key, value] of [["GITHUB_TOKEN", saved.token], ["EINGANG_REPO", saved.eingang], ["GEMINI_API_KEY", saved.key]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  async function laden(id: string) {
    const target = eingangTarget()!;
    const file = (await listEingangFiles(target)).files.find(f => f.path === pfad(id))!;
    return { target, file, cand: toCandidate(file)! };
  }
  const lauf = (mode: "preview" | "apply", extra: Partial<Parameters<typeof runEingangAutoCurate>[1]> = {}) =>
    runEingangAutoCurate(eingangTarget()!, { mode, cap: 50, off: 0, skipReject: false, scoreOnly: false, rescore: false, thresholds: T, synthesized: new Map(), ...extra });

  it("liest Gate-Werte, Note und Echos eines Eintrags", async () => {
    welt({ eingang: { "AAA-1": md("AAA-1", ["ai_score: 4", 'echoes_of: ["X-1"]']) } });
    const { cand } = await laden("AAA-1");
    expect(cand).toMatchObject({
      id: "AAA-1", status: "raw", ai_score: 4, corpusVoiceScore: 0.8, conceptVoiceScore: 0.75, werkVoiceScore: 0.8,
      novelty: false, nearDuplicates: ["X-1"], prompt: "Frage zu AAA-1?",
    });
  });

  it("Freigabe schreibt öffentlich mit Prüfpfad und löscht im Eingang", async () => {
    const w = welt({ eingang: { "AAA-1": md("AAA-1", ["ai_score: 4"]) } });
    const { target, file, cand } = await laden("AAA-1");
    expect(await promoteFromEingang(target, file, cand, "approved", "auto-curate")).toEqual({ ok: true });
    expect(w.eingang.size).toBe(0);
    const { fm } = parseFrontmatter(w.pub.get(pfad("AAA-1"))!);
    expect(fm.status).toBe("approved");
    expect(fm.content_hash).toBe("67488783e3172707"); // Hex bleibt Zeichenkette (Fallstrick #22)
    const trail = fm.audit_trail as Array<Record<string, unknown>>;
    expect(trail.map(e => e.event)).toEqual(["created", "status-changed", "moved-from-eingang"]);
    expect(trail[1]).toMatchObject({ from: "raw", to: "approved", actor: "auto-curate" });
    // Reihenfolge: erst öffentlich, dann löschen.
    expect(w.log.map(l => l.split(" ").slice(0, 2).join(" "))).toEqual(["public PUT", "eingang DELETE"]);
  });

  it("lässt den Eintrag im Eingang, wenn das öffentliche Schreiben scheitert", async () => {
    const w = welt({ eingang: { "AAA-1": md("AAA-1") }, failPublicPut: true });
    const { target, file, cand } = await laden("AAA-1");
    const r = await promoteFromEingang(target, file, cand, "approved", "admin");
    expect(r.ok).toBe(false);
    expect(w.eingang.has(pfad("AAA-1"))).toBe(true);
    expect(w.pub.size).toBe(0);
  });

  it("meldet einen Eintrag, der öffentlich ist und im Eingang hängen blieb, und räumt beim nächsten Mal auf", async () => {
    const w = welt({ eingang: { "AAA-1": md("AAA-1") }, failDelete: true });
    const first = await laden("AAA-1");
    const r1 = await promoteFromEingang(first.target, first.file, first.cand, "approved", "admin");
    expect(r1).toMatchObject({ ok: true, note: expect.stringContaining("noch im Eingang") });
    expect(w.pub.has(pfad("AAA-1"))).toBe(true);

    const öffentlich = w.pub.get(pfad("AAA-1"))!;
    const w2 = welt({ eingang: { "AAA-1": md("AAA-1") }, public: { "AAA-1": öffentlich } });
    const second = await laden("AAA-1");
    const r2 = await promoteFromEingang(second.target, second.file, second.cand, "approved", "admin");
    expect(r2).toMatchObject({ ok: true, note: expect.stringContaining("stand schon öffentlich") });
    expect(w2.eingang.size).toBe(0);
    expect(w2.pub.get(pfad("AAA-1"))).toBe(öffentlich); // nichts doppelt geschrieben
    expect(w2.log.filter(l => l.startsWith("public PUT"))).toEqual([]);
  });

  it("überschreibt keinen fremden öffentlichen Eintrag am selben Pfad", async () => {
    const w = welt({ eingang: { "AAA-1": md("AAA-1") }, public: { "AAA-1": md("ZZZ-9") } });
    const { target, file, cand } = await laden("AAA-1");
    const r = await promoteFromEingang(target, file, cand, "approved", "admin");
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("anderer Eintrag") });
    expect(w.eingang.size).toBe(1);
  });

  it("Ablehnung bleibt privat und trägt den Prüfpfad", async () => {
    const w = welt({ eingang: { "AAA-1": md("AAA-1") }, conflictOnce: true });
    const { target, file, cand } = await laden("AAA-1");
    expect(await rejectInEingang(target, file, cand, "auto-curate")).toEqual({ ok: true });
    expect(w.pub.size).toBe(0);
    const { fm } = parseFrontmatter(w.eingang.get(pfad("AAA-1"))!.content);
    expect(fm.status).toBe("rejected");
    expect((fm.audit_trail as Array<Record<string, unknown>>).at(-1)).toMatchObject({ event: "status-changed", to: "rejected" });
  });

  it("der Lauf bewertet, gibt frei, lehnt ab und hält zurück, mit dem Gate der Auto-Kuratierung", async () => {
    const w = welt({
      judge: "SCORE: 4\nREASON: trägt",
      eingang: {
        "GUT-1": md("GUT-1"),                                      // ohne Note: wird bewertet, dann frei
        "SCHLECHT-2": md("SCHLECHT-2", ["ai_score: 1"]),           // Note 1: abgelehnt
        "ECHO-3": md("ECHO-3", ["ai_score: 5", 'echoes_of: ["X-1"]']), // Echo: Mensch entscheidet
        "OHNE-4": md("OHNE-4", ["ai_score: 5"], ""),               // keine Gate-Werte: zurückgehalten
        "ALT-5": md("ALT-5").replace("status: raw", "status: rejected"), // schon entschieden: kein Kandidat
      },
    });
    const r = await lauf("apply");
    expect(r.poolSize).toBe(4);
    expect(r.scored).toBe(1);
    expect(r.scoreFailed).toEqual([]);
    expect(r.counts).toEqual({ approve: 1, reject: 1, review: 2 });
    expect(r.applied).toEqual([{ id: "SCHLECHT-2", to: "rejected", ok: true }, { id: "GUT-1", to: "approved", ok: true }]
      .sort((a, b) => r.applied!.findIndex(x => x.id === a.id) - r.applied!.findIndex(x => x.id === b.id)));
    expect([...w.pub.keys()]).toEqual([pfad("GUT-1")]);
    const öffentlich = parseFrontmatter(w.pub.get(pfad("GUT-1"))!).fm;
    expect(öffentlich.status).toBe("approved");
    expect(öffentlich.ai_score).toBe(4); // die Note wandert mit
    expect([...w.eingang.keys()].sort()).toEqual(["ALT-5", "ECHO-3", "OHNE-4", "SCHLECHT-2"].map(pfad).sort());
    expect(r.review.map(x => x.reason).join(" | ")).toMatch(/Echo.*corpusVoiceScore|corpusVoiceScore.*Echo/);
  });

  it("preview und scoreOnly ändern keinen Status", async () => {
    const w = welt({ judge: "SCORE: 4\nREASON: trägt", eingang: { "GUT-1": md("GUT-1", ["ai_score: 4"]), "NEU-2": md("NEU-2") } });
    const vorher = w.eingang.get(pfad("GUT-1"))!.content;
    const p = await lauf("preview");
    expect(p.counts.approve).toBe(1);
    expect(p).not.toHaveProperty("applied");
    const s = await lauf("apply", { scoreOnly: true });
    expect(s.scored).toBe(1);
    expect(s.applied).toEqual([]);
    expect(w.pub.size).toBe(0);
    expect(w.eingang.get(pfad("GUT-1"))!.content).toBe(vorher);
  });

  it("skipReject lässt Ablehnungen liegen", async () => {
    const w = welt({ eingang: { "SCHLECHT-2": md("SCHLECHT-2", ["ai_score: 1"]) } });
    const r = await lauf("apply", { skipReject: true });
    expect(r.counts.reject).toBe(1);
    expect(r.applied).toEqual([]);
    expect(parseFrontmatter(w.eingang.get(pfad("SCHLECHT-2"))!.content).fm.status).toBe("raw");
  });

  it("ein leeres oder noch nicht angelegtes Repository ist ein leerer Eingang, kein Fehler", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ message: "Git Repository is empty." }), { status: 409 }));
    expect(await listEingangFiles(eingangTarget()!)).toEqual({ files: [] });
  });

  it("nennt den Grund, wenn der Eingang nicht lesbar ist", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401, statusText: "Unauthorized" }));
    const r = await lauf("apply");
    expect(r.error).toContain("401");
    expect(r.poolSize).toBe(0);
  });
});

describe("Eingang über die Admin-Routen", () => {
  const ADMIN = "test-admin-token";
  const saved = { admin: process.env.ADMIN_TOKEN, token: process.env.GITHUB_TOKEN, eingang: process.env.EINGANG_REPO };
  let server: Server; let port = 0; let dir = "";

  function call(method: "GET" | "POST", urlPath: string, body?: unknown, token: string | null = ADMIN): Promise<{ status: number; json: Record<string, unknown> }> {
    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: "127.0.0.1", port, method, path: urlPath,
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      }, res => {
        let text = ""; res.setEncoding("utf8");
        res.on("data", c => { text += c; });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(text || "{}") as Record<string, unknown> }));
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  beforeAll(async () => {
    process.env.ADMIN_TOKEN = ADMIN; process.env.GITHUB_TOKEN = "test-token";
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dt-eingang-"));
    ({ server } = createApp(path.join(dir, "server")));
    port = await new Promise<number>(r => server.listen(0, "127.0.0.1", () => r((server.address() as AddressInfo).port)));
  });
  beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete process.env.EINGANG_REPO; });
  afterAll(async () => {
    await new Promise<void>(r => server.close(() => r()));
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [key, value] of [["ADMIN_TOKEN", saved.admin], ["GITHUB_TOKEN", saved.token], ["EINGANG_REPO", saved.eingang]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  it("verlangt den Admin-Token", async () => {
    process.env.EINGANG_REPO = "marksen23/eingang";
    welt({ eingang: { "AAA-1": md("AAA-1") } });
    expect((await call("GET", "/api/admin/eingang", undefined, null)).status).toBe(401);
    expect((await call("POST", "/api/admin/eingang/curate", { id: "AAA-1", status: "approved" }, null)).status).toBe(401);
  });

  it("meldet ohne Schalter einen ausgeschalteten Eingang und entscheidet nichts", async () => {
    welt({ eingang: {} });
    expect((await call("GET", "/api/admin/eingang")).json).toEqual({ enabled: false, entries: [] });
    expect((await call("POST", "/api/admin/eingang/curate", { id: "AAA-1", status: "approved" })).status).toBe(409);
  });

  it("listet, was wartet, und gibt von Hand frei", async () => {
    process.env.EINGANG_REPO = "marksen23/eingang";
    const w = welt({ eingang: { "AAA-1": md("AAA-1", ["ai_score: 4"]) } });
    const list = await call("GET", "/api/admin/eingang");
    expect(list.json).toMatchObject({ enabled: true, count: 1 });
    expect((list.json.entries as Array<{ id: string }>)[0]).toMatchObject({ id: "AAA-1", ai_score: 4, corpusVoiceScore: 0.8 });

    expect((await call("POST", "/api/admin/eingang/curate", { id: "AAA-1", status: "vielleicht" })).status).toBe(400);
    expect((await call("POST", "/api/admin/eingang/curate", { id: "FEHLT-9", status: "approved" })).status).toBe(404);
    const ok = await call("POST", "/api/admin/eingang/curate", { id: "AAA-1", status: "approved" });
    expect(ok).toMatchObject({ status: 200, json: { ok: true, id: "AAA-1", status: "approved" } });
    expect(w.eingang.size).toBe(0);
    expect(parseFrontmatter(w.pub.get(pfad("AAA-1"))!).fm.status).toBe("approved");
    expect((parseFrontmatter(w.pub.get(pfad("AAA-1"))!).fm.audit_trail as Array<Record<string, unknown>>).at(-2)).toMatchObject({ actor: "admin", to: "approved" });
  });

  it("die Auto-Kuratierung nimmt den Eingang mit, sobald er eingeschaltet ist", async () => {
    welt({ eingang: { "AAA-1": md("AAA-1", ["ai_score: 4"]) }, index: true });
    const aus = await call("POST", "/api/admin/auto-curate", { mode: "preview" });
    expect(aus.status).toBe(200);
    expect(aus.json).not.toHaveProperty("eingang");

    process.env.EINGANG_REPO = "marksen23/eingang";
    const w = welt({ eingang: { "AAA-1": md("AAA-1", ["ai_score: 4"]) }, index: true });
    const vorschau = await call("POST", "/api/admin/auto-curate", { mode: "preview" });
    expect(vorschau.json.eingang).toMatchObject({ poolSize: 1, counts: { approve: 1, reject: 0, review: 0 } });
    expect(w.pub.size).toBe(0);
    const lauf = await call("POST", "/api/admin/auto-curate", { mode: "apply" });
    expect((lauf.json.eingang as { applied: unknown[] }).applied).toEqual([{ id: "AAA-1", to: "approved", ok: true }]);
    expect(w.pub.has(pfad("AAA-1"))).toBe(true);
    expect(w.eingang.size).toBe(0);
  });
});
