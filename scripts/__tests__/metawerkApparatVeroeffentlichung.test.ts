/**
 * Die Veröffentlichungsschwelle des Begründungsgangs muss erreichbar sein.
 *
 * Gemessen am 26.12.2026: sie war es nicht. `fuehreReview` schreibt, prüft und
 * rollt bei einem Fehler zurück (`review.ts`). Der Wächter
 * `pruefeVeroeffentlichung` verlangt ein öffentliches Artefakt, das die neuen
 * `aufgenommen`-Einträge enthält — geschrieben wird das aber erst vom Export,
 * also NACH der Prüfung, die den Statuswechsel längst zurückgenommen hat.
 * Jeder der 14 Versuche endete deshalb mit
 * „öffentliches Artefakt weicht vom deterministischen Export ab", und keiner
 * schrieb etwas: `raw` und `geprueft` gingen, `aufgenommen` nie.
 *
 * Elftes Vorkommen des Musters aus CLAUDE.md #14/#16/#18/#19/#20/#21/#23/#24/#25:
 * die Regel wird erzwungen, aber der Schritt, der sie erfüllen würde, kann
 * innerhalb der Prüfung nicht laufen.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  exportJson,
  oeffentlicherExport,
  pruefeVeroeffentlichung,
  zieheArtefaktNach,
} from "../metawerk/apparat/export";
import { fuehreReview } from "../metawerk/apparat/review";
import { hashThese, renderThese, type TheseRecord } from "../metawerk/apparat/schema";
import { loadApparat } from "../metawerk/apparat/store";
import type { Problem } from "../metawerk/apparat/validate";

const ROOT = path.resolve(__dirname, "../..");

function these(id: string, status: "raw" | "geprueft"): TheseRecord {
  const satz = `Satz ${id}, vorläufig.`;
  return {
    kind: "these",
    id,
    slug: id.slice("THS-".length),
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: "2026-12-26T08:00:00.000Z",
    herkunft: "human-redaktion",
    model: "keines",
    status,
    art: "these",
    spannungen: ["epistemologische-wendung-rosa"],
    anker: ["begriff:resonanz"],
    werk_anker: null,
    anker_fingerprints: {},
    satz,
    zitat: "",
    apparatprinzipien_version: 1,
    content_hash: hashThese(satz, ""),
    audit_trail: [],
  } as TheseRecord;
}

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "apparat-veroeff-"));
}

describe("Begründungsgang: die Veröffentlichungsschwelle ist erreichbar", () => {
  it("der Wächter schlägt an, solange das Artefakt den Bestand nicht trägt", () => {
    const bestand = loadApparat();
    const aufgenommen = bestand.dateien.filter(d => d.rec.status === "aufgenommen");
    expect(aufgenommen.length, "der Bestand muss etwas Öffentliches tragen").toBeGreaterThan(0);

    // Ein leeres Artefakt ist genau der Zustand vor dem Nachziehen.
    const leer = exportJson(oeffentlicherExport([]).dokument);
    const befunde = pruefeVeroeffentlichung(bestand.dateien, leer);
    expect(befunde.map(b => b.regel)).toContain("veroeffentlichung");
    expect(befunde.map(b => b.detail).join(" ")).toContain("weicht vom deterministischen Export ab");

    // Mit dem nachgezogenen Artefakt schweigt er.
    const richtig = exportJson(oeffentlicherExport(bestand.dateien).dokument);
    expect(pruefeVeroeffentlichung(bestand.dateien, richtig)).toEqual([]);
  });

  it("`zieheArtefaktNach` schreibt genau den deterministischen Export", () => {
    const root = tempRoot();
    const bestand = loadApparat();
    const wie = zieheArtefaktNach(root, () => bestand.dateien);
    expect(wie).toBe("geschrieben");
    const datei = path.join(root, "client/public/metawerk-apparat.json");
    expect(fs.readFileSync(datei, "utf8")).toBe(
      exportJson(oeffentlicherExport(bestand.dateien).dokument)
    );
    // Zweimal nachziehen ändert nichts — der Export ist deterministisch.
    expect(zieheArtefaktNach(root, () => bestand.dateien)).toBe("unveraendert");
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("das Nachziehen liegt IN der Transaktion: ein Fehlschlag rollt auch das Artefakt zurück", () => {
    const root = tempRoot();
    const apparat = path.join(root, "apparat");
    const rel = "thesen/THS-transaktion/v1.md";
    const datei = path.join(apparat, rel);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, renderThese(these("THS-transaktion", "geprueft")), "utf8");
    const vorher = fs.readFileSync(datei, "utf8");

    const artefakt = path.join(root, "artefakt.json");
    fs.writeFileSync(artefakt, '{"stand":"vorher"}\n', "utf8");
    let nachgezogen = 0;

    const fehler: Problem[] = [
      { id: "PRUEF", regel: "veroeffentlichung", detail: "absichtlich", schwere: "fehler" },
    ];
    expect(() =>
      fuehreReview({
        dir: apparat,
        ziel: "THS-transaktion@v1",
        aktion: { typ: "status", to: "aufgenommen" },
        actor: "Test",
        ts: "2026-12-26T09:00:00.000Z",
        nachziehen: {
          dateien: [artefakt],
          ausfuehren: () => {
            nachgezogen += 1;
            fs.writeFileSync(artefakt, '{"stand":"nachgezogen"}\n', "utf8");
          },
        },
        pruefen: () => fehler,
      })
    ).toThrow("absichtlich");

    // Der Hebel wurde wirklich betätigt — sonst prüfte der Test nichts.
    expect(nachgezogen, "ausfuehren muss gelaufen sein").toBe(1);
    // Und beides steht wieder auf dem alten Stand. Ohne den Schnappschuss der
    // externen Datei bliebe hier „nachgezogen" liegen: ein Artefakt, das einen
    // Status behauptet, den keine Datei trägt.
    expect(fs.readFileSync(datei, "utf8")).toBe(vorher);
    expect(fs.readFileSync(artefakt, "utf8")).toBe('{"stand":"vorher"}\n');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("die auslösende Stelle kennt die Regel: der CLI-Review zieht nach", () => {
    // Die Lehre der Fallstricke #14/#20/#25: eine Regel nützt nichts, wenn die
    // Stelle, die sie erfüllen soll, nichts davon erfährt. `fuehreReview` kann
    // nachziehen — hier steht, dass der Review-Befehl es auch tut.
    const cli = fs.readFileSync(path.join(ROOT, "scripts/metawerk/cli.ts"), "utf8");
    const block = cli.slice(cli.indexOf("const ergebnis = fuehreReview({"));
    const ende = block.indexOf("});");
    expect(ende).toBeGreaterThan(0);
    const aufruf = block.slice(0, ende);
    expect(aufruf, "der Review-Befehl muss das Artefakt nachziehen").toContain("nachziehen:");
    expect(aufruf).toContain("zieheArtefaktNach");
    expect(aufruf, "und die nachgezogene Datei nennen").toContain("artefaktPfad(ROOT)");
  });
});
