/**
 * Ein gesetzter Grundsatz muss die Argumente erreichen.
 *
 * `--grundsatz` und `--lesart` schreiben eine neue Fassung, die Argumente zeigen
 * auf die alte. Am 28.12.2026 durchgespielt: Grundsatz gesetzt und aufgenommen,
 * trotzdem dieselben 11 Warnungen, und der Satz stand doppelt im Export.
 *
 * Diese Tests prüfen am echten Bestand, im Speicher. Sie nennen keine Zahl, die
 * mit dem nächsten Eintrag altert.
 */
import { describe, expect, it } from "vitest";
import { exportJson, findeLeaks, oeffentlicherExport } from "../metawerk/apparat/export";
import { geltenderStand, vertretungen } from "../metawerk/apparat/fassungen";
import { graphAusDateien } from "../metawerk/apparat/graph";
import {
  type ApparatDatei,
  type ApparatRecord,
  type ArgumentRecord,
  type TheseRecord,
} from "../metawerk/apparat/schema";
import { loadApparat } from "../metawerk/apparat/store";

const dateien = loadApparat().dateien;
const ref = (r: { id: string; version: number }): string => `${r.id}@v${r.version}`;
const thesen = (ds: ApparatDatei[]): TheseRecord[] =>
  ds.flatMap(d => (d.rec.kind === "these" ? [d.rec] : []));

/** Eine Warnung, deren Satz öffentlich ist: der Fall, um den es geht. */
const offen = graphAusDateien(dateien).unbegruendetePraemissen;
const satz = thesen(dateien).find(
  t => t.status === "aufgenommen" && offen.some(u => u.praemisse === ref(t))
);

function neueFassung<T extends TheseRecord | ArgumentRecord>(alt: T, neu: Partial<T>): T {
  return { ...alt, version: alt.version + 1, vorgaenger: ref(alt), ...neu };
}

function dazu(rec: ApparatRecord): ApparatDatei[] {
  return [...dateien, { file: "", rel: "", text: "", fm: {}, rec }];
}

// Sind einmal alle Prämissen begründet, gibt es diesen Fall am Bestand nicht mehr.
describe.skipIf(!satz)("Ein Grundsatz erreicht die Argumente, die auf @vN zeigen", () => {
  const alt = satz!;
  const grundsatz = (status: string, neu: Partial<TheseRecord> = {}): TheseRecord =>
    neueFassung(alt, { art: "grundsatz", herkunft: "human-redaktion", status, ...neu });

  it("nimmt genau die Warnungen dieses Satzes weg", () => {
    const danach = graphAusDateien(dazu(grundsatz("raw"))).unbegruendetePraemissen;
    expect(danach).toEqual(offen.filter(u => u.praemisse !== ref(alt)));
  });

  it("lässt die Warnung stehen, wenn der Grundsatz verworfen ist", () => {
    expect(graphAusDateien(dazu(grundsatz("verworfen"))).unbegruendetePraemissen).toEqual(offen);
  });

  it("lässt die Warnung stehen, wenn der Wortlaut ein anderer ist", () => {
    const anders = grundsatz("raw", { satz: `${alt.satz} Und noch etwas.` });
    expect(graphAusDateien(dazu(anders)).unbegruendetePraemissen).toEqual(offen);
  });

  it("zeigt den Satz einmal im Export, als Grundsatz, und das Argument trägt ihn", () => {
    const mit = dazu(grundsatz("aufgenommen"));
    const { dokument, bereinigt } = oeffentlicherExport(mit);
    const treffer = dokument.thesen.filter(t => t.id.startsWith(`${alt.id}@`));
    expect(treffer.map(t => [t.id, t.art])).toEqual([[`${alt.id}@v${alt.version + 1}`, "grundsatz"]]);
    const vorher = oeffentlicherExport(dateien);
    const traeger = (d: typeof dokument, id: string): string[] =>
      d.argumente.filter(a => a.praemissen.includes(id)).map(a => a.id);
    expect(traeger(vorher.dokument, ref(alt)).length).toBeGreaterThan(0);
    expect(traeger(dokument, treffer[0]!.id)).toEqual(traeger(vorher.dokument, ref(alt)));
    expect(bereinigt).toEqual(vorher.bereinigt);
    expect(findeLeaks(exportJson(dokument), mit)).toEqual([]);
  });

  it("ändert den Export nicht, solange der Grundsatz nicht aufgenommen ist", () => {
    for (const status of ["raw", "geprueft"]) {
      const mit = dazu(grundsatz(status));
      const { dokument } = oeffentlicherExport(mit);
      expect(dokument).toEqual(oeffentlicherExport(dateien).dokument);
      expect(findeLeaks(exportJson(dokument), mit)).toEqual([]);
    }
  });
});

