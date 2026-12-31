/**
 * Der Rebuild las den Korpus über eine Branch-Adresse, die GitHubs CDN bis zu
 * fünf Minuten zwischenspeichert. Zwei Läufe kurz nacheinander: der zweite
 * rechnete mit dem Stand des ersten (29.12.2026, 13 Einträge wieder `raw`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadRemoteCorpus, resolveCommit } from "../lib/corpus-remote.js";

const SHA = "b56528305670effc909c91f6cc797195dc0dd0db";
const src = { owner: "o", repo: "r", branch: "korpus-live" };
const entry = (status: string) => `---\nid: A-1\nstatus: ${status}\n---\n\n## Antwort\n\nText\n`;

/** GitHub-Attrappe. Die Branch-Adresse des CDN ist veraltet, die SHA-Adresse nie. */
function github(opts: { commit?: string; failing?: string } = {}) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/commits/")) return new Response(opts.commit ?? SHA);
    if (url.includes("/git/trees/")) {
      return Response.json({ tree: [
        { type: "blob", path: "content/resonanzen/raw/dialog/x/2026-12-29-A-1.md" },
        { type: "blob", path: "content/resonanzen/raw/dialog/x/2026-12-29-B-2.md" },
        { type: "blob", path: "content/resonanzen/README.md" },
        { type: "blob", path: "client/public/resonanzen-index.json" },
        { type: "tree", path: "content/resonanzen/raw" },
      ] });
    }
    if (opts.failing && url.endsWith(opts.failing)) return new Response("weg", { status: 404, statusText: "Not Found" });
    if (url.startsWith(`https://raw.githubusercontent.com/o/r/${SHA}/`)) return new Response(entry("approved"));
    if (url.startsWith("https://raw.githubusercontent.com/o/r/korpus-live/")) return new Response(entry("raw"));
    throw new Error(`unerwarteter Abruf: ${url}`);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

describe("loadRemoteCorpus", () => {
  it("liest Baum und Dateien am Commit, nie an der Branch-Adresse", async () => {
    const { calls, fetchImpl } = github();
    const corpus = await loadRemoteCorpus({ ...src, fetchImpl });
    expect(corpus.commit).toBe(SHA);
    expect(calls.filter(u => u.includes("/git/trees/"))).toEqual([`https://api.github.com/repos/o/r/git/trees/${SHA}?recursive=1`]);
    const raw = calls.filter(u => u.includes("raw.githubusercontent.com"));
    expect(raw).toHaveLength(2);
    for (const url of raw) expect(url).toContain(`/${SHA}/`);
    expect(calls.join("\n")).not.toContain("raw.githubusercontent.com/o/r/korpus-live");
  });

  it("bekommt den frischen Status, auch wenn das CDN die Branch-Adresse noch alt ausliefert", async () => {
    const corpus = await loadRemoteCorpus({ ...src, fetchImpl: github().fetchImpl });
    expect(corpus.files.map(f => f.md)).toEqual([entry("approved"), entry("approved")]);
  });

  it("nimmt nur Korpus-Markdown, ohne README", async () => {
    const corpus = await loadRemoteCorpus({ ...src, fetchImpl: github().fetchImpl });
    expect(corpus.files.map(f => f.path)).toEqual([
      "content/resonanzen/raw/dialog/x/2026-12-29-A-1.md",
      "content/resonanzen/raw/dialog/x/2026-12-29-B-2.md",
    ]);
    expect(corpus.treeSize).toBe(5);
  });

  it("überspringt eine fehlende Datei mit Warnung, statt abzubrechen", async () => {
    const warnings: string[] = [];
    const corpus = await loadRemoteCorpus({ ...src, fetchImpl: github({ failing: "B-2.md" }).fetchImpl, warn: m => warnings.push(m) });
    expect(corpus.files).toHaveLength(1);
    expect(warnings.join()).toContain("B-2.md");
  });

  it("bricht ab, wenn der Branch sich nicht auf einen Commit auflösen lässt", async () => {
    await expect(resolveCommit({ ...src, fetchImpl: github({ commit: "korpus-live" }).fetchImpl })).rejects.toThrow(/keinen SHA/);
  });
});

describe("Skripte, die Korpus-Markdown von GitHub lesen", () => {
  const read = (name: string) => readFileSync(resolve(__dirname, "..", name), "utf8");

  it("build-resonanzen-index baut keine Raw-Adresse mehr selbst", () => {
    const source = read("build-resonanzen-index.ts");
    expect(source).toContain("loadRemoteCorpus(");
    expect(source).not.toMatch(/raw\.githubusercontent\.com/);
  });

  it("validate-resonanzen liest seinen Ausweichpfad über denselben Lader", () => {
    const source = read("validate-resonanzen.ts");
    expect(source).toContain("loadRemoteCorpus(");
    expect(source).not.toMatch(/raw\.githubusercontent\.com/);
  });

  it("kein Skript hängt einen Dateipfad an eine Raw-Adresse mit Zweignamen", () => {
    // Erlaubt bleibt die Index-Adresse mit ?cb= (curation-worklist, dedup-corpus):
    // eine Datei, mit Cache-Bust. Verboten ist das Muster <branch>/${pfad}.
    const offenders = readdirSync(resolve(__dirname, ".."))
      .filter(f => /\.(ts|mjs)$/.test(f))
      .filter(f => /raw\.githubusercontent\.com[^`"']*\$\{REPO_BRANCH\}\/\$\{/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});
