/**
 * Phase D: ein Automat erhebt reife Verbindungen. Geprüft wird die Regel
 * (`planAutoPromotions`) und der Weg durch die Route bis zum Schreiben.
 *
 * Der Automat hat keine eigene Vorstellung von Reife. Was er zusätzlich
 * verlangt, betrifft die Datei: Zählung nach Gelegenheiten, nicht alt.
 */
import fs from "node:fs";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { autoPromoteNote, planAutoPromotions, RIPENESS_MAX_AGE_DAYS } from "../lib/autoPromoteEdges.js";
import { pairKey, type EdgeLayer, type PromotedEdge } from "../lib/conceptEdges.js";
import { canonicalEdgeKeys, nodeSrv } from "../lib/graphContext.js";

const STAND = "2026-12-28T03:08:15.407Z";
const JETZT = new Date("2026-12-28T05:37:00Z");
const kante = (a: string, b: string, mehr: Record<string, unknown> = {}) =>
  ({ a, b, evidence: 3, entries: 4, lift: 2, persistence: 5, ripe: true, missing: [], ...mehr });
const datei = (edges: unknown[], mehr: Record<string, unknown> = {}) =>
  ({ generatedAt: STAND, counting: "occasions", edges, ...mehr });
const LEER: EdgeLayer = { edges: [], removed: [] };
const IDS = new Set(["a", "b", "c", "d", "e"]);
const plane = (ripeness: unknown, mehr: Partial<Parameters<typeof planAutoPromotions>[0]> = {}) =>
  planAutoPromotions({ ripeness, layer: LEER, canonicalKeys: new Set(), validIds: IDS, max: 5, now: JETZT, ...mehr });
const paare = (l: Array<{ a: string; b: string }>) => l.map(p => `${p.a}-${p.b}`);
const erhoben = (source: string, target: string): PromotedEdge => ({ source, target, createdAt: STAND, actor: "admin" });

describe("planAutoPromotions", () => {
  it("nimmt nur, was der Rebuild reif nennt", () => {
    const p = plane(datei([kante("a", "b"), kante("c", "d", { ripe: false, missing: ["evidence 2 < 3"] })]));
    expect(p.blocked).toBeNull();
    expect(p.ripe).toBe(1);
    expect(paare(p.selected)).toEqual(["a-b"]);
  });

  it("übergeht, worüber schon entschieden ist, und nennt den Grund", () => {
    const layer: EdgeLayer = {
      edges: [erhoben("b", "a")],
      removed: [{ ...erhoben("c", "d"), reason: "keine Stelle im Werk", removedAt: STAND, removedBy: "admin" }],
    };
    const p = plane(datei([kante("a", "b"), kante("c", "d"), kante("a", "c"), kante("a", "x"), kante("d", "e")]),
      { layer, canonicalKeys: new Set([pairKey("a", "c")]) });
    expect(paare(p.selected)).toEqual(["d-e"]);
    expect(p.skipped.map(s => s.reason)).toEqual([
      "ist schon erhoben",
      "bewusst entfernt: keine Stelle im Werk",
      "steht schon im handgesetzten Netz",
      "unbekannter Begriff: x",
    ]);
  });

  it("erhebt höchstens `max` je Lauf, die tragfähigste zuerst", () => {
    const edges = [kante("a", "b"), kante("c", "d", { evidence: 5 }), kante("a", "e", { lift: 9 })];
    expect(paare(plane(datei(edges), { max: 2 }).selected)).toEqual(["c-d", "a-e"]);
    const aus = plane(datei(edges), { max: 0 });
    expect(aus.selected).toEqual([]);
    // Ausgeschaltet sieht man trotzdem, was wartet.
    expect(paare(aus.candidates)).toEqual(["c-d", "a-e", "a-b"]);
  });

  it("erhebt nichts aus einer Datei, die Einträge statt Gelegenheiten zählt", () => {
    const p = plane({ generatedAt: STAND, edges: [kante("a", "b")] });
    expect(p.blocked).toContain("Gelegenheiten");
    expect(p.selected).toEqual([]);
    expect(paare(p.candidates)).toEqual(["a-b"]);
  });

  it("erhebt nichts aus einer alten oder unlesbaren Datei", () => {
    const alt = new Date(Date.parse(STAND) + (RIPENESS_MAX_AGE_DAYS + 1) * 86_400_000);
    expect(plane(datei([kante("a", "b")]), { now: alt }).blocked).toContain("älter als");
    expect(plane(datei([kante("a", "b")]), { now: alt }).selected).toEqual([]);
    expect(plane(datei([kante("a", "b")], { generatedAt: undefined })).blocked).toContain("von wann");
    expect(plane(null).blocked).toContain("nicht lesbar");
    expect(plane({ edges: "kaputt" }).blocked).toContain("nicht lesbar");
  });

  it("liest die committete Datei so, wie der Rebuild sie schreibt", () => {
    // Am echten Artefakt, nicht an einer Attrappe: ein Typ über JSON ist eine Behauptung.
    const echt = JSON.parse(fs.readFileSync(path.join(process.cwd(), "client/public/concept-ripeness.json"), "utf-8")) as { generatedAt: string; edges: Array<{ ripe: boolean }> };
    const p = planAutoPromotions({
      ripeness: echt, layer: LEER, canonicalKeys: canonicalEdgeKeys,
      validIds: new Set(nodeSrv.keys()), max: 99, now: new Date(echt.generatedAt),
    });
    expect(p.blocked).toBeNull();
    expect(p.ripe).toBe(echt.edges.filter(e => e.ripe).length);
    expect(p.skipped.filter(s => s.reason === "Eintrag unvollständig")).toEqual([]);
    expect(p.candidates.length + p.skipped.length).toBe(p.ripe);
  });

  it("schreibt in die Notiz, woran die Kante erkannt wurde", () => {
    expect(autoPromoteNote({ a: "a", b: "b", evidence: 3, entries: 4, lift: 7.29, persistence: 14 }))
      .toBe("Automatisch erhoben: 3 Gelegenheiten aus 4 Einträgen, 7,29-mal häufiger als erwartet, 14 Tagespunkte in Folge.");
    expect(autoPromoteNote({ a: "a", b: "b", evidence: 3, lift: 2, persistence: 3 })).not.toContain("Einträgen");
  });
});

