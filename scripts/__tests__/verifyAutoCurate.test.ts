/**
 * Die Kalibrierung der Auto-Kuratierung misst den **echten** Mechanismus.
 *
 * Der eine Fehler, den dieses Skript nicht machen darf, ist der aus
 * Fallstrick #19: den Klassifizierer oder die Schwellen nachzubauen. Eine
 * Messung, die den Mechanismus nachbaut, misst irgendwann etwas anderes als
 * das, was läuft. Die Tests halten deshalb die Herkunft fest, nicht die
 * Zahlen.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CONFIG_FIELDS } from "../../server/lib/adminConfig.js";
import { AI_MIN_KANDIDATEN, geltendeSchwellen } from "../verify-auto-curate.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUELLE = fs.readFileSync(path.join(ROOT, "scripts/verify-auto-curate.ts"), "utf8");

describe("verify-auto-curate misst den echten Mechanismus", () => {
  it("ruft den Klassifizierer der Admin-Route auf, statt ihn nachzubauen", () => {
    expect(QUELLE).toMatch(
      /import \{[^}]*classifyForAutoCurate[^}]*\} from "\.\.\/server\/routes\/admin\/helpers\.js"/s,
    );
    // Keine zweite Entscheidungslogik im Skript: die Schwellen-Vergleiche
    // gehören in den Klassifizierer, nicht hierher.
    expect(QUELLE).not.toMatch(/decision\s*=\s*["']approve["']/);
  });

  it("nimmt die Schwellen aus CONFIG_FIELDS, nicht aus eigenen Zahlen", () => {
    const s = geltendeSchwellen();
    const feld = (key: string) => CONFIG_FIELDS.find((f) => f.key === key)?.default;
    expect(s.aiMin).toBe(feld("AUTO_CURATE_AI_MIN"));
    expect(s.corpusMin).toBe(feld("AUTO_CURATE_CORPUS_MIN"));
    expect(s.aiReject).toBe(feld("AUTO_CURATE_AI_REJECT"));
    expect(s.conceptMin).toBe(feld("AUTO_CURATE_CONCEPT_MIN"));
    expect(s.werkMin).toBe(feld("AUTO_CURATE_WERK_MIN"));
  });

  it("liest eine Env-Überschreibung wie der Server", () => {
    const vorher = process.env.AUTO_CURATE_AI_MIN;
    try {
      process.env.AUTO_CURATE_AI_MIN = "3";
      expect(geltendeSchwellen().aiMin).toBe(3);
    } finally {
      if (vorher === undefined) delete process.env.AUTO_CURATE_AI_MIN;
      else process.env.AUTO_CURATE_AI_MIN = vorher;
    }
  });

  it("zeigt die geltende Schwelle in der Tabelle, sonst fehlt der Ist-Zustand", () => {
    const geltend = CONFIG_FIELDS.find((f) => f.key === "AUTO_CURATE_AI_MIN")?.default;
    expect(AI_MIN_KANDIDATEN).toContain(geltend);
  });

  it("sagt, was es nicht sehen kann", () => {
    // Gespeicherte Overrides und die Render-Env sind von einem lokalen Lauf
    // aus unsichtbar. Eine Messung, die das verschweigt, liest sich wie eine
    // Auskunft über die Produktion.
    expect(QUELLE).toMatch(/nicht sichtbar:.*Overrides.*Render-Env/s);
    // Und: ein Checkout ist keine Auskunft über den Korpus (Fallstrick #21).
    expect(QUELLE).toMatch(/generatedAt/);
  });
});
