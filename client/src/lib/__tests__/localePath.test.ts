import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localizeHref, stripLocale } from "@/lib/localePath";
import { SITE_NAV_CLUSTERS } from "@/lib/siteNav";

const app = readFileSync(path.resolve(__dirname, "../../App.tsx"), "utf8");
const routes = [...app.matchAll(/<Route path=\{"([^"]+)"\}/g)].map(m => m[1]);
const resolves = (p: string) => routes.includes(stripLocale(p));

describe("localePath", () => {
  it("strips only the language prefix, not words that start with en", () => {
    expect(stripLocale("/en")).toBe("/");
    expect(stripLocale("/en/werk/vorwort")).toBe("/werk/vorwort");
    expect(stripLocale("/enkidu")).toBe("/enkidu");
    expect(stripLocale("/fragen")).toBe("/fragen");
  });

  it("round-trips", () => {
    for (const href of ["/", "/erkunden", "/enkidu"]) {
      expect(stripLocale(localizeHref(href, "en"))).toBe(href);
      expect(localizeHref(href, "de")).toBe(href);
    }
  });

  it("uses the locale-free location in the router", () => {
    expect(app).toContain("<Switch location={stripLocale(location)}>");
  });

  it("resolves every area in both languages (404 guard)", () => {
    const dead = SITE_NAV_CLUSTERS.flatMap(c => c.items).flatMap(i =>
      (["de", "en"] as const).map(l => localizeHref(i.href, l)).filter(p => !resolves(p)));
    expect(dead).toEqual([]);
  });
});
