import { describe, expect, it } from "vitest";
import { matchTranslations, sameExceptTimestamp } from "../lib/kernsatz-en-utils.js";

const de = (id: string, kernsatz = `DE ${id}`) => ({ id, kernsatz });
const en = (id: string, text = `EN ${id}`) => ({ id, text });

describe("matchTranslations", () => {
  it("ordnet jedem Kernsatz seine Übersetzung zu", () => {
    const r = matchTranslations([de("A"), de("B")], [en("A"), en("B")]);
    expect(r.missing).toEqual([]);
    expect(r.items).toEqual([
      { id: "A", text: "EN A", translated: true, sourceLang: "de" },
      { id: "B", text: "EN B", translated: true, sourceLang: "de" },
    ]);
  });

  it("meldet Fehlende MIT deutschem Text — sonst muss man nachschlagen", () => {
    const r = matchTranslations([de("A", "Ein deutscher Satz."), de("B")], [en("B")]);
    expect(r.items.map(i => i.id)).toEqual(["B"]);
    expect(r.missing).toEqual([{ id: "A", kernsatz: "Ein deutscher Satz." }]);
  });

  it("folgt der Reihenfolge des Kanons, nicht der Quelle", () => {
    const r = matchTranslations([de("A"), de("B"), de("C")], [en("C"), en("A"), en("B")]);
    expect(r.items.map(i => i.id)).toEqual(["A", "B", "C"]);
  });

  it("ignoriert Übersetzungen ohne veröffentlichten Kernsatz", () => {
    const r = matchTranslations([de("A")], [en("A"), en("VERWAIST")]);
    expect(r.items.map(i => i.id)).toEqual(["A"]);
    expect(r.missing).toEqual([]);
  });

  it("trimmt den Übersetzungstext", () => {
    const r = matchTranslations([de("A")], [{ id: "A", text: "  EN A  " }]);
    expect(r.items[0].text).toBe("EN A");
  });

  it("verträgt einen Kernsatz ohne Text", () => {
    const r = matchTranslations([{ id: "A" }], []);
    expect(r.missing).toEqual([{ id: "A", kernsatz: "" }]);
  });

  it("kommt mit leeren Eingaben klar", () => {
    expect(matchTranslations([], [])).toEqual({ items: [], missing: [] });
  });
});

describe("sameExceptTimestamp", () => {
  const payload = (ts: string, n: number) =>
    JSON.stringify({ generatedAt: ts, kind: "translation", items: Array(n).fill({ id: "A" }) });

  it("wertet einen reinen Zeitstempel-Unterschied als unverändert", () => {
    expect(sameExceptTimestamp(payload("2026-01-01", 1), payload("2026-12-31", 1))).toBe(true);
  });
  it("erkennt eine inhaltliche Änderung", () => {
    expect(sameExceptTimestamp(payload("2026-01-01", 1), payload("2026-01-01", 2))).toBe(false);
  });
  it("fällt bei kaputtem JSON auf Textvergleich zurück", () => {
    expect(sameExceptTimestamp("{kaputt", "{kaputt")).toBe(true);
    expect(sameExceptTimestamp("{kaputt", "{anders")).toBe(false);
  });
});
