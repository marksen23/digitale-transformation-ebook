import { describe, expect, it } from "vitest";
import {
  MAX_CLUSTER_ITEMS,
  SITE_NAV_CLUSTERS,
  isNavItemActive,
  navClustersFor,
  navItemsFor,
  navItemsUnder,
} from "@/lib/siteNav";

describe("siteNav", () => {
  it("lists Enkidu on both AppFrame and the mobile index", () => {
    const hrefs = (surface: "appFrame" | "mobileIndex") =>
      navItemsFor(surface).map(i => i.href);

    expect(hrefs("appFrame")).toContain("/enkidu");
    expect(hrefs("mobileIndex")).toContain("/enkidu");

    const enkidu = navItemsFor("mobileIndex").find(i => i.href === "/enkidu");
    expect(enkidu?.label).toBe("Enkidu");
    expect(enkidu?.mobileSub).toBe("BEGEGNUNG");
    expect(enkidu?.match.test("/enkidu")).toBe(true);
  });

  it("lists Hörfassung on both AppFrame and the mobile index", () => {
    const hrefs = (surface: "appFrame" | "mobileIndex") =>
      navItemsFor(surface).map(i => i.href);

    expect(hrefs("appFrame")).toContain("/hoeren");
    expect(hrefs("mobileIndex")).toContain("/hoeren");

    const hoeren = navItemsFor("mobileIndex").find(i => i.href === "/hoeren");
    expect(hoeren?.label).toBe("Hörfassung");
    expect(hoeren?.mobileSub).toBe("STIMME");
    expect(hoeren?.match.test("/hoeren")).toBe(true);
  });

  it("keeps Status on the mobile index only, not in the AppFrame clusters", () => {
    expect(navItemsFor("mobileIndex").map(i => i.href)).toContain("/status");
    expect(navItemsFor("appFrame").map(i => i.href)).not.toContain("/status");
  });

  it("does not drop AppFrame entries from the mobile index (drift guard)", () => {
    const appFrame = navItemsFor("appFrame").map(i => i.href);
    const mobile = new Set(navItemsFor("mobileIndex").map(i => i.href));
    expect(appFrame.filter(href => !mobile.has(href))).toEqual([]);
  });

  it("keeps every menu cluster short enough to read", () => {
    const tooLong = navClustersFor("appFrame")
      .filter(c => c.items.length > MAX_CLUSTER_ITEMS).map(c => c.key);
    expect(tooLong).toEqual([]);
  });

  it("puts bundled areas on a hub that is itself in both menus", () => {
    const bundled = SITE_NAV_CLUSTERS.flatMap(c => c.items).filter(i => i.under);
    expect(navItemsUnder("/wachstum").map(i => i.href).sort())
      .toEqual(["/begruendungsgang", "/herkunft", "/live", "/statistik"]);
    for (const item of bundled) {
      expect(item.hint, item.href).toBeTruthy();
      for (const surface of ["appFrame", "mobileIndex"] as const) {
        const hrefs = navItemsFor(surface).map(i => i.href);
        expect(hrefs, item.href).toContain(item.under);
        expect(hrefs).not.toContain(item.href);
      }
    }
  });

  it("marks the hub as active on its bundled pages", () => {
    const hub = navItemsFor("appFrame").find(i => i.href === "/wachstum")!;
    expect(isNavItemActive(hub, "/statistik")).toBe(true);
    expect(isNavItemActive(hub, "/fragen")).toBe(false);
  });

  it("marks exactly one menu entry per page", () => {
    const paths = [...SITE_NAV_CLUSTERS.flatMap(c => c.items.map(i => i.href)), "/begriff/echo"]
      .filter(p => p !== "/status");
    for (const path of paths) {
      const active = navItemsFor("appFrame").filter(i => isNavItemActive(i, path)).map(i => i.href);
      expect(active, path).toHaveLength(1);
    }
  });

  it("places Enkidu first in the Mitdenken cluster", () => {
    const mitdenken = SITE_NAV_CLUSTERS.find(c => c.key === "mitdenken");
    expect(mitdenken?.items[0]?.href).toBe("/enkidu");
  });

  it("has unique hrefs in the full catalog", () => {
    const hrefs = SITE_NAV_CLUSTERS.flatMap(c => c.items.map(i => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
