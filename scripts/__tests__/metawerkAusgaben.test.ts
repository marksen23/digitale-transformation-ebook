/**
 * Ausgaben des Metawerks: der erklärte Werkstand (docs/metawerk-ausgaben.md).
 *
 * Geprüft werden die fünf Regeln des Plans — nie geändert, nur Geprüftes
 * gelistet, jede Referenz existiert, Kette lückenlos, je Thema eine Fassung —
 * und dass der Werkstand nur aus geprüften Fassungen gelesen wird.
 */
import { describe, expect, it } from "vitest";
import {
  ANLASS_MIN, VORWORT_KURZ, ausgabeId, ausgabeKatalog, compareRevision, hashAusgabe, hashBestimmung, hashImpuls, impulsId,
  parseBestimmungRef, parseRecord, renderAusgabe, validateAusgabe, validateAusgabenKette, werkstand,
  type AusgabeRecord, type BestimmungRecord, type ImpulsRecord, type ResonanzRecord, type Status,
} from "../metawerk/lib/schema";

const TS = "2026-12-12T10:00:00.000Z";
const VORWORT = "Dies ist das Vorwort. ".repeat(30); // über VORWORT_KURZ
const ANLASS = "Drei Spannungen sind durch geprüfte Bestimmungen abgedeckt; der Stand ist lesbar.";

function best(slug: string, version: number, status: Status): BestimmungRecord {
  return {
    art: "bestimmung", id: `BST-${slug}`, slug, version, vorgaenger: version > 1 ? `BST-${slug}@v${version - 1}` : null,
    vorlaeufig: true, ts: TS, herkunft: "meta-verarbeitung", model: "test", status, thema: slug,
    spannungen: ["a"], anker: [], grundlage: [], offene_fragen: [], content_hash: hashBestimmung("T", "V", "X"),
    schutzwall: { formprinzipien_version: 1, spannungen_version: 1, prompt_version: 1, versuche: 1, befunde: [] },
    audit_trail: [{ event: "created", ts: TS, actor: "metawerk-pipeline", content_hash: "x" }],
    titel: "T", vorbemerkung: "V", text: "X",
  };
}
function res(id: string, status: Status, impuls_id = "IMP-20261204-AAAAAA"): ResonanzRecord {
  return {
    art: "resonanz", id, ts: TS, impuls_id, herkunft: "human-made-resonanz", model: "test", status,
    spannungen: ["a"], anker: [], offene_fragen: [], content_hash: "x",
    schutzwall: { formprinzipien_version: 1, spannungen_version: 1, prompt_version: 1, versuche: 1, befunde: [] },
    audit_trail: [{ event: "created", ts: TS, actor: "metawerk-pipeline", content_hash: "x" }],
    impuls_text: "I", vorbemerkung: "V", text: "X",
  };
}
function imp(text = "Frage?"): ImpulsRecord {
  return { art: "impuls", id: impulsId(TS, text), ts: TS, impuls_art: "frage", herkunft: "human-impuls", eingereicht_von: "Test", content_hash: hashImpuls(text), text };
}

const KAT_RECS = {
  impulse: [imp("Frage A?"), imp("Frage B?")],
  resonanzen: [res("RST-20261204-111111", "geprueft", impulsId(TS, "Frage A?")), res("RST-20261204-222222", "raw", impulsId(TS, "Frage B?"))],
  bestimmungen: [best("alpha", 1, "aufgenommen"), best("beta", 1, "geprueft"), best("beta", 2, "raw"), best("gamma", 1, "raw")],
};
const KAT = ausgabeKatalog(KAT_RECS);

function ausgabe(over: Partial<AusgabeRecord> = {}): AusgabeRecord {
  const titel = over.titel ?? "Zur ersten Ausgabe";
  const anlass = over.anlass ?? ANLASS;
  const vorwort = over.vorwort ?? VORWORT;
  const content_hash = over.content_hash ?? hashAusgabe(titel, anlass, vorwort);
  return {
    art: "ausgabe", id: "MWA-A1", nummer: 1, ts: TS, herkunft: "human-redaktion", actor: "Markus", vorgaenger: null,
    anlass, bestimmungen: ["BST-alpha@v1", "BST-beta@v1"], resonanzen: ["RST-20261204-111111"],
    impulse: [impulsId(TS, "Frage A?")], grundlage_korpus: { commit: "9796526", kuratiert: 243 },
    content_hash, audit_trail: [{ event: "created", ts: TS, actor: over.actor ?? "Markus", content_hash }],
    titel, vorwort, ...over,
  };
}
const fehler = (r: AusgabeRecord) => validateAusgabe(r, KAT).filter(p => p.schwere === "fehler");
const regeln = (r: AusgabeRecord) => fehler(r).map(p => p.regel);