// ─── Durch die Route ───────────────────────────────────────────────────────
const ADMIN = "test-admin-token";
const saved = { admin: process.env.ADMIN_TOKEN, gh: process.env.GITHUB_TOKEN, max: process.env.AUTO_PROMOTE_EDGE_MAX };
const setEnv = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };

function post(port: number, body: unknown, token?: string): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1", port, method: "POST", path: "/api/admin/auto-promote-edges",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, res => {
      let text = "";
      res.on("error", reject);
      res.setEncoding("utf8");
      res.on("data", c => { text += c; });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(text) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

/** Zwei echte Begriffe ohne handgesetzte Kante, damit die Route sie nicht selbst aussortiert. */
const [A, B, C] = ["gelassenheit", "schweigen", "dasein"];

/** GitHub-Attrappe: hält concept-edges.json und merkt sich jeden Schreibvorgang. */
function stubGithub(ripeness: unknown, start: { edges?: PromotedEdge[]; removed?: unknown[] } = {}) {
  let file = { generatedAt: STAND, edges: start.edges ?? [], removed: start.removed ?? [] };
  const written: PromotedEdge[][] = [];
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("raw.githubusercontent.com")) {
      return url.endsWith("/concept-ripeness.json") && ripeness !== undefined ? reply(ripeness) : reply({}, 404);
    }
    if (url.includes("/contents/client/public/concept-edges.json")) {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as { content: string };
        file = JSON.parse(Buffer.from(body.content, "base64").toString("utf-8"));
        written.push(file.edges);
        return reply({});
      }
      return reply({ sha: "s", content: Buffer.from(JSON.stringify(file), "utf-8").toString("base64") });
    }
    throw new Error(`unerwarteter Abruf: ${url}`);
  });
  return { written, stand: () => file };
}

