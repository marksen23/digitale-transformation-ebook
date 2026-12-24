import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NODES, PRINZIP_GROUPS } from "../../client/src/data/conceptGraph";
import {
  BESTIMMUNGEN_PATH,
  DEFAULT_ORIGIN,
  DIRECTION_PATH,
  RESONANZVERNUNFT_CONCEPT_ID,
  TENSIONS,
  bestimmungCanonical,
  bestimmungPath,
  bridgeConfig,
  bridgeHref,
  begriffPath,
  pageForSurface,
  pageForTension,
  parseBridgeFlag,
  normalizeOrigin,
} from "../../shared/resonanzvernunftBridge";

const spannungen = JSON.parse(
  readFileSync(new URL("../../prompts/metawerk/spannungen.json", import.meta.url), "utf8"),
) as { spannungen: { id: string }[] };

const workflow = readFileSync(
  new URL("../../.github/workflows/resonanzvernunft-deploy.yml", import.meta.url),
  "utf8",
);

describe("Brücken-Flag", () => {
  it("bleibt aus, solange der Wert fehlt, leer oder ausdrücklich falsch ist", () => {
    for (const value of [undefined, null, "", "0", "false", "no", "off", "nein", "  "]) {
      expect(parseBridgeFlag(value)).toBe(false);
    }
    expect(bridgeConfig({}).live).toBe(false);
    expect(bridgeConfig({}).origin).toBe(DEFAULT_ORIGIN);
  });

  it("geht nur bei 1, true, yes oder on an, groß oder klein", () => {
    for (const value of ["1", "true", "TRUE", " yes ", "on", "On"]) {
      expect(parseBridgeFlag(value)).toBe(true);
    }
  });

  it("nimmt eine https-Adresse und verwirft alles andere", () => {
    expect(normalizeOrigin("https://resonanzvernunft.com/")).toBe("https://resonanzvernunft.com");
    expect(normalizeOrigin("https://staging.example/vorschau/")).toBe("https://staging.example/vorschau");
    expect(normalizeOrigin("javascript:alert(1)")).toBe(DEFAULT_ORIGIN);
    expect(normalizeOrigin("not a url")).toBe(DEFAULT_ORIGIN);
    expect(normalizeOrigin("")).toBe(DEFAULT_ORIGIN);
  });

  it("hängt Pfade an die Origin, die Startseite mit Slash", () => {
    const origin = "https://resonanzvernunft.com";
    expect(bridgeHref(origin, DIRECTION_PATH)).toBe("https://resonanzvernunft.com/");
    expect(bridgeHref(`${origin}/`, "/spannungen/x/")).toBe("https://resonanzvernunft.com/spannungen/x/");
    expect(bridgeHref("https://staging.example/vorschau", "/")).toBe("https://staging.example/vorschau/");
  });
});

describe("Slug-Zuordnung (Resonanzvernunft PR #1)", () => {
  it("führt jede Spannung aus spannungen.json auf /spannungen/<id>/", () => {
    const ids = spannungen.spannungen.map(item => item.id);
    expect(TENSIONS.map(item => item.id)).toEqual(ids);
    for (const tension of TENSIONS) {
      expect(tension.path).toBe(`/spannungen/${tension.id}/`);
      expect(pageForTension(tension.id)).toBe(tension.path);
    }
    expect(pageForTension("gibt-es-nicht")).toBeNull();
  });

  it("legt Resonanzvernunft auf den Begriffsanker und die Spannungsflächen auf ihre Seite", () => {
    expect(pageForSurface(RESONANZVERNUNFT_CONCEPT_ID)).toBe(begriffPath("resonanzvernunft"));
    expect(pageForSurface("resonanzvernunft")).toBe("/begriffsnetz/#begriff-resonanzvernunft");
    expect(pageForSurface("resonanzimperativ")).toBe("/spannungen/resonanzimperativ-kritik/");
    expect(pageForSurface("weltfaltung")).toBe("/spannungen/schattenlicht-weltfaltung/");
    expect(pageForSurface("schattenlicht")).toBe("/spannungen/schattenlicht-weltfaltung/");
  });

  it("verlinkt Nachbarbegriffe nicht, die den Namen der Spannung nicht tragen", () => {
    for (const id of ["antwort", "resonanz", "schatten", "licht", "raumfaltung", "zwischen", "sein"]) {
      expect(pageForSurface(id)).toBeNull();
    }
  });

  it("zeigt nur Flächen, die im Begriffsnetz wirklich existieren", () => {
    const known = new Set([
      ...NODES.map(node => node.id),
      ...PRINZIP_GROUPS.map(group => group.id),
    ]);
    expect(known.has(RESONANZVERNUNFT_CONCEPT_ID)).toBe(true);
    for (const tension of TENSIONS) {
      for (const surface of tension.surfaces) {
        expect(known.has(surface), surface).toBe(true);
      }
    }
  });

  it("kanonisiert Bestimmungen nur bei angeschalteter Brücke und gültigem Slug", () => {
    const off = bridgeConfig({ live: "0", url: "https://resonanzvernunft.com" });
    const on = bridgeConfig({ live: "1", url: "https://resonanzvernunft.com" });
    expect(bestimmungCanonical("schattenlicht-prinzip-und-weltfaltung", off)).toBeNull();
    expect(bestimmungCanonical("schattenlicht-prinzip-und-weltfaltung", on)).toBe(
      "https://resonanzvernunft.com/bestimmungen/schattenlicht-prinzip-und-weltfaltung/",
    );
    expect(bestimmungPath("../etc")).toBeNull();
    expect(bestimmungCanonical("Vierfache Abgrenzung", on)).toBeNull();
    expect(BESTIMMUNGEN_PATH).toBe("/bestimmungen/");
  });
});

describe("Deploy-Workflow", () => {
  it("postet den Hook nur auf main und hält die Secret-URL aus dem Log", () => {
    expect(workflow).toContain("branches: [main]");
    expect(workflow).not.toContain("pull_request");
    expect(workflow).toContain("content/metawerk/**");
    expect(workflow).toContain("prompts/metawerk/spannungen.json");
    expect(workflow).toContain("client/src/data/conceptGraph.ts");
    const paths = workflow.slice(workflow.indexOf("paths:"), workflow.indexOf("workflow_dispatch:"));
    expect(paths).not.toContain("werk-chunks");
    expect(workflow).toContain("secrets.RENDER_DEPLOY_HOOK_RESONANZVERNUNFT");
    expect(workflow).toContain('if [ -z "${RENDER_DEPLOY_HOOK_RESONANZVERNUNFT}" ]; then');
    expect(workflow).toContain("exit 0");
    expect(workflow).toContain("curl --silent --show-error --max-time 30 --retry 2 --retry-delay 3 -X POST");
    expect(workflow).toContain('-o /dev/null -w "%{http_code}"');
    expect(workflow).not.toMatch(/echo\s+.*\$\{?RENDER_DEPLOY_HOOK_RESONANZVERNUNFT/);
    expect(workflow).not.toMatch(/set\s+-x/);
  });
});
