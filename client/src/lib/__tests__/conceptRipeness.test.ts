/**
 * Die Reifegrade müssen die Stelle erreichen, an der entschieden wird.
 *
 * Bis zum 26.12.2026 kam `concept-ripeness.json` im Frontend nirgends vor: die
 * sechs Maße liefen im Rebuild, und der Mensch am Erheben-Knopf sah nur die rohe
 * Kookkurrenz. Der letzte Test hier ist deshalb kein Formtest, sondern der
 * Wächter gegen genau diesen Rückfall (CLAUDE.md #14/#16/#18/#20).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CONDITION_LABEL,
  belegText,
  compareByRipeness,
  loadConceptRipeness,
  missingLabel,
  ripenessIndex,
  ripenessPairKey,
  type ConceptRipenessFile,
  type EdgeRipeness,
} from "@/lib/conceptRipeness";

const ROOT = path.resolve(__dirname, "../../../..");

function kante(over: Partial<EdgeRipeness> = {}): EdgeRipeness {
  return {
    a: "denken", b: "echo",
    evidence: 4, degree: 6, spread: 0.97, endpointSpread: 0.95,
    persistence: 13, runs: 13, firstSeen: "2026-12-12", lastSeen: "2026-12-25",
    lift: 11.1, topNeighbours: [], ripe: true, missing: [],
    ...over,
  };
}

describe("conceptRipeness", () => {
  it("schlägt ein Paar in beiden Richtungen nach", () => {
    const map = ripenessIndex({ edges: [kante()] } as ConceptRipenessFile);
    expect(map.get(ripenessPairKey("denken", "echo"))?.evidence).toBe(4);
    // Die Kandidatenliste führt source/target in eigener Reihenfolge — ein
    // richtungsabhängiger Schlüssel verlöre die Hälfte der Treffer.
    expect(map.get(ripenessPairKey("echo", "denken"))?.evidence).toBe(4);
  });

  it("sortiert reife zuerst, dann nach dem, was am wenigsten fehlt", () => {
    const reif = kante({ a: "x", b: "y" });
    const fastReif = kante({ a: "p", b: "q", ripe: false, missing: ["lift 1.20 < 1.5"] });
    const fern = kante({ a: "m", b: "n", ripe: false, missing: ["lift 1.20 < 1.5", "degree 1 < 3", "evidence 2 < 3"] });
    const ungemessen = undefined;
    const sortiert = [fern, ungemessen, reif, fastReif].sort(compareByRipeness);
    expect(sortiert.map(e => e?.a ?? "—")).toEqual(["x", "p", "m", "—"]);
  });

  it("ist neutral, wenn es keine Reifegrade gibt", () => {
    // Ohne Datei darf die bestehende Reihenfolge nicht umgeworfen werden.
    expect([undefined, undefined, undefined].sort(compareByRipeness)).toHaveLength(3);
    expect(compareByRipeness(undefined, undefined)).toBe(0);
  });

  it("gibt null zurück, wenn die Datei fehlt oder unbrauchbar ist", async () => {
    expect(await loadConceptRipeness(async () => null)).toBeNull();
    expect(await loadConceptRipeness(async () => ({}) as never)).toBeNull();
    expect(await loadConceptRipeness(async () => ({ edges: [] }) as never)).toBeNull();
  });

  it("benennt jede der sechs Bedingungen auf Deutsch", () => {
    const file = JSON.parse(
      fs.readFileSync(path.join(ROOT, "client/public/concept-ripeness.json"), "utf8"),
    ) as ConceptRipenessFile;
    // Die Schwellen-Schlüssel heißen `<bedingung>Min` — daraus lässt sich die
    // Vollständigkeit prüfen, ohne die sechs Namen hier zweitzuschreiben.
    const bedingungen = Object.keys(file.thresholds).map(k => k.replace(/Min$/, ""));
    expect(bedingungen.length).toBeGreaterThan(0);
    for (const b of bedingungen) {
      expect(CONDITION_LABEL[b as keyof typeof CONDITION_LABEL], b).toBeTruthy();
    }
  });

  it("benennt jede fehlende Bedingung des echten Artefakts", () => {
    // Bis #250 schlug die Seite `CONDITION_LABEL["evidence 2 < 3"]` nach und
    // zeigte „es fehlt: " mit nichts dahinter. Die Fixtures hier trugen erfundene
    // nackte Schlüssel, deshalb blieb das grün — darum die echte Datei.
    const file = JSON.parse(
      fs.readFileSync(path.join(ROOT, "client/public/concept-ripeness.json"), "utf8"),
    ) as ConceptRipenessFile;
    const aussagen = file.edges.flatMap(e => e.missing);
    expect(aussagen.length).toBeGreaterThan(0);
    const namen = Object.values(CONDITION_LABEL);
    for (const a of aussagen) {
      const text = missingLabel(a);
      expect(namen.some(n => text.startsWith(`${n} `)), a).toBe(true);
      expect(text, "Ist- und Sollwert gehen verloren").toMatch(/[\d.]+ < [\d.]+$/);
    }
    expect(missingLabel("neuesMass 1 < 2")).toBe("neuesMass 1 < 2");
  });

  it("nennt Gelegenheiten und Einträge nebeneinander", () => {
    expect(belegText({ evidence: 1, entries: 3 })).toBe("1 Beleg aus 3 Einträgen");
    expect(belegText({ evidence: 0, entries: 1 })).toBe("0 Belege aus 1 Eintrag");
    // Eine Datei aus der Zeit davor zählt Einträge — und wird so benannt.
    expect(belegText({ evidence: 4 })).toBe("4 Einträge");
  });

  it("liest das echte Artefakt mit diesen Typen", async () => {
    const roh = JSON.parse(
      fs.readFileSync(path.join(ROOT, "client/public/concept-ripeness.json"), "utf8"),
    ) as ConceptRipenessFile;
    const file = await loadConceptRipeness(async () => roh as never);
    expect(file).not.toBeNull();
    const map = ripenessIndex(file);
    expect(map.size).toBe(file!.edges.length);
    for (const e of file!.edges) {
      expect(e.ripe, `${e.a}↔${e.b}`).toBe(e.missing.length === 0);
      expect(e.persistence).toBeLessThanOrEqual(e.runs);
    }
  });

  it("wird von der Admin-Seite wirklich AUFGERUFEN, nicht nur importiert", () => {
    // Der eigentliche Punkt: das Signal muss am Ort der Entscheidung ankommen.
    //
    // Dieser Test prüft AUFRUFE, nicht Erwähnungen. Ein erster Entwurf suchte
    // die Namen im ganzen Dateitext — und blieb grün, als der Gegenbeweis jeden
    // Aufruf entfernte: die Import-Zeile nennt sie ja weiterhin. Derselbe Fehler
    // wie im Sync-Gate (CLAUDE.md #18): ein Wächter, der Text für Ausführung
    // hält, misst seine eigene Verdrahtungsabsicht.
    const roh = fs.readFileSync(
      path.join(ROOT, "client/src/pages/admin/AdminHealthPage.tsx"), "utf8",
    );
    const ohneImporte = roh.replace(/^import\s[\s\S]*?from\s+"[^"]+";$/gm, "");
    expect(ohneImporte, "Admin-Seite lädt die Reifegrade nicht").toMatch(/loadConceptRipeness\s*\(/);
    expect(ohneImporte, "Reifegrade werden nicht nachgeschlagen").toMatch(/ripenessIndex\s*\(/);
    expect(ohneImporte, "Kandidaten werden nicht nach Reife sortiert").toMatch(/compareByRipeness\s*\(/);
    expect(ohneImporte, "die Belegzahl erscheint nicht an der Zeile").toMatch(/belegText\s*\(/);
    expect(ohneImporte, "die Maße erscheinen nicht an der Zeile").toMatch(/\.missing\.map\(missingLabel\)/);
    const lib = fs.readFileSync(path.join(ROOT, "client/src/lib/conceptRipeness.ts"), "utf8");
    expect(lib).toMatch(/concept-ripeness\.json/);
  });
});
