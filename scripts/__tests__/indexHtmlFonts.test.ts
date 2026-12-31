/**
 * Wächter: Jede Web-Schrift, die ein Stack in `client/src/lib/theme.ts` an
 * erster Stelle nennt, wird in `client/index.html` auch geladen.
 *
 * Anlass (31.12.2026): `MONO` hieß seit jeher `'Courier Prime', 'Courier New',
 * monospace`, 97 Dateien benutzen den Stack, und die Google-Fonts-Zeile kannte
 * Courier Prime nicht. Jedes Mono-Label der Seite stand in Courier New, und
 * nichts hat es gemessen. Ein Stack ist ein Versprechen; dieser Test hält es.
 *
 * Nicht geladen werden müssen Systemschriften (Georgia in `COVER_SERIF`) und
 * Schriften, die die App selbst ausliefert (OpenDyslexic über @fontsource).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const html = readFileSync(resolve(ROOT, "client/index.html"), "utf8");
const theme = readFileSync(resolve(ROOT, "client/src/lib/theme.ts"), "utf8");

/** Systemschriften und selbst ausgelieferte Schriften, die keine Google-Fonts-Zeile brauchen. */
const NOT_FROM_GOOGLE = new Set(["Georgia", "OpenDyslexic", "Inter-System"]);

/** Erste Familie jedes exportierten Font-Stacks in theme.ts (`export const NAME = "..."`). */
function firstFamilies(): Array<{ constant: string; family: string }> {
  const out: Array<{ constant: string; family: string }> = [];
  const re = /export const (\w+)\s*=\s*"([^"]+)";/g;
  for (const m of theme.matchAll(re)) {
    const [, constant, stack] = m;
    if (!/,\s*(serif|sans-serif|monospace)\s*$/.test(stack)) continue; // kein Font-Stack
    const first = stack.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
    out.push({ constant, family: first });
  }
  return out;
}

/** Familien samt Achsen aus der Google-Fonts-Zeile, z. B. { "Courier Prime": "ital,wght@0,400;0,700;1,400" }. */
function loadedFamilies(): Map<string, string> {
  const m = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?([^"]+)"/);
  expect(m, "Google-Fonts-Zeile in client/index.html").toBeTruthy();
  const map = new Map<string, string>();
  for (const part of m![1].split("&")) {
    if (!part.startsWith("family=")) continue;
    const [name, axes = ""] = part.slice("family=".length).split(":");
    map.set(name.replace(/\+/g, " "), axes);
  }
  return map;
}

describe("index.html lädt, was theme.ts verspricht", () => {
  const stacks = firstFamilies();
  const loaded = loadedFamilies();

  it("findet die Font-Stacks in theme.ts", () => {
    const names = stacks.map(s => s.constant);
    expect(names).toEqual(expect.arrayContaining(["SERIF", "MONO", "SERIF_BODY", "DISPLAY", "COVER_SERIF"]));
  });

  it.each(stacks)("$constant: erste Familie „$family“ wird geladen oder ist System/App-Schrift", ({ family }) => {
    if (NOT_FROM_GOOGLE.has(family)) return;
    expect([...loaded.keys()], `„${family}“ fehlt in der Google-Fonts-Zeile`).toContain(family);
  });

  it("Courier Prime kommt mit den Schnitten, die die Mono-Labels brauchen (400, 700, kursiv 400)", () => {
    const axes = loaded.get("Courier Prime") ?? "";
    // Gemessen: fontWeight 400/500/600 und zweimal kursiv an MONO. Courier Prime hat nur 400 und 700;
    // 500 fällt auf 400, 600 auf 700 – beide müssen da sein.
    expect(axes).toMatch(/0,400/);
    expect(axes).toMatch(/0,700/);
    expect(axes).toMatch(/1,400/);
  });

  it("der Kopf-Kommentar nennt Courier Prime (sonst altert er wie bisher)", () => {
    expect(html).toMatch(/<!--[^>]*Courier Prime[^>]*-->/s);
  });
});
