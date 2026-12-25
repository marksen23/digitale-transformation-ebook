/**
 * Die Veröffentlichungsschwelle des Apparats: nur `aufgenommen` wird öffentlich.
 *
 * Das steht als Entscheidung E7 in docs/metawerk-apparat.md und als Absatz in
 * CLAUDE.md — und beides sind Sätze, die nichts prüft. Die Schwelle ist
 * strenger als die der Prosa-Schicht, wo `PUBLISH_STATUSES` in
 * marksen23/resonanzvernunft `geprueft` UND `aufgenommen` listet. Zwei
 * Schwellen in zwei Repos, die leicht zu verwechseln sind: wer den Apparat
 * nach dem Vorbild der Prosa „gleichzieht", öffnet ihn für Material, das ein
 * Mensch noch nicht aufgenommen hat.
 *
 * Darum leitet dieser Test die Schwelle aus der ECHTEN Rechnung ab
 * (`oeffentlicherExport` — dieselbe Funktion, die `pnpm metawerk apparat
 * export` aufruft) und hält die Dokumentation daran. Eine Messung, die den
 * Mechanismus nachbaut, misst irgendwann etwas anderes als das, was läuft.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STATUS, type Status } from "../metawerk/lib/schema.js";
import { loadApparat } from "../metawerk/apparat/store.js";
import { oeffentlicherExport } from "../metawerk/apparat/export.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

/**
 * Wie viele Einträge der Export öffentlich machte, stünden ALLE Objekte des
 * Bestands auf diesem Status. Der Status wird nur im Speicher gesetzt — der
 * Apparat ist append-only, und `status` ändert allein `apparat review`.
 */
function oeffentlichBei(status: Status): number {
  const dateien = loadApparat().dateien.map((d) => ({
    ...d,
    fm: { ...d.fm, status },
    rec: { ...d.rec, status } as typeof d.rec,
  }));
  return oeffentlicherExport(dateien).dokument.anzahl;
}

describe("Apparat: öffentlich wird nur, was aufgenommen ist", () => {
  const bestand = loadApparat().dateien;

  it("hat überhaupt einen Bestand (sonst prüft der Test nichts)", () => {
    expect(bestand.length).toBeGreaterThanOrEqual(1);
  });

  it("genau ein Status trägt durch, und das ist `aufgenommen`", () => {
    const traegt = STATUS.filter((s) => oeffentlichBei(s) > 0);
    expect(
      traegt,
      "Schwelle laut echter Export-Rechnung. Weicht sie ab, ist entweder der "
        + "Export geöffnet worden oder E7 bewusst geändert — dann gehören "
        + "CLAUDE.md und docs/metawerk-apparat.md mit.",
    ).toEqual(["aufgenommen"]);
  });

  it("`geprueft` bleibt im Repo — die Prosa-Schwelle gilt hier nicht", () => {
    expect(oeffentlichBei("geprueft")).toBe(0);
    expect(oeffentlichBei("raw")).toBe(0);
    expect(oeffentlichBei("verworfen")).toBe(0);
  });

  it("CLAUDE.md nennt die Schwelle und ihren Unterschied zur Prosa", () => {
    const md = read("CLAUDE.md");
    expect(md).toMatch(/öffentlich wird nur `aufgenommen`/);
    expect(md, "der Unterschied zur Prosa-Schicht muss dastehen").toMatch(/PUBLISH_STATUSES/);
    expect(md, "der Wächter muss benannt sein, sonst findet ihn niemand").toContain(
      "scripts/__tests__/apparatSchwelle.test.ts",
    );
  });

  it("der committete Export ist mit dem heutigen Bestand deckungsgleich", () => {
    // Was im Repo steht, muss die Rechnung über den echten Status sein — sonst
    // zeigte /begruendungsgang etwas, das der Bestand nicht hergibt.
    const gerechnet = oeffentlicherExport(bestand).dokument;
    const artefakt: unknown = JSON.parse(read("client/public/metawerk-apparat.json"));
    expect((artefakt as { anzahl: number }).anzahl).toBe(gerechnet.anzahl);
  });
});
