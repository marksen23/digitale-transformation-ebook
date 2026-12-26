/**
 * Eine Bestätigung darf die Referenzen auf die Quelle nicht zerreißen.
 *
 * `planeStelle` legt die bestätigte Stelle append-only als NEUE Quelle
 * `QLL-X-bestaetigt` an — dieselbe ID umzuschreiben wäre eine gefälschte
 * Bestätigung. Die Thesen nennen aber `QLL-X`. Ohne Auflösung machte also jede
 * Bestätigung den Beleg unsichtbar statt sichtbar: gemessen am 26.12.2026 standen
 * sechs Thesen-Referenzen auf fünf bestätigte Werkstellen, und alle sechs wurden
 * im Export gestrichen.
 *
 * Die Gegenprobe ist der Kern: aufgelöst wird NUR auf eine Quelle, die selbst
 * aufgenommen ist. Die Auflösung führt die Referenz nach, sie senkt die Schwelle
 * nicht.
 */
import { describe, expect, it } from "vitest";
import { exportJson, findeLeaks, oeffentlicherExport } from "../metawerk/apparat/export";
import {
  BESTAETIGUNG_SUFFIX,
  bestaetigteQuelle,
  bestaetigungsId,
  hashText,
  hashThese,
  renderQuelle,
  renderThese,
  type ApparatDatei,
  type QuelleRecord,
  type TheseRecord,
} from "../metawerk/apparat/schema";

const TS_ = "2026-12-26T09:00:00.000Z";

function these(status: "raw" | "aufgenommen", quelle: string): TheseRecord {
  const rec = {
    kind: "these",
    id: "THS-probe",
    slug: "probe",
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: TS_,
    herkunft: "human-redaktion",
    model: "keines",
    status,
    apparatprinzipien_version: 1,
    audit_trail: [],
    art: "deskriptiv",
    satz: "Ein vorläufiger Satz.",
    zitat: "Ein wörtliches Zitat.",
    spannungen: ["probe"],
    quelle,
    anker: [],
  } as unknown as TheseRecord;
  return { ...rec, content_hash: hashThese(rec.satz, rec.zitat) };
}

function quelle(id: string, status: "raw" | "aufgenommen", bestaetigtVon?: string): QuelleRecord {
  // Ohne ID im Text: die echten Werkquellen nennen ihre eigene ID nicht, und eine
  // öffentlich stehende Referenz auf ein nicht aufgenommenes Objekt wäre zu Recht
  // ein Leck — diese Vorlage soll die Nachfolge prüfen, nicht jene Regel.
  const nachweis = `Werkstelle Teil V, Probe. Das Zitat dieser Quelle steht wörtlich im Chunk ${id.slice(-6)}.`;
  return {
    kind: "quelle",
    id,
    vorlaeufig: true,
    ts: TS_,
    herkunft: "werk-zitat",
    model: "keines",
    status,
    apparatprinzipien_version: 1,
    content_hash: hashText(nachweis),
    audit_trail: [],
    typ: "werk",
    werk_anker: "werk:abc123",
    zitat: "Ein wörtliches Zitat.",
    stelle: {
      angabe: "Teil V, Probe",
      bestaetigt_von: bestaetigtVon ?? (id.endsWith(BESTAETIGUNG_SUFFIX) ? "Markus" : null),
    },
    geprueft_von: null,
    nachweis,
  } as unknown as QuelleRecord;
}

function dateien(...recs: Array<TheseRecord | QuelleRecord>): ApparatDatei[] {
  return recs.map(
    rec =>
      ({
        rel: rec.kind === "these" ? `thesen/${rec.id}/v1.md` : `quellen/${rec.id}.md`,
        rec,
        roh: rec.kind === "these" ? renderThese(rec) : renderQuelle(rec),
      }) as unknown as ApparatDatei
  );
}

const ORIGINAL = "QLL-werk-abc123";
const BESTAETIGT = bestaetigungsId(ORIGINAL);

