/**
 * Der Datenschutztext sagte bis 28.12.2026, Eingaben kämen erst „nach
 * Kuratierung" in den öffentlichen Korpus. Tatsächlich schreibt `logResonanz`
 * sie sofort in ein öffentliches Repository. Dieser Test hält beides zusammen:
 * wer eine Route anlegt, die veröffentlicht, muss sie auch im Text nennen.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const page = readFileSync(resolve(root, "client/src/pages/InfoPage.tsx"), "utf8").replace(/\s+/g, " ");
const section = page.slice(page.indexOf("Was sofort öffentlich wird"), page.indexOf("Werkstatt und Vorschläge"));

/** Route, die veröffentlicht → Wort, unter dem der Datenschutztext sie nennt. */
const NAMED: Record<string, string> = {
  "analyse.ts": "Analyse von Begriffen und Wegen",
  "ask.ts": "Kapitel-Frage",
  "dialog.ts": "Weiterdenken und gespeicherte Dialoge",
  "duell.ts": "Duelle",
  "enkidu.ts": "Enkidu",
  "passage.ts": "Resonanz zu einer Passage",
  "translate.ts": "Übersetzung",
};

describe("Datenschutztext und Speicherung", () => {
  it("nennt jede Route, die Eingaben veröffentlicht", () => {
    const dir = resolve(root, "server/routes");
    const publishing = readdirSync(dir)
      .filter(f => f.endsWith(".ts") && /import[^;]*\blogResonanz\b/.test(readFileSync(resolve(dir, f), "utf8")));
    expect(publishing.sort()).toEqual(Object.keys(NAMED).sort());
    for (const file of publishing) expect(section, file).toContain(NAMED[file]);
  });

  it("steht als Hinweis an jedem Feld, dessen Text veröffentlicht wird", () => {
    const fields: Record<string, number> = {
      "pages/EnkiduPage.tsx": 1,
      "pages/ConceptGraphPage.tsx": 1,
      "pages/DuellPage.tsx": 1,
      "pages/WerkPage.tsx": 2, // Kapitelfrage und Passagen-Resonanz
      "components/WeiterdenkenThread.tsx": 1,
    };
    for (const [file, count] of Object.entries(fields)) {
      const source = readFileSync(resolve(root, "client/src", file), "utf8");
      expect(source.match(/<PublicNotice /g)?.length ?? 0, file).toBe(count);
    }
  });

  it("verspricht keine Prüfung vor der Veröffentlichung", () => {
    expect(section).toContain("sofort veröffentlicht, nicht erst nach einer Prüfung");
    expect(page).not.toMatch(/nach Kuratierung|gegebenenfalls anonymisiert|ggf\. anonymisiert/);
  });
});