describe("Werkstand: was eine Ausgabe listen kann", () => {
  it("nimmt je Thema die jüngste geprüfte Fassung, nicht die jüngste", () => {
    const w = werkstand(KAT_RECS.bestimmungen, KAT_RECS.resonanzen);
    expect(w.bestimmungen).toEqual(["BST-alpha@v1", "BST-beta@v1"]); // beta@v2 ist raw
  });
  it("nennt Themen ohne geprüfte Fassung, statt sie zu verschweigen", () => {
    expect(werkstand(KAT_RECS.bestimmungen, KAT_RECS.resonanzen).offeneThemen).toEqual(["gamma"]);
  });
  it("listet nur geprüfte Resonanzen und deren Impulse, ohne Dubletten", () => {
    const doppelt = [res("RST-1", "geprueft", "IMP-X"), res("RST-2", "aufgenommen", "IMP-X"), res("RST-3", "raw", "IMP-Y")];
    const w = werkstand([], doppelt);
    expect(w.resonanzen).toEqual(["RST-1", "RST-2"]);
    expect(w.impulse).toEqual(["IMP-X"]);
  });
});

describe("Ausgabe: Schema und Kette", () => {
  it("der vorbefüllte Werkstand ist eine gültige Ausgabe", () => {
    expect(validateAusgabe(ausgabe(), KAT)).toEqual([]);
  });
  it("id folgt der Nummer, Datei und Nummer müssen übereinstimmen", () => {
    expect(regeln(ausgabe({ id: "MWA-A7" }))).toContain("schema");
    expect(validateAusgabe(ausgabe(), KAT, 2).map(p => p.regel)).toContain("schema");
    expect(validateAusgabe(ausgabe(), KAT, 1)).toEqual([]);
  });
  it("A1 hat keinen Vorgänger, A(N) genau A(N−1)", () => {
    expect(regeln(ausgabe({ vorgaenger: "MWA-A0" }))).toContain("kette");
    expect(regeln(ausgabe({ id: "MWA-A2", nummer: 2, vorgaenger: null }))).toContain("kette");
    expect(fehler(ausgabe({ id: "MWA-A2", nummer: 2, vorgaenger: ausgabeId(1) }))).toEqual([]);
  });
  it("die Kette ist lückenlos", () => {
    expect(validateAusgabenKette([1, 2, 3])).toEqual([]);
    expect(validateAusgabenKette([1, 3]).map(p => p.regel)).toEqual(["kette"]);
    expect(validateAusgabenKette([2]).map(p => p.regel)).toEqual(["kette"]);
  });
});

describe("Ausgabe: ein Autoren-Akt mit Grund", () => {
  it("braucht einen menschlichen actor", () => {
    for (const a of ["metawerk-pipeline", "corpus-guardian-bot", "system", "metawerk-agent"]) {
      expect(regeln(ausgabe({ actor: a }))).toContain("herkunft");
    }
  });
  it("trägt herkunft human-redaktion, nicht meta-verarbeitung", () => {
    expect(regeln(ausgabe({ herkunft: "meta-verarbeitung" }))).toContain("herkunft");
  });
  it("ohne Anlass ist sie Buchhaltung", () => {
    expect(regeln(ausgabe({ anlass: "A1" }))).toContain("anlass");
    expect("x".repeat(ANLASS_MIN).length).toBe(ANLASS_MIN);
  });
  it("ohne Vorwort ist sie ungültig, mit kurzem nur gewarnt", () => {
    expect(regeln(ausgabe({ vorwort: "" }))).toContain("vorwort");
    const kurz = validateAusgabe(ausgabe({ vorwort: "Kurz." }), KAT);
    expect(kurz.filter(p => p.schwere === "fehler")).toEqual([]);
    expect(kurz.map(p => `${p.regel}:${p.schwere}`)).toContain("vorwort:warnung");
    expect(VORWORT.trim().length).toBeGreaterThan(VORWORT_KURZ);
  });
  it("der Anlass steckt im content_hash: Umschreiben fällt auf", () => {
    const a = ausgabe();
    expect(regeln({ ...a, anlass: `${ANLASS} Doch etwas anderes.` })).toContain("hash");
  });
  it("braucht den Korpus-Abdruck, sonst ist die Differenz nicht deutbar", () => {
    expect(regeln(ausgabe({ grundlage_korpus: { commit: "", kuratiert: 243 } }))).toContain("grundlage");
    expect(regeln(ausgabe({ grundlage_korpus: { commit: "9796526", kuratiert: -1 } }))).toContain("grundlage");
  });
});