describe("Nachfolge-Auflösung im Export", () => {
  it("führt die Referenz an die aufgenommene Bestätigung nach", () => {
    const { dokument, bereinigt } = oeffentlicherExport(
      dateien(these("aufgenommen", ORIGINAL), quelle(ORIGINAL, "raw"), quelle(BESTAETIGT, "aufgenommen"))
    );
    expect(dokument.thesen[0]?.quelle).toBe(BESTAETIGT);
    expect(bereinigt).toEqual([]);
    expect(dokument.quellen.map(q => q.id)).toEqual([BESTAETIGT]);
  });

  it("löst NICHT auf eine Bestätigung auf, die selbst nicht aufgenommen ist", () => {
    const { dokument, bereinigt } = oeffentlicherExport(
      dateien(these("aufgenommen", ORIGINAL), quelle(ORIGINAL, "raw"), quelle(BESTAETIGT, "raw"))
    );
    expect(dokument.thesen[0]?.quelle).toBeUndefined();
    // Gestrichen wird unter der ID, die die These wirklich nennt.
    expect(bereinigt.map(b => b.ref)).toEqual([ORIGINAL]);
  });

  it("lässt eine selbst öffentliche Quelle stehen, statt umzuleiten", () => {
    // Eine Werkquelle ist nur mit bestätigter Stelle öffentlich (E8) — `aufgenommen`
    // allein genügt nicht. Diese Annahme hatte ich erst falsch, der Test hat sie
    // korrigiert.
    const { dokument } = oeffentlicherExport(
      dateien(
        these("aufgenommen", ORIGINAL),
        quelle(ORIGINAL, "aufgenommen", "Markus"),
        quelle(BESTAETIGT, "aufgenommen")
      )
    );
    expect(dokument.thesen[0]?.quelle).toBe(ORIGINAL);
  });

  it("hält Erzeuger und Auflöser an derselben Konvention", () => {
    expect(bestaetigteQuelle(bestaetigungsId("QLL-x"))).toBe("QLL-x");
    expect(bestaetigteQuelle("QLL-x")).toBeNull();
    // `planeStelle` darf die ID nicht selbst zusammensetzen (CLAUDE.md #25).
    const review = require("node:fs").readFileSync(
      require("node:path").resolve(__dirname, "../metawerk/apparat/review.ts"),
      "utf8"
    ) as string;
    expect(review).toContain("bestaetigungsId(alt.id)");
    expect(review).not.toContain("-bestaetigt`");
  });

  it("wertet den Text des bestätigten Originals nicht als Leck", () => {
    // `planeStelle` schreibt den Nachweis des Originals fort und übernimmt die
    // Stellenangabe. Ohne Ausnahme fände der Leck-Fund den Text des (nicht
    // öffentlichen) Originals im Export und machte `aufgenommen` unerreichbar.
    const original = quelle(ORIGINAL, "raw");
    const bestaetigt = {
      ...quelle(BESTAETIGT, "aufgenommen"),
      nachweis: `${original.nachweis}\n\nStelle Teil V, Probe, bestätigt von Markus.`,
    } as QuelleRecord;
    const satz = dateien(these("aufgenommen", ORIGINAL), original, bestaetigt);
    const { dokument } = oeffentlicherExport(satz);
    expect(findeLeaks(exportJson(dokument), satz)).toEqual([]);
  });

  it("findet das Leck weiterhin, wenn die Bestätigung NICHT öffentlich ist", () => {
    const original = quelle(ORIGINAL, "raw");
    // Ein fremdes aufgenommenes Objekt trägt den Text des Originals nach draußen.
    const fremd = {
      ...quelle("QLL-werk-fremd-bestaetigt", "aufgenommen"),
      nachweis: `${original.nachweis} Fortgeschrieben ohne Nachfolge-Beziehung.`,
    } as QuelleRecord;
    const satz = dateien(these("aufgenommen", "QLL-werk-fremd-bestaetigt"), original, fremd);
    const { dokument } = oeffentlicherExport(satz);
    expect(findeLeaks(exportJson(dokument), satz)).toContain(
      "Text eines nicht aufgenommenen Objekts steht im öffentlichen Export"
    );
  });
});
