/**
 * Live-Auslieferung der öffentlichen JSONs: zwei Ursprünge, ein Mechanismus.
 *
 * Der Korpus wächst auf `korpus-live`, das Metawerk auf `main` (Fallstrick #21).
 * `rawAssets` kannte bis zum 26.12.2026 nur einen Branch — deshalb blieb
 * `metawerk-apparat.json` aus der Live-Liste heraus und war nur so frisch wie
 * der letzte Render-Deploy. Gemessen an dem Tag: auf main 15 Einträge, auf
 * korpus-live null. Die Datei einfach einzutragen hätte die Seite GELEERT.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MODUL = "../lib/rawAssets.js";

async function frisch(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return await import(MODUL);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("Live-Assets: welche Dateien, welcher Branch", () => {
  it("das Apparat-Artefakt wird live geliefert", async () => {
    const m = await frisch({});
    expect(m.isLiveAsset("metawerk-apparat.json")).toBe(true);
    expect(m.isLiveAsset("resonanzen-index.json")).toBe(true);
    expect(m.isLiveAsset("concept-nodes.json")).toBe(true);
  });

  it("Reifegrade und Kandidatenliste kommen aus demselben Stand", async () => {
    // Beide stehen in derselben Zeile des Admin-Panels.
    const m = await frisch({ GITHUB_REPO_BRANCH: "korpus-live" });
    expect(m.isLiveAsset("concept-ripeness.json")).toBe(m.isLiveAsset("resonanzen-link-predictions.json"));
    expect(m.rawBasisFuer("concept-ripeness.json")).toBe(m.rawBasisFuer("resonanzen-link-predictions.json"));
  });

  it("baked bleibt baked, und Embedding-Blobs gehen nie an den Browser", async () => {
    const m = await frisch({});
    expect(m.isLiveAsset("ebook_structured.json")).toBe(false);
    expect(m.isLiveAsset("resonanzen-embeddings.json"), "Embeddings liest der Server selbst").toBe(false);
    expect(m.isLiveAsset("irgendwas.json")).toBe(false);
  });

  it("der Apparat kommt von main, der Korpus vom Daten-Branch — und das ist nicht dasselbe", async () => {
    const m = await frisch({ GITHUB_REPO_BRANCH: "korpus-live" });
    const apparat = m.rawBasisFuer("metawerk-apparat.json");
    const korpus = m.rawBasisFuer("resonanzen-index.json");
    expect(apparat).toContain("/main/client/public");
    expect(korpus).toContain("/korpus-live/client/public");
    // Der eigentliche Punkt: genau diese Trennung fehlte und hätte, ohne sie,
    // den Begründungsgang live auf null Einträge gesetzt.
    expect(apparat).not.toBe(korpus);
  });

  it("der Metawerk-Branch ist umschaltbar, ohne den Daten-Branch zu berühren", async () => {
    const m = await frisch({ GITHUB_REPO_BRANCH: "korpus-live", METAWERK_REPO_BRANCH: "probe" });
    expect(m.rawBasisFuer("metawerk-apparat.json")).toContain("/probe/client/public");
    expect(m.rawBasisFuer("resonanzen-index.json")).toContain("/korpus-live/client/public");
  });

  it("die Middleware holt das Apparat-Artefakt wirklich von main", async () => {
    const m = await frisch({ GITHUB_REPO_BRANCH: "korpus-live" });
    const geholt: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      geholt.push(String(url));
      return { ok: true, text: async () => '{"anzahl":15}' } as Response;
    });

    const kopf = new Map<string, string>();
    let gesendet: string | null = null;
    const req = { method: "GET", path: "/metawerk-apparat.json", get: () => undefined } as never;
    const res = {
      setHeader: (k: string, v: string) => kopf.set(k, v),
      send: (t: string) => { gesendet = t; },
      status: () => ({ end: () => {} }),
    } as never;
    let weiter = false;
    await m.rawAssetMiddleware(req, res, () => { weiter = true; });

    expect(weiter, "die Middleware darf nicht durchreichen").toBe(false);
    expect(gesendet).toBe('{"anzahl":15}');
    expect(geholt).toHaveLength(1);
    expect(geholt[0]).toBe(
      "https://raw.githubusercontent.com/marksen23/digitale-transformation-ebook/main/client/public/metawerk-apparat.json"
    );
    expect(kopf.get("X-Asset-Source")).toBe("github-raw");
  });
});