describe("Ausgabe: was gelistet werden darf", () => {
  it("nur geprueft/aufgenommen — wie PUBLISH_STATUSES der Seite", () => {
    expect(regeln(ausgabe({ bestimmungen: ["BST-beta@v2"] }))).toContain("nur-geprueft");
    expect(regeln(ausgabe({ resonanzen: ["RST-20261204-222222"] }))).toContain("nur-geprueft");
  });
  it("jede Referenz muss existieren", () => {
    expect(regeln(ausgabe({ bestimmungen: ["BST-alpha@v9"] }))).toContain("werkstand");
    expect(regeln(ausgabe({ resonanzen: ["RST-20261204-999999"] }))).toContain("werkstand");
    expect(regeln(ausgabe({ impulse: ["IMP-20261204-999999"] }))).toContain("werkstand");
  });
  it("Fassungs-Referenzen haben ein Format", () => {
    expect(parseBestimmungRef("BST-alpha@v3")).toEqual({ id: "BST-alpha", slug: "alpha", version: 3 });
    expect(parseBestimmungRef("BST-alpha")).toBeNull();
    expect(regeln(ausgabe({ bestimmungen: ["BST-alpha"] }))).toContain("werkstand");
  });
  it("von jedem Thema genau eine Fassung", () => {
    const k = ausgabeKatalog({ ...KAT_RECS, bestimmungen: [...KAT_RECS.bestimmungen, best("beta", 2, "geprueft")] });
    const p = validateAusgabe(ausgabe({ bestimmungen: ["BST-beta@v1", "BST-beta@v2"] }), k);
    expect(p.filter(x => x.schwere === "fehler").map(x => x.detail).join(" ")).toContain("zwei Fassungen desselben Themas");
  });
  it("mindestens eine Bestimmung, keine Dubletten", () => {
    expect(regeln(ausgabe({ bestimmungen: [] }))).toContain("werkstand");
    expect(regeln(ausgabe({ bestimmungen: ["BST-alpha@v1", "BST-alpha@v1"] }))).toContain("werkstand");
  });
});

describe("Ausgabe: wird nie geändert", () => {
  it("der audit_trail trägt nur das created-Event", () => {
    const a = ausgabe();
    const p = validateAusgabe({ ...a, audit_trail: [...a.audit_trail, { event: "hinweis", ts: TS, actor: "metawerk-pipeline", notiz: "x" }] }, KAT);
    expect(p.map(x => x.regel)).toContain("unveraendert");
  });
  it("created trägt denselben Menschen und denselben Hash", () => {
    const a = ausgabe();
    expect(regeln({ ...a, audit_trail: [{ event: "created", ts: TS, actor: "jemand anderes", content_hash: a.content_hash }] })).toContain("audit");
    expect(regeln({ ...a, audit_trail: [{ event: "created", ts: TS, actor: "Markus", content_hash: "abc" }] })).toContain("audit");
  });
  it("compareRevision lässt an einer bestehenden Ausgabe nichts zu", () => {
    const md = renderAusgabe(ausgabe());
    expect(compareRevision("ausgabe", md, md)).toEqual([]);
    const geaendert = md.replace("Dies ist das Vorwort.", "Dies war das Vorwort.");
    expect(compareRevision("ausgabe", md, geaendert).join(" ")).toContain("A(N+1)");
    // Auch der Status-Weg ist keiner: eine Ausgabe hat keinen Status.
    expect(compareRevision("ausgabe", md, md.replace("actor: Markus", "actor: Jemand")).length).toBe(1);
  });
  it("Render und Parse sind umkehrbar (Titel und Vorwort aus dem Body)", () => {
    const a = ausgabe();
    const back = parseRecord("ausgabe", renderAusgabe(a)) as AusgabeRecord;
    expect(back.titel).toBe(a.titel);
    expect(back.vorwort).toBe(a.vorwort.trim());
    expect(back.bestimmungen).toEqual(a.bestimmungen);
    expect(back.grundlage_korpus).toEqual(a.grundlage_korpus);
    expect(validateAusgabe({ ...back, art: "ausgabe" }, KAT)).toEqual([]);
  });
});

describe("Die Regel erreicht die Datei", () => {
  it("der Basis-Vergleich kennt den Ausgaben-Pfad", async () => {
    const { artForFile } = await import("../metawerk/lib/validate");
    expect(artForFile("content/metawerk/ausgaben/A1.md")).toBe("ausgabe");
    expect(artForFile("content/metawerk/impulse/IMP-20261204-205BDF.md")).toBe("impuls");
    expect(artForFile("content/metawerk/bestimmungen/x/v1.md")).toBe("bestimmung");
    expect(artForFile("docs/metawerk.md")).toBeNull();
  });
});
