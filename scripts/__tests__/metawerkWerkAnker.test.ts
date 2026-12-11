import path from "node:path";
import { describe, expect, it } from "vitest";
import { aktuelleChunksFuer, gueltigeWerkIds, loadWerkStellenRegister, zitatAnWerkstelle } from "../metawerk/lib/werkAnker";
import { ankerKontext, loadKontext, loadRecords } from "../metawerk/lib/store";
import { runValidate } from "../metawerk/lib/validate";

const ROOT = path.resolve(__dirname, "../..");

describe("Werkstellen-Register: alte Chunk-IDs bleiben gültig, solange die Stelle im Werk steht", () => {
  const reg = { version: 1, stellen: { alt123: { stelle: "Der Mensch erlebt die Begegnung" } } };
  const chunks = [{ id: "neu456", text: "Vorher.  Der Mensch erlebt   die Begegnung; die Maschine prozessiert sie." }, { id: "x", text: "Anderes." }];
  it("findet die Stelle trotz anderer Whitespace", () => {
    expect(aktuelleChunksFuer("alt123", reg, chunks)).toEqual(["neu456"]);
    expect(gueltigeWerkIds(chunks, reg).has("alt123")).toBe(true);
  });
  it("alte ID gilt nicht mehr, wenn die Stelle aus dem Werk verschwunden ist", () => {
    expect(gueltigeWerkIds([{ id: "x", text: "Anderes." }], reg).has("alt123")).toBe(false);
  });
  it("unbekannte ID bleibt ungültig", () => {
    expect(gueltigeWerkIds(chunks, reg).has("fremd")).toBe(false);
  });
  it("Zitat einer alten ID muss irgendwo im aktuellen Werk stehen", () => {
    expect(zitatAnWerkstelle("alt123", "die Maschine prozessiert sie", reg, chunks)).toBe(true);
    expect(zitatAnWerkstelle("alt123", "nicht vorhanden", reg, chunks)).toBe(false);
  });
  it("Repo: alle Werk-Anker der Metawerk-Datensätze sind auflösbar", () => {
    const k = loadKontext();
    const ctx = ankerKontext(k, loadRecords());
    const r = loadWerkStellenRegister(ROOT);
    for (const old of Object.keys(r.stellen)) expect(ctx.werkChunks.has(old), old).toBe(true);
  });
});
