/**
 * Begründungsgang M4: menschliche Prüfung ohne Freigabe durch die Maschine.
 * Status an Ort und Stelle, Lesart und Grundsatz als neue Fassung, Stelle
 * als neue Quelle. Dry-Run schreibt nichts. Danach ist validate grün.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MASCHINEN_ACTOR, compareApparatRevision, hashText, hashThese, renderArgument, renderQuelle, renderThese, type ArgumentRecord, type FormelAngabe, type QuelleRecord, type TheseRecord } from "../metawerk/apparat/schema";
import { fuehreReview, type ReviewAktion } from "../metawerk/apparat/review";
import { loadApparat, loadApparatPrinzipien } from "../metawerk/apparat/store";
import { validateApparat } from "../metawerk/apparat/validate";

const ROOT = path.resolve(__dirname, "../..");
const TS = "2026-12-18T18:00:00.000Z";
const MENSCH = "Markus Oehring";
const SPANNUNG = "epistemologische-wendung-rosa";
const prinzipien = loadApparatPrinzipien(ROOT);

function leer(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m4-"));
}

function schreib(dir: string, rel: string, text: string): void {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function diese(id: string, extra: Partial<TheseRecord> = {}): TheseRecord {
  const satz = extra.satz ?? `Satz ${id}, vorläufig.`;
  const zitat = extra.zitat ?? "";
  const content_hash = hashThese(satz, zitat);
  return {
    kind: "these",
    id,
    slug: id.slice("THS-".length),
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: TS,
    herkunft: "human-redaktion",
    model: "keines",
    status: "raw",
    art: "these",
    spannungen: [SPANNUNG],
    anker: ["begriff:resonanz"],
    apparatprinzipien_version: prinzipien.version,
    content_hash,
    audit_trail: [{ event: "created", ts: TS, actor: MENSCH, content_hash, notiz: "Test" }],
    satz,
    zitat,
    ...extra,
  };
  rec.content_hash = hashThese(rec.satz, rec.zitat);
  if (rec.audit_trail?.[0]) rec.audit_trail[0].content_hash = rec.content_hash;
  return rec;
}

function argument(id: string, praemisse: string, folgerung: string): ArgumentRecord {
  const karte = "Die Prämisse wird als Grund gelesen, die Folgerung als das, was der Gang daraus macht. Ob das trägt, ist offen.";
  const content_hash = hashText(karte);
  return {
    kind: "argument",
    id,
    slug: id.slice("ARG-".length),
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: TS,
    herkunft: "meta-rekonstruktion",
    model: "keines",
    status: "raw",
    schlussform: "deduktiv",
    praemissen: [praemisse],
    folgerung,
    formalisierung: {
      notation: "argumentkarte",
      lesart: "Unbestätigte Lesart: die Prämisse trägt die Folgerung.",
      lesart_bestaetigt_von: null,
    },
    befunde: [],
    einwaende: [],
    spannungen: [SPANNUNG],
    anker: ["begriff:resonanz"],
    apparatprinzipien_version: prinzipien.version,
    content_hash,
    audit_trail: [{ event: "created", ts: TS, actor: MENSCH, content_hash, notiz: "Test" }],
    karte,
  };
}

function quelle(): QuelleRecord {
  const nachweis = "Hartmut Rosa, Resonanz (2016), Startliste. Keine bestätigte Stelle.";
  const content_hash = hashText(nachweis);
  return {
    kind: "quelle",
    id: "QLL-rosa-probe",
    vorlaeufig: true,
    ts: TS,
    herkunft: "meta-rekonstruktion",
    model: "keines",
    status: "raw",
    apparatprinzipien_version: prinzipien.version,
    content_hash,
    audit_trail: [{ event: "created", ts: TS, actor: MENSCH, content_hash, notiz: "Test" }],
    anker: [],
    typ: "literatur",
    philosoph: "rosa",
    titel: "Resonanz",
    jahr: 2016,
    stelle: null,
    geprueft_von: null,
    nachweis,
  };
}

function formel(): FormelAngabe {
  return {
    notation: "aussagenlogik",
    ausdruck: "P",
    lesart: "P ist der Satz, unbestätigt.",
    lesart_bestaetigt_von: null,
  };
}

function fehler(dir: string): string[] {
  return validateApparat({ dir }).filter(p => p.schwere === "fehler").map(p => `${p.id} ${p.regel}: ${p.detail}`);
}

function bestand(dir: string) {
  return fs.readdirSync(dir, { recursive: true }).map(String).sort();
}

function review(dir: string, ziel: string, aktion: ReviewAktion, actor: string | undefined, dryRun = false) {
  return fuehreReview({
    dir,
    ziel,
    aktion,
    actor,
    ts: TS,
    dryRun,
    pruefen: () => validateApparat({ dir }),
  });
}

describe("Statuswechsel", () => {
  it("geht von raw nach geprueft und lässt den Text stehen", () => {
    const dir = leer();
    const rec = diese("THS-status");
    const rel = "thesen/THS-status/v1.md";
    schreib(dir, rel, renderThese(rec));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    const erg = review(dir, "THS-status@v1", { typ: "status", to: "geprueft", notiz: "gelesen" }, MENSCH);
    expect(erg.geschrieben).toBe(true);
    const nachher = fs.readFileSync(path.join(dir, rel), "utf8");
    expect(compareApparatRevision("these", vorher, nachher)).toEqual([]);
    expect(nachher).toContain("status: geprueft");
    expect(nachher).toContain("actor: Markus Oehring");
    expect(fehler(dir)).toEqual([]);
  });

  it("springt nicht von raw nach aufgenommen", () => {
    const dir = leer();
    schreib(dir, "thesen/THS-sprung/v1.md", renderThese(diese("THS-sprung")));
    const vorher = bestand(dir);
    expect(() => review(dir, "THS-sprung@v1", { typ: "status", to: "aufgenommen" }, MENSCH)).toThrow(/nicht erlaubt/);
    expect(bestand(dir)).toEqual(vorher);
  });

  it("nimmt aufgenommen erst nach geprueft", () => {
    const dir = leer();
    const rel = "thesen/THS-frei/v1.md";
    schreib(dir, rel, renderThese(diese("THS-frei")));
    review(dir, "THS-frei@v1", { typ: "status", to: "geprueft" }, MENSCH);
    review(dir, "THS-frei@v1", { typ: "status", to: "aufgenommen" }, MENSCH);
    const text = fs.readFileSync(path.join(dir, rel), "utf8");
    expect(text).toContain("status: aufgenommen");
    expect(text).toContain("vorlaeufig: true");
    expect(fehler(dir)).toEqual([]);
  });

  it("weist Maschinen und einen leeren Actor ab und schreibt nichts", () => {
    const dir = leer();
    schreib(dir, "thesen/THS-maschine/v1.md", renderThese(diese("THS-maschine")));
    const vorher = fs.readFileSync(path.join(dir, "thesen/THS-maschine/v1.md"), "utf8");
    for (const actor of ["", "   ", ...MASCHINEN_ACTOR]) {
      expect(() => review(dir, "THS-maschine@v1", { typ: "status", to: "geprueft" }, actor)).toThrow();
    }
    expect(fs.readFileSync(path.join(dir, "thesen/THS-maschine/v1.md"), "utf8")).toBe(vorher);
  });

  it("schreibt im Dry-Run keine Datei", () => {
    const dir = leer();
    const rel = "thesen/THS-trocken/v1.md";
    schreib(dir, rel, renderThese(diese("THS-trocken")));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    const erg = review(dir, "THS-trocken@v1", { typ: "status", to: "geprueft" }, MENSCH, true);
    expect(erg.geschrieben).toBe(false);
    expect(erg.text).toMatch(/raw → geprueft/);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
  });

  it("nimmt einen Status zurück, der den Bestand ungültig machen würde", () => {
    const dir = leer();
    const rel = "quellen/QLL-rosa-probe.md";
    schreib(dir, rel, renderQuelle(quelle()));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    expect(() => review(dir, "QLL-rosa-probe", { typ: "status", to: "geprueft" }, MENSCH)).toThrow(/literatur/);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
  });
});

describe("Lesart, Stelle, Grundsatz", () => {
  it("bestätigt die Lesart eines Arguments als neue Fassung", () => {
    const dir = leer();
    schreib(dir, "thesen/THS-praemisse/v1.md", renderThese(diese("THS-praemisse")));
    schreib(dir, "thesen/THS-folge/v1.md", renderThese(diese("THS-folge", { art: "folgerung" })));
    const rel = "argumente/ARG-gang/v1.md";
    schreib(dir, rel, renderArgument(argument("ARG-gang", "THS-praemisse@v1", "THS-folge@v1")));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    review(dir, "ARG-gang@v1", { typ: "lesart" }, MENSCH);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
    const neu = fs.readFileSync(path.join(dir, "argumente/ARG-gang/v2.md"), "utf8");
    expect(neu).toContain("lesart_bestaetigt_von: Markus Oehring");
    expect(neu).toContain("vorgaenger: ARG-gang@v1");
    expect(neu).toContain("version: 2");
    expect(neu).toContain("status: raw");
    expect(fehler(dir)).toEqual([]);
  });

  it("bestätigt die Lesart einer Grundsatz-Formel als neue Fassung", () => {
    const dir = leer();
    const rec = diese("THS-formel", { art: "grundsatz", formel: formel() });
    const rel = "thesen/THS-formel/v1.md";
    schreib(dir, rel, renderThese(rec));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    review(dir, "THS-formel@v1", { typ: "lesart" }, MENSCH);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
    const neu = fs.readFileSync(path.join(dir, "thesen/THS-formel/v2.md"), "utf8");
    expect(neu).toContain("lesart_bestaetigt_von: Markus Oehring");
    expect(neu).toContain("art: grundsatz");
    expect(fehler(dir)).toEqual([]);
  });

  it("setzt einen Vorschlag als Grundsatz und lässt die Maschine das nicht tun", () => {
    const dir = leer();
    const satz = "Ein vorgeschlagener Ausgangssatz, noch kein Grundsatz.";
    const rec = diese("THS-vorschlag", {
      satz,
      art: "these",
      herkunft: "meta-rekonstruktion",
      model: "mock-modell",
      vorschlag: "ausgangssatz",
      content_hash: hashThese(satz, ""),
    });
    rec.audit_trail = [{ event: "created", ts: TS, actor: "metawerk-pipeline", content_hash: rec.content_hash, notiz: "Vorschlag" }];
    const rel = "thesen/THS-vorschlag/v1.md";
    schreib(dir, rel, renderThese(rec));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    expect(() => review(dir, "THS-vorschlag@v1", { typ: "grundsatz" }, "metawerk-pipeline")).toThrow(/metawerk-pipeline/);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
    review(dir, "THS-vorschlag@v1", { typ: "grundsatz" }, MENSCH);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
    const neu = fs.readFileSync(path.join(dir, "thesen/THS-vorschlag/v2.md"), "utf8");
    expect(neu).toContain("art: grundsatz");
    expect(neu).toContain("herkunft: human-redaktion");
    expect(neu).not.toContain("vorschlag:");
    expect(neu).toContain("status: raw");
    expect(fehler(dir)).toEqual([]);
  });

  it("bestätigt eine Literaturstelle als neue Quelle und lässt die alte stehen", () => {
    const dir = leer();
    const rel = "quellen/QLL-rosa-probe.md";
    schreib(dir, rel, renderQuelle(quelle()));
    const vorher = fs.readFileSync(path.join(dir, rel), "utf8");
    const liste = bestand(dir);
    review(dir, "QLL-rosa-probe", { typ: "stelle", angabe: "S. 12" }, MENSCH, true);
    expect(bestand(dir)).toEqual(liste);
    review(dir, "QLL-rosa-probe", { typ: "stelle", angabe: "S. 12" }, MENSCH);
    expect(fs.readFileSync(path.join(dir, rel), "utf8")).toBe(vorher);
    const neu = fs.readFileSync(path.join(dir, "quellen/QLL-rosa-probe-bestaetigt.md"), "utf8");
    expect(neu).toContain("bestaetigt_von: Markus Oehring");
    expect(neu).toContain("angabe: S. 12");
    expect(neu).toContain("status: raw");
    expect(fehler(dir)).toEqual([]);
  });

  it("lässt eine Maschinen-Kennung auch bei Lesart, Stelle und Grundsatz nicht schreiben", () => {
    const dir = leer();
    schreib(dir, "thesen/THS-praemisse/v1.md", renderThese(diese("THS-praemisse")));
    schreib(dir, "thesen/THS-folge/v1.md", renderThese(diese("THS-folge")));
    schreib(dir, "argumente/ARG-gang/v1.md", renderArgument(argument("ARG-gang", "THS-praemisse@v1", "THS-folge@v1")));
    schreib(dir, "quellen/QLL-rosa-probe.md", renderQuelle(quelle()));
    const vorher = bestand(dir);
    expect(() => review(dir, "ARG-gang@v1", { typ: "lesart" }, "apparat-pilot")).toThrow(/apparat-pilot/);
    expect(() => review(dir, "QLL-rosa-probe", { typ: "stelle", angabe: "S. 1" }, "system")).toThrow(/system/);
    expect(() => review(dir, "THS-praemisse@v1", { typ: "grundsatz" }, "")).toThrow(/actor/i);
    expect(bestand(dir)).toEqual(vorher);
  });
});

describe("Bestätigung bleibt menschlich", () => {
  it("weist eine Lesart zurück, die eine Maschine auf sich nimmt", () => {
    const dir = leer();
    const rec = argument("ARG-maschine", "THS-fehlt@v1", "THS-auch@v1");
    rec.formalisierung = {
      notation: "argumentkarte",
      lesart: "Eine Lesart.",
      lesart_bestaetigt_von: "metawerk-pipeline",
    };
    schreib(dir, "argumente/ARG-maschine/v1.md", renderArgument(rec));
    schreib(dir, "thesen/THS-fehlt/v1.md", renderThese(diese("THS-fehlt")));
    schreib(dir, "thesen/THS-auch/v1.md", renderThese(diese("THS-auch")));
    expect(validateApparat({ dir }).some(p => p.regel === "schema" && /kein Mensch|Name eines Menschen/.test(p.detail))).toBe(true);
  });
});
