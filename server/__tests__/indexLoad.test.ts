import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INDEX_TOKEN_MISSING } from "../lib/githubContents.js";
import { appendToIndex, getIndexUpdaterHealth, lastIndexLoadError, loadIndex, updateInIndex } from "../lib/indexUpdater.js";

const TOKEN = "test-github-token";
const savedToken = process.env.GITHUB_TOKEN;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const indexDoc = {
  generatedAt: "2026-12-16T21:43:05.081Z",
  count: 1,
  entries: [{
    id: "RAW-1",
    ts: "2026-12-16T21:40:14.982Z",
    endpoint: "analyse",
    anchor: "analyse:x",
    nodeIds: [] as string[],
    status: "raw",
    prompt: "Frage",
    response: "Antwort",
    contextMeta: {},
  }],
};

afterEach(() => {
  vi.unstubAllGlobals();
  if (savedToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = savedToken;
});

function header(init: RequestInit | undefined, name: string): string {
  const h = init?.headers;
  if (!h) return "";
  if (h instanceof Headers) return h.get(name) ?? "";
  if (Array.isArray(h)) {
    const found = h.find(([key]) => key.toLowerCase() === name.toLowerCase());
    return found ? String(found[1]) : "";
  }
  const rec = h as Record<string, string>;
  const key = Object.keys(rec).find(k => k.toLowerCase() === name.toLowerCase());
  return key ? rec[key] : "";
}

function jsonResponse(body: unknown, status = 200, statusText = "OK"): Response {
  return new Response(JSON.stringify(body), { status, statusText, headers: { "Content-Type": "application/json" } });
}

describe("loadIndex bei Dateien über 1 MB", () => {
  it("liest den Index über den Roh-Media-Type und behält die SHA", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const urls: string[] = [];
    const accepts: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      urls.push(String(url));
      accepts.push(header(init, "accept"));
      expect(header(init, "authorization")).toBe(`Bearer ${TOKEN}`);
      if (header(init, "accept").includes("vnd.github.raw")) {
        return new Response(JSON.stringify(indexDoc), { status: 200 });
      }
      return jsonResponse({
        sha: "blobsha",
        size: 2_538_197,
        encoding: "none",
        content: "",
      });
    });

    const entries = await loadIndex();
    expect(entries?.map(e => e.id)).toEqual(["RAW-1"]);
    expect(lastIndexLoadError()).toBeNull();
    expect(urls).toHaveLength(2);
    expect(urls.every(u => u.includes("/contents/"))).toBe(true);
    expect(accepts[0]).toContain("application/vnd.github+json");
    expect(accepts[1]).toContain("application/vnd.github.raw");
    expect(urls.some(u => u.includes("/git/blobs/") || u.includes("/commits/"))).toBe(false);
  });

  it("fällt auf die Blob-API zurück, wenn der Roh-Abruf scheitert", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      urls.push(String(url));
      if (header(init, "accept").includes("vnd.github.raw")) {
        return new Response("upstream down", { status: 502, statusText: "Bad Gateway" });
      }
      if (String(url).includes("/git/blobs/blobsha")) {
        return jsonResponse({
          encoding: "base64",
          content: Buffer.from(JSON.stringify(indexDoc), "utf-8").toString("base64"),
          sha: "blobsha",
        });
      }
      return jsonResponse({ sha: "blobsha", size: 2_538_197, encoding: "none", content: "" });
    });

    expect((await loadIndex())?.map(e => e.id)).toEqual(["RAW-1"]);
    expect(urls.some(u => u.endsWith("/git/blobs/blobsha"))).toBe(true);
    expect(urls.some(u => u.includes("/commits/"))).toBe(false);
  });

  it("nennt Größe und beide Fehlschläge, nicht ein fehlendes Token", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (header(init, "accept").includes("vnd.github.raw")) {
        return new Response(JSON.stringify({ message: `raw ${TOKEN}` }), { status: 502, statusText: "Bad Gateway" });
      }
      if (String(url).includes("/git/blobs/")) {
        return new Response(JSON.stringify({ message: "blob down" }), { status: 500, statusText: "Internal Server Error" });
      }
      return jsonResponse({ sha: "blobsha", size: 2_538_197, encoding: "none", content: "" });
    });

    expect(await loadIndex()).toBeNull();
    const error = lastIndexLoadError() ?? "";
    expect(error).toContain("2538197");
    expect(error).toContain("1000000");
    expect(error).toMatch(/Roh-Abruf/);
    expect(error).toMatch(/Blob-API/);
    expect(error).toContain("[redacted]");
    expect(error).not.toContain(TOKEN);
    expect(error).not.toMatch(/GITHUB_TOKEN fehlt/);
  });

  it("sagt bei fehlendem Token genau das, und ruft GitHub nicht auf", async () => {
    delete process.env.GITHUB_TOKEN;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await loadIndex()).toBeNull();
    expect(lastIndexLoadError()).toBe(INDEX_TOKEN_MISSING);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("unterscheidet 401 und 404 von einem leeren Index", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    vi.stubGlobal("fetch", async () => new Response(
      JSON.stringify({ message: `Bad credentials ${TOKEN}` }),
      { status: 401, statusText: "Unauthorized" },
    ));
    expect(await loadIndex()).toBeNull();
    const denied = lastIndexLoadError() ?? "";
    expect(denied).toMatch(/401/);
    expect(denied).toMatch(/Token ist gesetzt/);
    expect(denied).not.toContain(TOKEN);
    expect(denied).not.toMatch(/GITHUB_TOKEN fehlt/);

    vi.stubGlobal("fetch", async () => new Response("missing", { status: 404, statusText: "Not Found" }));
    expect(await loadIndex()).toBeNull();
    expect(lastIndexLoadError()).toMatch(/404/);

    const empty = JSON.stringify({ generatedAt: "t", count: 0, entries: [] });
    vi.stubGlobal("fetch", async () => jsonResponse({
      sha: "empty",
      size: empty.length,
      encoding: "base64",
      content: Buffer.from(empty, "utf-8").toString("base64"),
    }));
    expect(await loadIndex()).toEqual([]);
    expect(lastIndexLoadError()).toBeNull();
  });

  it("lässt ein Rate-Limit ein Rate-Limit bleiben", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ message: "API rate limit exceeded for user" }), {
        status: 403,
        statusText: "Forbidden",
      });
    });
    expect(await loadIndex()).toBeNull();
    expect(lastIndexLoadError()).toMatch(/403/);
    expect(lastIndexLoadError()).toMatch(/Kontingent/);
    expect(lastIndexLoadError()).not.toMatch(/GITHUB_TOKEN fehlt/);
    expect(urls).toHaveLength(1);
  });

  it("löst bei 403 too_large die SHA über den Tree auf und schreibt mit ihr", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const puts: Array<{ sha?: string; content: string }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (method === "PUT") {
        puts.push(JSON.parse(String(init?.body)));
        return new Response("ok", { status: 200 });
      }
      if (header(init, "accept").includes("vnd.github.raw")) {
        return new Response(JSON.stringify(indexDoc), { status: 200 });
      }
      if (u.includes("/commits/")) {
        return jsonResponse({ sha: "commit", commit: { tree: { sha: "root" } } });
      }
      if (u.includes("/git/trees/root")) return jsonResponse({ tree: [{ path: "client", sha: "clientTree", type: "tree" }] });
      if (u.includes("/git/trees/clientTree")) return jsonResponse({ tree: [{ path: "public", sha: "publicTree", type: "tree" }] });
      if (u.includes("/git/trees/publicTree")) {
        return jsonResponse({ tree: [{ path: "resonanzen-index.json", sha: "fromtree", type: "blob" }] });
      }
      return new Response(JSON.stringify({
        message: "This API returns blobs up to 1 MB in size. The requested blob is too large to fetch via the API.",
        errors: [{ resource: "Blob", field: "data", code: "too_large" }],
      }), { status: 403, statusText: "Forbidden" });
    });

    expect((await loadIndex())?.map(e => e.id)).toEqual(["RAW-1"]);
    expect(await updateInIndex("RAW-1", { status: "approved" })).toBe(true);
    expect(puts).toHaveLength(1);
    expect(puts[0].sha).toBe("fromtree");
    const written = JSON.parse(Buffer.from(puts[0].content, "base64").toString("utf-8"));
    expect(written.entries[0].status).toBe("approved");
  });

  it("hängt an einen großen Index an, statt ihn für korrupt zu halten", async () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const puts: Array<{ sha?: string; content: string }> = [];
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "PUT") {
        puts.push(JSON.parse(String(init?.body)));
        return new Response("ok", { status: 201 });
      }
      if (header(init, "accept").includes("vnd.github.raw")) {
        return new Response(JSON.stringify(indexDoc), { status: 200 });
      }
      return jsonResponse({ sha: "blobsha", size: 2_538_197, encoding: "none", content: "" });
    });

    const before = getIndexUpdaterHealth().appendSuccessCount;
    await appendToIndex({
      id: "BAND2KAP5-TEST",
      ts: "2026-11-11T16:00:00.000Z",
      endpoint: "chapter",
      anchor: "chapter:band2-kap5",
      nodeIds: [],
      status: "raw",
      prompt: "Was meint der Mut zur Imperfektion?",
      response: "Eine ausreichend lange Antwort, die der Leser schon gesehen hat.",
      contextMeta: {},
    });
    expect(getIndexUpdaterHealth().appendSuccessCount).toBe(before + 1);
    expect(getIndexUpdaterHealth().lastAppendError?.reason).not.toBe("current index corrupt");
    expect(puts[0].sha).toBe("blobsha");
    const written = JSON.parse(Buffer.from(puts[0].content, "base64").toString("utf-8"));
    expect(written.entries[0].id).toBe("BAND2KAP5-TEST");
    expect(written.entries[1].id).toBe("RAW-1");
  });

  it("die 503-Routen geben lastIndexLoadError weiter", () => {
    for (const rel of ["server/routes/admin/scoring.ts", "server/routes/admin/maintenance.ts"]) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      expect(src, rel).not.toContain("GITHUB_TOKEN fehlt?");
      expect(src, rel).toContain("lastIndexLoadError()");
    }
  });
});
