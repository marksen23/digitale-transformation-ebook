/**
 * Phase M5: nur `aufgenommen` verlässt das Repo. raw, geprueft, verworfen
 * und Extraktionsprotokolle bleiben drin. Hängende Referenzen werden
 * gestrichen. --dry-run schreibt keine Datei.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  EXPORT_HINWEIS,
  EXPORT_REL,
  KENNZEICHNUNG_GUELTIG,
  exportJson,
  findeLeaks,
  oeffentlicherExport,
  pruefeVeroeffentlichung,
  schreibeExport,
} from "../metawerk/apparat/export";
import type {
  ApparatDatei,
  ApparatRecord,
  ArgumentRecord,
  BefundRecord,
  DefinitionRecord,
  EinwandRecord,
  OffenRecord,
  QuelleRecord,
  TheseRecord,
} from "../metawerk/apparat/schema";
import { loadApparat } from "../metawerk/apparat/store";
import { ROOT } from "../metawerk/lib/store";

const TS = "2026-12-18T12:00:00.000Z";

function datei(rec: ApparatRecord): ApparatDatei {
  return { file: "", rel: rec.id, text: "", fm: {}, rec };
}

function spur(id: string, status: string) {
  return {
    id,
    slug: id.replace(/^[A-Z]+-/, ""),
    version: 1,
    vorgaenger: null as string | null,
    vorlaeufig: true,
    ts: TS,
    herkunft: "human-redaktion",
    model: "keines",
    status,
    apparatprinzipien_version: 1,
    content_hash: "0123456789abcdef",
    audit_trail: [
      { event: "created" as const, ts: TS, actor: "Markus Oehring", content_hash: "0123456789abcdef" },
    ],
    anker: [] as string[],
    spannungen: ["epistemologische-wendung-rosa"],
  };
}

function these(id: string, status: string, art: string, satz: string, extra: Partial<TheseRecord> = {}): TheseRecord {
  return {
    kind: "these",
    ...spur(id, status),
    art,
    satz,
    zitat: satz,
    ...extra,
  };
}

function argument(extra: Partial<ArgumentRecord> = {}): ArgumentRecord {
  return {
    kind: "argument",
    ...spur("ARG-gang", "aufgenommen"),
    herkunft: "human-redaktion",
    schlussform: "deduktiv",
    praemissen: ["THS-grundsatz@v1", "THS-praemisse@v1"],
    folgerung: "THS-folgerung@v1",
    formalisierung: {
      notation: "aussagenlogik",
      lesart: "P und P folgt Q, also Q.",
      lesart_bestaetigt_von: "Markus Oehring",
      formeln: { praemissen: ["P", "P → Q"], folgerung: "Q" },
    },
    befunde: ["PRF-gueltig"],
    einwaende: ["EIN-stahl"],
    karte: "Der öffentliche Gang trägt die aufgenommenen Sätze dieses Fixtures.",
    ...extra,
  };
}

function quelle(extra: Partial<QuelleRecord> = {}): QuelleRecord {
  return {
    kind: "quelle",
    ...spur("QLL-beleg", "aufgenommen"),
    typ: "literatur",
    philosoph: "rosa",
    titel: "Ein geprüfter Beleg",
    jahr: 2016,
    isbn: "978-0-306-40615-7",
    stelle: { angabe: "S. 48", bestaetigt_von: "Markus Oehring" },
    geprueft_von: "Markus Oehring",
    nachweis: "Hartmut Rosa, ein geprüfter Beleg, Stelle bestätigt.",
    ...extra,
  };
}

function einwand(extra: Partial<EinwandRecord> = {}): EinwandRecord {
  return {
    kind: "einwand",
    ...spur("EIN-stahl", "aufgenommen"),
    herkunft: "human-redaktion",
    ziel: "ARG-gang@v1",
    art: "gegen-schluss",
    rolle: "gegenposition",
    steelman: "Der Schluss könnte die Prämissen nur neu ordnen.",
    ...extra,
  };
}

function befund(extra: Partial<BefundRecord> = {}): BefundRecord {
  return {
    kind: "befund",
    id: "PRF-gueltig",
    pruefart: "formale-gueltigkeit",
    ergebnis: "gueltig-relativ-zu-praemissen",
    werkzeug: "z3",
    werkzeug_version: "5.5.0.0 test",
    eingabe_hash: "0123456789abcdef",
    reproduzierbar: true,
    ziel: "ARG-gang@v1",
    vorlaeufig: true,
    ts: TS,
    herkunft: "meta-rekonstruktion",
    model: "keines",
    status: "aufgenommen",
    apparatprinzipien_version: 1,
    content_hash: "fedcba9876543210",
    audit_trail: [
      { event: "created", ts: TS, actor: "Markus Oehring", content_hash: "fedcba9876543210" },
    ],
    z3: {
      lesart: "bestaetigt",
      rechnung: "gueltig-relativ-zu-praemissen",
      hinweis: "Unerfüllbar ist die Verbindung aus Prämissen und verneinter Folgerung.",
      notation: "aussagenlogik",
      formeln: { praemissen: ["P", "P → Q"], folgerung: "Q" },
    },
    ...extra,
  };
}

function offen(extra: Partial<OffenRecord> = {}): OffenRecord {
  return {
    kind: "offen",
    ...spur("OPP-offen", "aufgenommen"),
    thesen: ["THS-folgerung@v1"],
    frage: "Wie stehen Gestaltbarkeit und Unverfügbarkeit, wenn der Gang aufgenommen ist?",
    ...extra,
  };
}

function voll(): ApparatDatei[] {
  return [
    datei(these("THS-grundsatz", "aufgenommen", "grundsatz", "Ein Grundsatz trägt nur, wenn ein Mensch ihn setzt.")),
    datei(these("THS-praemisse", "aufgenommen", "these", "Eine Prämisse dieses Gangs ist aufgenommen und öffentlich.")),
    datei(these("THS-folgerung", "aufgenommen", "folgerung", "Die Folgerung bleibt gültig relativ zu den Prämissen.")),
    datei(argument()),
    datei(quelle()),
    datei(einwand()),
    datei(befund()),
    datei(offen()),
  ];
}

describe("Export, vollständig aufgenommen", () => {
  const dateien = voll();
  const hin = oeffentlicherExport(dateien);
  const json = exportJson(hin.dokument);

  it("schreibt Thesen, Grundsatz, Argument, Quelle, Einwand, Z3-Befund und offenen Punkt", () => {
    expect(hin.bereinigt).toEqual([]);
    expect(hin.dokument.anzahl).toBe(8);
    expect(hin.dokument.art).toBe("begruendungsgang");
    expect(hin.dokument.hinweis).toBe(EXPORT_HINWEIS);
    expect(hin.dokument.thesen.map(t => t.id)).toEqual([
      "THS-folgerung@v1",
      "THS-grundsatz@v1",
      "THS-praemisse@v1",
    ]);
    expect(hin.dokument.thesen.find(t => t.art === "grundsatz")?.satz).toContain("Grundsatz");
    const arg = hin.dokument.argumente[0];
    expect(arg?.praemissen).toEqual(["THS-grundsatz@v1", "THS-praemisse@v1"]);
    expect(arg?.folgerung).toBe("THS-folgerung@v1");
    expect(arg?.schlussform).toBe("deduktiv");
    expect(arg?.befunde).toEqual(["PRF-gueltig"]);
    expect(arg?.einwaende).toEqual(["EIN-stahl"]);
    expect(arg?.formalisierung?.lesart_bestaetigt_von).toBe("Markus Oehring");
    expect(hin.dokument.quellen[0]?.stelle).toEqual({
      angabe: "S. 48",
      bestaetigt_von: "Markus Oehring",
    });
    expect(hin.dokument.einwaende[0]?.steelman).toContain("Prämissen");
    expect(hin.dokument.offen[0]?.frage.endsWith("?")).toBe(true);
    const z3 = hin.dokument.befunde[0];
    expect(z3?.ergebnis).toBe("gueltig-relativ-zu-praemissen");
    expect(z3?.kennzeichnung).toBe(KENNZEICHNUNG_GUELTIG);
    expect(z3?.rahmen).toBe(KENNZEICHNUNG_GUELTIG);
    expect(z3?.z3?.lesart).toBe("bestaetigt");
    expect(json).not.toMatch(/bewiesen/i);
    expect(json).not.toContain("protokoll");
    expect(json).not.toContain("audit_trail");
  });

  it("ist unabhängig von der Dateireihenfolge", () => {
    const rueckwaerts = exportJson(oeffentlicherExport([...dateien].reverse()).dokument);
    expect(rueckwaerts).toBe(json);
    expect(exportJson(oeffentlicherExport(dateien).dokument)).toBe(json);
  });
});

describe("Export-Filter", () => {
  it("lässt raw, geprueft, verworfen und Extraktionsbefunde draußen und streicht ihre Referenzen", () => {
    const dateien: ApparatDatei[] = [
      ...voll(),
      datei(these("THS-privat-raw", "raw", "these", "RAW-SATZ-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN")),
      datei(these("THS-privat-geprueft", "geprueft", "these", "GEPRUEFT-SATZ-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN")),
      datei(these("THS-privat-verworfen", "verworfen", "abgrenzung", "VERWORFEN-SATZ-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN")),
      datei(these("THS-vorschlag", "aufgenommen", "these", "VORSCHLAG-SATZ-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN", {
        vorschlag: "ausgangssatz",
        herkunft: "meta-rekonstruktion",
      })),
      datei(argument({
        praemissen: ["THS-grundsatz@v1", "THS-praemisse@v1", "THS-privat-raw@v1", "THS-privat-geprueft@v1"],
        folgerung: "THS-privat-verworfen@v1",
        befunde: ["PRF-gueltig", "PRF-extrakt", "PRF-offen-lesart"],
        einwaende: ["EIN-stahl", "EIN-privat"],
      })),
      datei(einwand({
        id: "EIN-privat",
        status: "raw",
        steelman: "EINWAND-RAW-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN",
        ziel: "ARG-gang@v1",
      })),
      datei(befund({
        id: "PRF-extrakt",
        pruefart: "extraktion",
        ergebnis: "offen",
        reproduzierbar: false,
        ziel: "ARG-gang@v1",
        z3: undefined,
        protokoll: {
          dienst: "thesen",
          prompt_version: 1,
          modell: "gemini-2.5-pro",
          tokens_eingabe: 10,
          tokens_ausgabe: 10,
          tokens_quelle: "schaetzung",
          aufrufe: 1,
          angenommen: [],
          verworfen: [{ grund: "schema", hinweis: "INTERNES-PROTOKOLL-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN" }],
          budget_max_aufrufe: 2,
          budget_max_tokens: 8000,
          budget_erreicht: false,
        },
      })),
      datei(befund({
        id: "PRF-offen-lesart",
        ergebnis: "offen",
        ziel: "ARG-gang@v1",
        z3: {
          lesart: "unbestaetigt",
          rechnung: "gueltig-relativ-zu-praemissen",
          hinweis: "UNBESTAETIGTE-LESART-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN",
          notation: "aussagenlogik",
          formeln: { praemissen: ["P"], folgerung: "Q" },
        },
      })),
      datei(quelle({
        id: "QLL-startliste",
        status: "geprueft",
        stelle: null,
        geprueft_von: null,
        doi: undefined,
        isbn: undefined,
        nachweis: "STARTLISTE-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN",
        titel: "Resonanz",
      })),
      datei(quelle({
        id: "QLL-ohne-stelle",
        status: "aufgenommen",
        stelle: { angabe: "S. 1", bestaetigt_von: null },
        geprueft_von: "Markus Oehring",
        nachweis: "OHNE-STELLE-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN",
      })),
      datei({
        kind: "definition",
        ...spur("DEF-oeffentlich", "aufgenommen"),
        begriff: "resonanz",
        definitionsart: "abgrenzend",
        definiens: "Eine aufgenommene Definition bleibt im öffentlichen Gang sichtbar.",
        verwendete_termini: ["DEF-privat@v1"],
      } satisfies DefinitionRecord),
      datei({
        kind: "definition",
        ...spur("DEF-privat", "raw"),
        begriff: "echo",
        definitionsart: "nominal",
        definiens: "DEF-RAW-MARKER-DARF-DAS-REPO-NICHT-VERLASSEN und bleibt privat.",
        verwendete_termini: [],
      } satisfies DefinitionRecord),
    ];
    // voll() legt das Argument schon an. Die Fassung mit den hängenden
    // Referenzen ersetzt sie, sonst stünde dieselbe ID zweimal im Export.
    const erstes = dateien.findIndex(d => d.rec.id === "ARG-gang");
    const bereinigtDateien = dateien.filter((_, i) => i !== erstes);

    const { dokument, bereinigt } = oeffentlicherExport(bereinigtDateien);
    const json = exportJson(dokument);
    const arg = dokument.argumente.find(a => a.id === "ARG-gang@v1");

    expect(arg?.praemissen).toEqual(["THS-grundsatz@v1", "THS-praemisse@v1"]);
    expect(arg?.folgerung).toBeNull();
    expect(arg?.befunde).toEqual(["PRF-gueltig"]);
    expect(arg?.einwaende).toEqual(["EIN-stahl"]);
    expect(dokument.quellen.map(q => q.id)).toEqual(["QLL-beleg"]);
    expect(dokument.befunde.map(b => b.id)).toEqual(["PRF-gueltig"]);
    expect(dokument.definitionen[0]?.verwendete_termini).toEqual([]);
    expect(bereinigt.map(b => b.ref).sort()).toEqual([
      "DEF-privat@v1",
      "EIN-privat",
      "PRF-extrakt",
      "PRF-offen-lesart",
      "THS-privat-geprueft@v1",
      "THS-privat-raw@v1",
      "THS-privat-verworfen@v1",
    ]);

    for (const marker of [
      "RAW-SATZ-MARKER",
      "GEPRUEFT-SATZ-MARKER",
      "VERWORFEN-SATZ-MARKER",
      "VORSCHLAG-SATZ-MARKER",
      "EINWAND-RAW-MARKER",
      "INTERNES-PROTOKOLL-MARKER",
      "UNBESTAETIGTE-LESART-MARKER",
      "STARTLISTE-MARKER",
      "OHNE-STELLE-MARKER",
      "DEF-RAW-MARKER",
      "THS-privat-raw",
      "THS-privat-geprueft",
      "THS-privat-verworfen",
      "PRF-extrakt",
      "PRF-offen-lesart",
      "QLL-startliste",
      "QLL-ohne-stelle",
      "EIN-privat",
      "DEF-privat",
      "gemini-2.5-pro",
      "extraktion",
      "protokoll",
      "bewiesen",
    ]) {
      expect(json, marker).not.toContain(marker);
    }
    expect(json).not.toMatch(/"status": "raw"/);
    expect(json).not.toMatch(/"status": "geprueft"/);
    expect(json).not.toMatch(/"status": "verworfen"/);
    expect(findeLeaks(json, bereinigtDateien)).toEqual([]);
  });

  it("nimmt einen Nicht-Extraktions-Befund auf und eine bestätigte Konsistenz", () => {
    const treue = befund({
      id: "PRF-treue",
      pruefart: "zitat-treue",
      ergebnis: "gueltig-relativ",
      werkzeug: "metawerk-apparat",
      ziel: "THS-praemisse@v1",
      z3: undefined,
    });
    const konsistenz = befund({
      id: "PRF-konsistenz",
      pruefart: "grundsatz-konsistenz",
      ergebnis: "nicht-gueltig",
      ziel: "THS-grundsatz@v1",
      z3: {
        lesart: "bestaetigt",
        rechnung: "nicht-gueltig",
        hinweis: "Die Grundsatzmenge ist gemeinsam unerfüllbar.",
        notation: "aussagenlogik",
        formeln: { praemissen: [], folgerung: "" },
        beteiligte: ["THS-grundsatz@v1", "THS-privat-raw@v1"],
      },
    });
    const dateien = [...voll(), datei(treue), datei(konsistenz)];
    const { dokument } = oeffentlicherExport(dateien);
    const ids = dokument.befunde.map(b => b.id).sort();
    expect(ids).toEqual(["PRF-gueltig", "PRF-konsistenz", "PRF-treue"]);
    const zitat = dokument.befunde.find(b => b.id === "PRF-treue");
    expect(zitat?.kennzeichnung).toBeUndefined();
    expect(zitat?.rahmen).toBeUndefined();
    const k = dokument.befunde.find(b => b.id === "PRF-konsistenz");
    expect(k?.rahmen).toBe(KENNZEICHNUNG_GUELTIG);
    expect(k?.kennzeichnung).toBe("nicht gültig");
    expect(k?.z3?.beteiligte).toEqual(["THS-grundsatz@v1"]);
  });
});

describe("dry-run schreibt keine Datei", () => {
  it("legt am Ziel nichts an und überschreibt eine bestehende Datei nicht", () => {
    const json = exportJson(oeffentlicherExport(voll()).dokument);
    const ziel = path.join(os.tmpdir(), `apparat-export-${process.pid}-${Date.now()}.json`);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(schreibeExport(ziel, json, true)).toBe("dry-run");
    expect(fs.existsSync(ziel)).toBe(false);
    expect(schreibeExport(ziel, json, false)).toBe("geschrieben");
    const vorher = fs.statSync(ziel).mtimeMs;
    expect(schreibeExport(ziel, json, true)).toBe("dry-run");
    expect(fs.statSync(ziel).mtimeMs).toBe(vorher);
    expect(fs.readFileSync(ziel, "utf8")).toBe(json);
    fs.unlinkSync(ziel);
  });
});

// Hier stand „Pilot bleibt privat" mit `anzahl === 0` und der Behauptung, jede
// Apparat-Datei sei `raw`. Das war der Stand vom 18.12.2026, nicht die Regel:
// am 26.12.2026 wurden 14 Thesen auf `aufgenommen` gesetzt, und der Testsatz
// wurde rot, obwohl genau das der vorgesehene Vorgang ist. Dieselbe Sorte Fehler
// wie der Pilot-Test in #228. Geprüft wird jetzt, was gilt: im Export steht nur
// Aufgenommenes, und die committete Datei ist der deterministische Export.
function dokumentFuerCli(): { anzahl: number } {
  const b = loadApparat();
  return oeffentlicherExport(b.dateien).dokument;
}

describe("Öffentlicher Export trägt nur Aufgenommenes", () => {
  const bestand = loadApparat();
  const { dokument, bereinigt } = oeffentlicherExport(bestand.dateien);
  const json = exportJson(dokument);
  const datei = path.join(ROOT, EXPORT_REL);

  it("jeder Eintrag ist aufgenommen — und keiner, der es nicht ist, steht drin", () => {
    expect(bestand.dateien.length).toBeGreaterThan(0);

    // Bereinigt wird nur, was nicht öffentlich ist. Stand 26.12.2026 sind das
    // die sechs `QLL-werk-*` der Pilot-Thesen: die Werkstellen sind unbestätigt
    // (`stelle.bestaetigt_von: null`, Entscheidung E8), die Thesen stehen also
    // ohne ihren Beleg draußen. Das ist gewollt — ein unbestätigter Beleg wäre
    // eine behauptete Bestätigung —, aber es ist eine Lücke, die ein Mensch
    // schließt (`apparat review QLL-… --stelle`). Hier wird nicht die Anzahl
    // festgeschrieben, sondern dass nie eine öffentliche Referenz wegfällt.
    const oeffentlicheIds = new Set(
      bestand.dateien.filter(d => d.rec.status === "aufgenommen").map(d => d.rec.id)
    );
    const imExport = new Set(
      (Object.values(JSON.parse(json) as Record<string, unknown>).filter(Array.isArray).flat() as {
        id: string;
      }[]).map(e => e.id.split("@")[0])
    );
    for (const b of bereinigt) {
      const drin = oeffentlicheIds.has(b.ref) && imExport.has(b.ref);
      expect(drin, `${b.ref} ist öffentlich und darf nicht bereinigt werden`).toBe(false);
    }

    const gelesen = JSON.parse(json) as Record<string, unknown>;
    const eintraege = Object.values(gelesen).filter(Array.isArray).flat() as { id: string; status: string }[];
    expect(eintraege.length).toBe(dokument.anzahl);

    // Die Regel, in beide Richtungen: was draußen steht, ist aufgenommen …
    const aufgenommeneIds = new Set(
      bestand.dateien.filter(d => d.rec.status === "aufgenommen").map(d => d.rec.id)
    );
    for (const e of eintraege) {
      expect(e.status, `${e.id} steht im Export`).toBe("aufgenommen");
      expect(aufgenommeneIds, `${e.id} muss eine aufgenommene Datei haben`).toContain(
        e.id.split("@")[0]
      );
    }
    // … und kein Text eines nicht aufgenommenen Objekts sickert durch.
    expect(findeLeaks(json, bestand.dateien)).toEqual([]);
    expect(fs.readFileSync(datei, "utf8")).toBe(json);
    expect(pruefeVeroeffentlichung(bestand.dateien, json)).toEqual([]);
  });

  it("schlägt an, wenn das Artefakt einen fremden Status trägt", () => {
    const gift = json.replace(
      '"offen": []',
      '"offen": [{"id":"OPP-gift","status":"raw","frage":"GEHEIM-FRAGE-MARKER-DARF-NICHT-STEHEN?"}], "befunde": [{"id":"PRF-intern","status":"aufgenommen","pruefart":"extraktion","protokoll":{"dienst":"thesen"}}]'
    );
    const probleme = pruefeVeroeffentlichung(bestand.dateien, gift);
    expect(probleme.some(p => p.regel === "leak")).toBe(true);
    expect(probleme.some(p => p.regel === "veroeffentlichung")).toBe(true);
    expect(probleme.map(p => p.detail).join("\n")).toMatch(/raw/);
    expect(probleme.map(p => p.detail).join("\n")).toMatch(/Extraktionsprotokoll/);
  });
});

describe("CLI export --dry-run", () => {
  it("prüft den Bestand, schreibt die Datei nicht an", () => {
    const datei = path.join(ROOT, EXPORT_REL);
    const vorher = fs.readFileSync(datei, "utf8");
    const mtime = fs.statSync(datei).mtimeMs;
    const out = execFileSync("pnpm", ["exec", "tsx", "scripts/metawerk/cli.ts", "apparat", "export", "--dry-run"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 60000,
    });
    // Die Zahl kommt aus der Rechnung, nicht aus dem Testtext — sonst altert sie.
    expect(out).toContain(`${dokumentFuerCli().anzahl} Einträge`);
    expect(out).toMatch(/nichts geschrieben/);
    expect(fs.readFileSync(datei, "utf8")).toBe(vorher);
    expect(fs.statSync(datei).mtimeMs).toBe(mtime);
  });
});
