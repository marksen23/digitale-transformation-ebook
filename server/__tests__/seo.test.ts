import { afterEach, describe, expect, it } from "vitest";
import { buildLlmsFullText, buildSitemap, hreflangLinks, renderSeoHtml, SITE_URL } from "../lib/seo.js";

const TEMPLATE =
  '<!doctype html><html><head><title>raw</title><meta name="description" content="raw" /><!--SEO-HEAD--></head><body><div id="root"><!--SEO-BODY--></div></body></html>';

const HOME_TITLE = "Resonanzvernunft – Digitale Transformation — Markus Oehring";

function titleOf(html: string): string {
  return html.match(/<title>(.*?)<\/title>/)?.[1] ?? "";
}
function descriptionOf(html: string): string {
  return html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
}
function canonicalOf(html: string): string {
  return html.match(/rel="canonical" href="([^"]+)"/)?.[1] ?? "";
}

describe("SEO-Route-Meta", () => {
  it("setzt hreflang auf dieselbe Adresse in de und en", async () => {
    expect(hreflangLinks("/erkenntnisse")).toEqual({
      de: `${SITE_URL}/erkenntnisse`,
      en: `${SITE_URL}/en/erkenntnisse`,
    });
    expect(hreflangLinks("/en")).toEqual({ de: `${SITE_URL}/`, en: `${SITE_URL}/en` });
    const html = await renderSeoHtml(TEMPLATE, "/erkenntnisse");
    expect(html).toContain(`hreflang="en" href="${SITE_URL}/en/erkenntnisse"`);
    expect(html).toContain(`hreflang="de" href="${SITE_URL}/erkenntnisse"`);
    const home = await renderSeoHtml(TEMPLATE, "/en");
    expect(home).toContain("Resonance Reason");
  });

  it("gibt /datenschutz einen eigenen deutschen Titel, Beschreibung und Canonical", async () => {
    const html = await renderSeoHtml(TEMPLATE, "/datenschutz");
    expect(titleOf(html)).toBe(`Datenschutz — ${HOME_TITLE.split(" — ")[0]}`);
    expect(titleOf(html)).not.toBe(HOME_TITLE);
    expect(descriptionOf(html)).toContain("Datenschutzerklärung");
    expect(descriptionOf(html)).not.toContain("poetisch-philosophische Trilogie");
    expect(canonicalOf(html)).toBe(`${SITE_URL}/datenschutz`);
    expect(html).toContain("<h1>Datenschutz</h1>");
  });

  it("füllt die öffentlichen Routen, die vorher auf die Startseite zurückfielen", async () => {
    const cases: { path: string; title: string; canonical?: string }[] = [
      { path: "/erkunden", title: "Erkunden — Ein Begriffsraum, drei Linsen · Resonanzvernunft – Digitale Transformation" },
      { path: "/en/erkunden", title: "Erkunden — Ein Begriffsraum, drei Linsen · Resonanzvernunft – Digitale Transformation", canonical: `${SITE_URL}/en/erkunden` },
      { path: "/mein-werk", title: "Mein Werk — Resonanzvernunft – Digitale Transformation" },
      { path: "/werk/band1-prolog", title: "Prolog: Die Überführung beginnt — Resonanzvernunft – Digitale Transformation", canonical: `${SITE_URL}/werk/band1-prolog` },
      { path: "/werk/band3-reflexion", title: "Reflexion zu Band III — Resonanzvernunft – Digitale Transformation", canonical: `${SITE_URL}/werk/band3-reflexion` },
      { path: "/404", title: "Seite nicht gefunden — Resonanzvernunft – Digitale Transformation" },
      { path: "/status", title: "Status — Resonanzvernunft – Digitale Transformation" },
    ];
    for (const c of cases) {
      const html = await renderSeoHtml(TEMPLATE, c.path);
      expect(titleOf(html), c.path).toBe(c.title);
      expect(titleOf(html), c.path).not.toBe(HOME_TITLE);
      expect(canonicalOf(html), c.path).toBe(c.canonical ?? `${SITE_URL}${c.path}`);
    }
  });

  it("lässt unbekannte Adressen bei der Startseiten-Meta und nimmt Query-Strings aus dem Canonical", async () => {
    const unknown = await renderSeoHtml(TEMPLATE, "/gibt-es-nicht");
    expect(titleOf(unknown)).toBe(HOME_TITLE);
    const queried = await renderSeoHtml(TEMPLATE, "/datenschutz?x=1");
    expect(canonicalOf(queried)).toBe(`${SITE_URL}/datenschutz`);
    expect(titleOf(queried)).toContain("Datenschutz");
  });

  it("indexiert /admin und /dev nicht mit der Startseiten-Beschreibung", async () => {
    for (const path of ["/admin", "/admin/health", "/dev/search"]) {
      const html = await renderSeoHtml(TEMPLATE, path);
      expect(titleOf(html), path).toBe("Intern — Resonanzvernunft – Digitale Transformation");
      expect(html, path).toContain('name="robots" content="noindex, nofollow"');
      expect(descriptionOf(html), path).not.toContain("poetisch-philosophische Trilogie");
      expect(canonicalOf(html), path).toBe(`${SITE_URL}${path}`);
    }
  });

  it("nimmt die neuen öffentlichen Routen in die Sitemap auf, die Fehlerseite nicht", async () => {
    const xml = await buildSitemap();
    for (const route of ["/datenschutz", "/erkunden", "/mein-werk", "/status", "/impressum"]) {
      expect(xml).toContain(`${SITE_URL}${route}`);
    }
    expect(xml).toContain(`${SITE_URL}/werk/vorwort`);
    expect(xml).toContain(`${SITE_URL}/begriff/resonanz`);
    expect(xml).not.toContain(`${SITE_URL}/werk/gibt-es-nicht`);
    expect(xml).not.toContain(`${SITE_URL}/404`);
    const chapter = await renderSeoHtml(TEMPLATE, "/werk/vorwort");
    expect(titleOf(chapter)).toContain("Vorwort —");
    expect(chapter).toContain('href="/werk/');
    expect(chapter).toContain('href="/begriffe"');
    const concept = await renderSeoHtml(TEMPLATE, "/begriff/resonanz");
    expect(titleOf(concept)).toContain("Resonanz — Begriff");
    expect(concept).toContain('href="/begriff/');
    expect(concept).toContain('href="/landkarte?begriff=resonanz"');
    const missing = await renderSeoHtml(TEMPLATE, "/begriff/gibt-es-nicht");
    expect(missing).toContain("noindex");
    expect(xml).not.toContain(`${SITE_URL}/admin`);
  });

  it("lässt Buch, Begriff und Resonanz hier kanonisch, auch wenn die Brücke an ist", async () => {
    process.env.VITE_RESONANZVERNUNFT_LIVE = "1";
    process.env.VITE_RESONANZVERNUNFT_URL = "https://resonanzvernunft.com";
    try {
      for (const path of ["/", "/werk", "/begriff/resonanzvernunft", "/begriffsnetz", "/resonanzen"]) {
        const html = await renderSeoHtml(TEMPLATE, path);
        expect(canonicalOf(html), path).toBe(`${SITE_URL}${path === "/" ? "/" : path}`);
        expect(canonicalOf(html), path).not.toContain("resonanzvernunft.com");
      }
      const llms = await buildLlmsFullText();
      expect(llms).toContain("https://resonanzvernunft.com/");
      expect(llms).toContain("https://resonanzvernunft.com/bestimmungen/");
    } finally {
      delete process.env.VITE_RESONANZVERNUNFT_LIVE;
      delete process.env.VITE_RESONANZVERNUNFT_URL;
    }
  });
});

afterEach(() => {
  delete process.env.VITE_RESONANZVERNUNFT_LIVE;
  delete process.env.VITE_RESONANZVERNUNFT_URL;
});