describe("POST /api/admin/auto-promote-edges", () => {
  let server: Server;
  let port = 0;
  let dir = "";
  const frisch = () => datei([kante(A, B), kante(A, C, { evidence: 9 })], { generatedAt: new Date().toISOString() });

  beforeAll(async () => {
    process.env.ADMIN_TOKEN = ADMIN;
    process.env.GITHUB_TOKEN = "test-github-token";
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dt-autopromote-"));
    ({ server } = createApp(path.join(dir, "server")));
    port = await new Promise<number>(resolve => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.AUTO_PROMOTE_EDGE_MAX; });
  afterAll(async () => {
    await new Promise<void>(resolve => { server.close(() => resolve()); });
    fs.rmSync(dir, { recursive: true, force: true });
    setEnv("ADMIN_TOKEN", saved.admin); setEnv("GITHUB_TOKEN", saved.gh); setEnv("AUTO_PROMOTE_EDGE_MAX", saved.max);
  });

  it("die Prüfbegriffe taugen: bekannt und ohne handgesetzte Kante", () => {
    for (const id of [A, B, C]) expect(nodeSrv.has(id), id).toBe(true);
    expect(canonicalEdgeKeys.has(pairKey(A, B))).toBe(false);
    expect(canonicalEdgeKeys.has(pairKey(A, C))).toBe(false);
  });

  it("verlangt den Admin-Token", async () => {
    const { written } = stubGithub(frisch());
    expect((await post(port, { mode: "apply" })).status).toBe(401);
    expect(written).toEqual([]);
  });

  it("schreibt nichts, solange der Schalter auf 0 steht, zeigt aber, was wartet", async () => {
    const { written } = stubGithub(frisch());
    const hit = await post(port, { mode: "apply" }, ADMIN);
    expect(hit.status).toBe(200);
    expect(hit.json).toMatchObject({ enabled: false, max: 0, selected: [], applied: [] });
    expect(paare(hit.json.candidates as Array<{ a: string; b: string }>)).toEqual([`${A}-${C}`, `${A}-${B}`]);
    expect(written).toEqual([]);
  });

  it("zeigt in der Vorschau, was ein Lauf täte, und schreibt nichts", async () => {
    process.env.AUTO_PROMOTE_EDGE_MAX = "1";
    const { written } = stubGithub(frisch());
    const hit = await post(port, { mode: "preview" }, ADMIN);
    expect(hit.json).toMatchObject({ mode: "preview", enabled: true, max: 1 });
    expect(paare(hit.json.selected as Array<{ a: string; b: string }>)).toEqual([`${A}-${C}`]);
    expect(hit.json.applied).toBeUndefined();
    expect(written).toEqual([]);
  });

  it("erhebt eingeschaltet höchstens `max`, als `auto` und mit Notiz", async () => {
    process.env.AUTO_PROMOTE_EDGE_MAX = "1";
    const gh = stubGithub(frisch());
    const hit = await post(port, { mode: "apply" }, ADMIN);
    expect(hit.json.applied).toEqual([{ a: A, b: C, ok: true, already: false }]);
    expect(gh.written).toHaveLength(1);
    expect(gh.stand().edges).toEqual([expect.objectContaining({
      source: A, target: C, actor: "auto", evidence: 9, note: expect.stringContaining("Automatisch erhoben: 9 Gelegenheiten"),
    })]);
  });

  it("lässt bewusst Entferntes entfernt und führt `removed` beim Schreiben mit", async () => {
    process.env.AUTO_PROMOTE_EDGE_MAX = "5";
    const weg = { ...erhoben(C, A), reason: "trägt nicht", removedAt: STAND, removedBy: "admin" };
    const gh = stubGithub(frisch(), { removed: [weg] });
    const hit = await post(port, { mode: "apply" }, ADMIN);
    expect(hit.json.applied).toEqual([{ a: A, b: B, ok: true, already: false }]);
    expect(gh.stand().edges.map(e => pairKey(e.source, e.target))).toEqual([pairKey(A, B)]);
    expect(gh.stand().removed).toEqual([weg]);
  });

  it("erhebt nichts, wenn die Reifegrade nicht zu lesen sind", async () => {
    process.env.AUTO_PROMOTE_EDGE_MAX = "5";
    const { written } = stubGithub(undefined);
    const hit = await post(port, { mode: "apply" }, ADMIN);
    expect(hit.json).toMatchObject({ blocked: expect.stringContaining("nicht lesbar"), applied: [] });
    expect(written).toEqual([]);
  });
});
