/**
 * Eine Werkstelle muss bestätigbar sein — und nur mit Beleg.
 *
 * Gemessen am 26.12.2026: `planeStelle` verlangte `typ === "literatur"` und wies
 * jede Werkquelle ab („Eine Stelle bestätigt man an einer Literaturquelle"). E8
 * verlangt `stelle.bestaetigt_von` aber für JEDE Quelle
 * (docs/metawerk-apparat.md Z. 732), und `quelleDarfRaus` behandelt `typ: werk`
 * eigens. Die fünf Pilot-Werkstellen konnten die Bedingung über den vorgesehenen
 * Weg also nie erfüllen; ihre Referenzen fielen im Export heraus, und die sechs
 * Pilot-Thesen standen ohne ihren Beleg öffentlich.
 *
 * Zwölftes Vorkommen des Musters aus CLAUDE.md #14…#26 — und das zweite, bei dem
 * die erfüllende Stelle nicht laufen KONNTE statt bloß nichts zu erfahren.
 *
 * Die Gegenprobe ist hier der eigentliche Punkt: eine Bestätigung ohne geprüften
 * Beleg wäre eine Behauptung, und genau das soll der Apparat nicht erlauben.
 */
import { describe, expect, it } from "vitest";
import { fuehreReview } from "../metawerk/apparat/review";
import { hashText, renderQuelle, type QuelleRecord } from "../metawerk/apparat/schema";
import type { ApparatBestand, ApparatDatei } from "../metawerk/apparat/store";

const ZITAT = "Resonanz ist das Beziehungsgeschehen selbst.";
const CHUNK = "Vorlauf. " + ZITAT + " Nachlauf.";

function quelle(typ: string, extra: Partial<QuelleRecord> = {}): QuelleRecord {
  const nachweis = `Nachweis für eine ${typ}-Quelle.`;
  return {
    kind: "quelle",
    id: `QLL-${typ}-probe`,
    vorlaeufig: true,
    ts: "2026-12-26T09:00:00.000Z",
    herkunft: "werk-zitat",
    model: "keines",
    status: "raw",
    apparatprinzipien_version: 1,
    content_hash: hashText(nachweis),
    audit_trail: [],
    typ,
    stelle: { angabe: "Teil V, Probe", bestaetigt_von: null },
    geprueft_von: null,
    nachweis,
    ...extra,
  } as QuelleRecord;
}

function bestandMit(rec: QuelleRecord): ApparatBestand {
  const datei = { rel: `quellen/${rec.id}.md`, rec, roh: renderQuelle(rec) } as unknown as ApparatDatei;
  return { dateien: [datei], probleme: [] } as unknown as ApparatBestand;
}

/** Ein Beleg-Prüfer wie der im CLI, nur ohne IO. */
function pruefer(chunkText: string | null) {
  return (anker: string, zitat: string): string | null => {
    if (chunkText === null) return `Werkstelle ${anker} steht nicht in werk-chunks.json`;
    const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
    return norm(chunkText).includes(norm(zitat)) ? null : `das Zitat steht nicht wörtlich in ${anker}`;
  };
}

function bestaetige(
  rec: QuelleRecord,
  werkBeleg?: (anker: string, zitat: string) => string | null
) {
  // planeStelle ist nicht exportiert; geprüft wird über den echten Einstieg.
  return () =>
    fuehreReview({
      dir: "/nicht/benutzt",
      bestand: bestandMit(rec),
      ziel: rec.id,
      aktion: { typ: "stelle", ...(werkBeleg ? { werkBeleg } : {}) },
      actor: "Markus",
      ts: "2026-12-26T10:00:00.000Z",
      dryRun: true,
    });
}

describe("Werkstelle bestätigen", () => {
  const werk = quelle("werk", {
    werk_anker: "werk:abc123",
    zitat: ZITAT,
  } as Partial<QuelleRecord>);

  it("geht, wenn das Zitat wörtlich an der Stelle steht", () => {
    const ergebnis = bestaetige(werk, pruefer(CHUNK))();
    expect(ergebnis.plan.schritte.some(s => s.beschreibung.includes("stelle.bestaetigt_von = Markus"))).toBe(true);
    // Append-only: die Bestätigung ist eine NEUE Quelle, das Original bleibt.
    expect(ergebnis.plan.schritte.some(s => s.rel.endsWith("-bestaetigt.md"))).toBe(true);
  });

  it("verweigert sie ohne Beleg-Prüfer — eine ungeprüfte Bestätigung ist eine Behauptung", () => {
    expect(bestaetige(werk)).toThrowError(/ohne Beleg-Prüfer/);
  });

  it("verweigert sie, wenn das Zitat nicht wörtlich dort steht", () => {
    expect(bestaetige(werk, pruefer("Ein ganz anderer Absatz."))).toThrowError(/nicht wörtlich/);
  });

  it("verweigert sie, wenn die Werkstelle gar nicht mehr existiert", () => {
    expect(bestaetige(werk, pruefer(null))).toThrowError(/steht nicht in werk-chunks/);
  });

  it("verweigert sie bei einer Werkquelle ohne Anker oder Zitat", () => {
    expect(bestaetige(quelle("werk", { zitat: ZITAT } as Partial<QuelleRecord>), pruefer(CHUNK)))
      .toThrowError(/ohne werk_anker/);
    expect(bestaetige(quelle("werk", { werk_anker: "werk:abc123" } as Partial<QuelleRecord>), pruefer(CHUNK)))
      .toThrowError(/ohne zitat/);
  });

  it("lässt Literaturquellen wie bisher durch, ohne Beleg-Prüfer", () => {
    const ergebnis = bestaetige(quelle("literatur"))();
    expect(ergebnis.plan.schritte.some(s => s.beschreibung.includes("stelle.bestaetigt_von = Markus"))).toBe(true);
  });
});