describe("Karten dürfen eine abgelöste Fassung nennen", () => {
  it("meldet kein Leck, wenn eine Karte die alte ID im Text trägt", () => {
    const karten = dateien.flatMap(d => (d.rec.kind === "argument" ? [d.rec] : []));
    const genannt = thesen(dateien).filter(
      t => t.status === "aufgenommen" && karten.some(a => a.karte.includes(ref(t)))
    );
    expect(genannt.length).toBeGreaterThan(0);
    for (const t of genannt) {
      const mit = dazu(neueFassung(t, { status: "aufgenommen" }));
      expect(findeLeaks(exportJson(oeffentlicherExport(mit).dokument), mit)).toEqual([]);
    }
  });
});

describe("Dieselbe Regel für Argumente (--lesart)", () => {
  // Ein Argument mit genau einer Fassung: Die Probe legt selbst eine zweite an.
  // „Das erste im Bestand“ trug nur, solange es keine zweite Fassung hatte, und
  // eine zweite mit anderen Prämissen ist ein anderer Schluss, der daneben steht.
  const alle = dateien.flatMap(d => (d.rec.kind === "argument" ? [d.rec] : []));
  const arg = alle.find(a => alle.filter(b => b.id === a.id).length === 1)!;

  it("zählt ein Argument mit bestätigter Lesart nicht doppelt", () => {
    const mit = dazu(neueFassung(arg, { status: "raw" }));
    const args = graphAusDateien(mit).knoten.filter(k => k.id.startsWith(`${arg.id}@`));
    expect(args.map(k => k.id)).toEqual([`${arg.id}@v${arg.version + 1}`]);
  });

  it("löst eine Karte durch ihre Berichtigung ab, auch wenn sie den Grundsatz direkt nennt", () => {
    const p = thesen(dateien).find(t => ref(t) === arg.praemissen[0])!;
    const g = neueFassung(p, { art: "grundsatz", status: "raw" });
    const neu = neueFassung(arg, {
      karte: "Eine berichtigte Karte.",
      praemissen: [ref(g), ...arg.praemissen.slice(1)],
    });
    const recs = [...dateien.map(d => d.rec).filter(r => r.kind === "these" && r.id !== p.id), p, g, arg, neu];
    expect(vertretungen(recs).get(ref(arg))).toBe(ref(neu));
  });

  it("trennt Argumente mit anderen Prämissen, auch bei gleicher Karte", () => {
    const anders = neueFassung(arg, { praemissen: arg.praemissen.slice(1) });
    expect(vertretungen([arg, anders]).get(ref(arg))).toBe(ref(arg));
  });
});

describe("geltenderStand", () => {
  const t1 = thesen(dateien)[0]!;
  const t2 = neueFassung(t1, { status: "raw" });
  const t3 = neueFassung(t2, { status: "raw" });

  it("folgt einer Kette über eine verworfene Fassung hinweg", () => {
    const v = vertretungen([t1, { ...t2, status: "verworfen" }, t3]);
    expect(v.get(ref(t1))).toBe(ref(t3));
  });

  it("sieht einen Kreis, der über zwei Fassungen desselben Satzes läuft", () => {
    const x = { ...t1, id: "THS-x", slug: "x", version: 1, vorgaenger: null, satz: "Ein anderer Satz." };
    const arg = (id: string, p: string, f: string): ArgumentRecord =>
      ({
        ...dateien.flatMap(d => (d.rec.kind === "argument" ? [d.rec] : []))[0]!,
        id, slug: id.slice(4), version: 1, vorgaenger: null, praemissen: [p], folgerung: f,
        // Ausdrücklich: Die Vorlage ist das erste Argument im Bestand, und seit
        // 01.01.2027 ist das ein verworfenes. Ein verworfenes trägt keine Kante.
        status: "raw",
      });
    const recs = [t1, t2, x, arg("ARG-hin", ref(t1), ref(x)), arg("ARG-her", ref(x), ref(t2))];
    const g = graphAusDateien(recs.map(rec => ({ file: "", rel: "", text: "", fm: {}, rec })));
    expect(g.zyklen).toHaveLength(1);
  });

  it("lässt den Bestand unberührt", () => {
    const vorher = JSON.stringify(dateien.map(d => d.rec));
    geltenderStand([...dateien.map(d => d.rec), t2]);
    expect(JSON.stringify(dateien.map(d => d.rec))).toBe(vorher);
  });
});
