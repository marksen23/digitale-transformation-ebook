/**
 * Wächter zu Issue #294: Komponenten, die einmal an `theme.ts` vorbei eigene
 * Schriften oder Paletten führten, tun es nicht wieder.
 *
 * `ThemenBalance` trug eine feste Dunkel-Palette und stand im hellen Theme
 * mit 1,77:1 auf der weißen Karte; `AnalyticsScreen` hatte eine eigene
 * C_DARK/C_LIGHT; `NewsletterSignup`, `DailyInsight` und `SpeakButton`
 * setzten Georgia und `ui-monospace` als Literale. Ein Satz darüber in
 * CLAUDE.md wäre nur ein Kommentar – dieser Test hält ihn.
 *
 * Georgia bleibt auf der dunklen Titelseite (Entscheidung Markus 28.12.2026),
 * aber als `COVER_SERIF` in theme.ts: DailyInsight nutzt ihn immer, der
 * Newsletter nur im Ton `cover`.
 *
 * `OfflineNotice` kam am 31.12.2026 dazu: fester Grund `#1c1917`, Text `#fafaf9`
 * und Georgia in beiden Themes; jetzt Palette des eigenen Themes wie InstallBanner.
 *
 * Die Status-Farben `SEMANTIC.wachstum` (#7ab898) und `SEMANTIC.warnung` (#c48282)
 * standen am 31.12.2026 an 207 Stellen in 23 Dateien als Hex, und nur
 * `SectionLabel` las das Token. Seitdem gilt im ganzen Client: das Token oder
 * nichts. Einzige Ausnahme `data/philosophyMap.ts`: dort ist #c48282 der Farbton
 * einer philosophischen Tradition, kein Status; gleicher Wert, andere Bedeutung.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const FONT_FILES = [
  "components/NewsletterSignup.tsx",
  "components/DailyInsight.tsx",
  "components/SpeakButton.tsx",
  "components/enkidu/ThemenBalance.tsx",
  "components/enkidu/AnalyticsScreen.tsx",
  "components/OfflineNotice.tsx",
];

const PALETTE_FILES = [
  "components/enkidu/ThemenBalance.tsx",
  "components/enkidu/AnalyticsScreen.tsx",
];

describe("theme.ts bleibt die einzige Quelle für Schrift und Palette (#294)", () => {
  it.each(FONT_FILES)("%s setzt keine Schrift-Literale", file => {
    const src = read(file);
    expect(src).not.toMatch(/["'`]Georgia,\s*serif["'`]/);
    expect(src).not.toMatch(/["'`]ui-monospace,\s*monospace["'`]/);
    expect(src).toMatch(/from "@\/lib\/theme"/);
  });

  it.each(PALETTE_FILES)("%s definiert keine eigene Palette", file => {
    const src = read(file);
    // Eine lokale Palette erkennt man an einem Objekt mit `surface:` und `border:`
    // als Hex-Literalen – genau die Form, die vorher dort stand.
    expect(src).not.toMatch(/surface:\s*["']#[0-9a-f]{3,6}["']/i);
    expect(src).not.toMatch(/border:\s*["']#[0-9a-f]{3,6}["']/i);
    expect(src).toMatch(/Palette/);
  });

  it("ThemenBalance nimmt die Palette als Prop, wie die übrigen Komponenten", () => {
    const src = read("components/enkidu/ThemenBalance.tsx");
    expect(src).toMatch(/c:\s*Palette/);
    expect(read("components/enkidu/AnalyticsScreen.tsx")).toMatch(/<ThemenBalance[^>]*c=\{C\}/);
  });

  it("Georgia lebt als COVER_SERIF in theme.ts und wird nur auf dem Cover benutzt", () => {
    expect(read("lib/theme.ts")).toMatch(/export const COVER_SERIF\s*=\s*"Georgia, serif"/);
    expect(read("components/DailyInsight.tsx")).toMatch(/COVER_SERIF/);
    const news = read("components/NewsletterSignup.tsx");
    expect(news).toMatch(/cover \? COVER_SERIF : SERIF_BODY/);
  });

  it("OfflineNotice trägt keine Hex-Farbe mehr und liest das Theme", () => {
    const src = read("components/OfflineNotice.tsx");
    const code = src.replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(code).toMatch(/useEbookTheme\(\)/);
    expect(code).toMatch(/isDark \? C_DARK : C_LIGHT/);
  });

  describe("Status-Farben kommen aus SEMANTIC", () => {
    const STATUS_HEX = /#(7ab898|c48282)\b/i;
    const ALLOWED = new Set(["lib/theme.ts", "data/philosophyMap.ts"]);
    const files = readdirSync(ROOT, { recursive: true })
      .map(String)
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__"));

    it("kein Client-File außer theme.ts und philosophyMap.ts schreibt den Hex-Wert", () => {
      const offenders = files.filter((f) => !ALLOWED.has(f) && STATUS_HEX.test(read(f)));
      expect(offenders).toEqual([]);
    });

    it("das Token steht nie als Text in einer Zeichenkette (`\"${SEMANTIC.x}\"`)", () => {
      // Die Ersetzung vom 31.12.2026 erzeugte genau das an 12 Stellen: in einer
      // Bedingung innerhalb eines Template-Literals interpoliert `"${…}"` nichts.
      const offenders = files.filter((f) => /["']\$\{SEMANTIC\.\w+\}["']/.test(read(f)));
      expect(offenders).toEqual([]);
    });
  });
});
