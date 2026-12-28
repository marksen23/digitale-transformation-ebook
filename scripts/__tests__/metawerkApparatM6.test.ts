/**
 * Begründungsgang M6: Abdeckung aller fünf Spannungen, Kohärenz
 * (Widerspruchskandidaten bleiben unentschieden) und Literatur-Startliste.
 * Kein Live-Modell. Fixtures sind deterministisch.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PHILOSOPHERS } from "../../client/src/data/philosophyMap";
import {
  abschnittFuerSpannung,
  abschnittNachId,
  bekannteAbschnitte,
  chunksFuerAbschnitt,
  ladeWerkChunks,
} from "../metawerk/apparat/abschnitt";
import { abdeckungsBericht } from "../metawerk/apparat/abdeckung";
import {
  baueKohaerenzBefund,
  heuristischeKandidaten,
  nurKuratiert,
  polaritaetsWiderspruch,
  pruefeKohaerenz,
} from "../metawerk/apparat/kohaerenz";
import { alleKeyWorks, literaturStartliste } from "../metawerk/apparat/literatur";
import {
  hashThese,
  renderBefund,
  versionsRef,
  type QuelleRecord,
  type TheseRecord,
} from "../metawerk/apparat/schema";
import { loadApparat, loadApparatPrinzipien } from "../metawerk/apparat/store";
import { validateApparat } from "../metawerk/apparat/validate";
import { loadRecords } from "../metawerk/lib/store";
import { loadSpec } from "../metawerk/lib/spec";

const ROOT = path.resolve(__dirname, "../..");
const JETZT = "2026-12-19T12:00:00.000Z";
const SPANNUNG = "antwortfaehigkeit-ohne-intentionalitaet";

function these( partial: Partial<TheseRecord> & Pick<TheseRecord, "id" | "satz">): TheseRecord {
  const zitat = partial.zitat ?? partial.satz;
  return {
    kind: "these",
    slug: partial.id.replace(/^THS-/, ""),
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: JETZT,
    herkunft: "werk-zitat",
    model: "keines",
    status: "raw",
    art: "these",
    spannungen: [SPANNUNG],
    anker: [],
    apparatprinzipien_version: 1,
    content_hash: hashThese(partial.satz, zitat),
    audit_trail: [{ event: "created", ts: JETZT, actor: "apparat-pilot", content_hash: hashThese(partial.satz, zitat) }],
    zitat,
    ...partial,
    satz: partial.satz,
    id: partial.id,
  };
}

function quelleLiteratur(partial: Partial<QuelleRecord> & Pick<QuelleRecord, "id" | "philosoph" | "titel" | "jahr">): QuelleRecord {
  return {
    kind: "quelle",
    vorlaeufig: true,
    ts: JETZT,
    herkunft: "meta-rekonstruktion",
    model: "keines",
    status: "raw",
    apparatprinzipien_version: 1,
    content_hash: "aaaaaaaaaaaaaaaa",
    audit_trail: [],
    anker: [],
    typ: "literatur",
    stelle: null,
    geprueft_von: null,
    nachweis: "Startliste",
    ...partial,
  };
}

/**
 * Zustand von content/metawerk im Arbeitsbaum. Der Dry-Run darf ihn nicht
 * ändern — gemessen wird die Wirkung des Laufs, nicht die Sauberkeit des
 * Baums. Vorher stand hier ein Vergleich gegen "": wer ein Metawerk-Objekt
 * anlegte und vor dem Commit testete, sah zwei rote Tests mit einer Meldung,
 * die auf die falsche Ursache zeigte (am 25.12.2026 an A1 passiert).
 */
function metawerkStatus(): string {
  return execFileSync("git", ["status", "--porcelain", "--", "content/metawerk"], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

describe("Abschnitte aller fünf Spannungen", () => {
  const werk = ladeWerkChunks(ROOT);
  const spec = loadSpec(ROOT);

  it("kennt fünf Abschnitte, je einen Default je Spannung", () => {
    expect(bekannteAbschnitte()).toHaveLength(5);
    expect(spec.spannungen.spannungen).toHaveLength(5);
    for (const s of spec.spannungen.spannungen) {
      const a = abschnittFuerSpannung(s.id);
      expect(a, s.id).not.toBeNull();
      expect(a!.spannung).toBe(s.id);
      const chunks = chunksFuerAbschnitt(werk, a!);
      expect(chunks.length).toBeGreaterThan(0);
    }
  });

  it("lässt den Pilot-Abschnitt unverändert", () => {
    const a = abschnittNachId("teil-v-1.3")!;
    expect(a.spannung).toBe("epistemologische-wendung-rosa");
    const ids = new Set(chunksFuerAbschnitt(werk, a).map(c => c.id));
    for (const id of ["567ba07a0bfc", "4a9c00c7f2bf", "68bec796a2be", "7639b78b292d", "9445a26ea0db"]) {
      expect(ids.has(id)).toBe(true);
    }
  });
});

describe("Abdeckungsbericht", () => {
  it("deckt alle fünf Spannungen ab und lässt den Pilot als raw stehen", () => {
    const spec = loadSpec(ROOT);
    const bericht = abdeckungsBericht({
      spannungen: spec.spannungen,
      bestimmungen: loadRecords().bestimmungen.map(b => b.rec),
      dateien: loadApparat().dateien,
    });
    expect(bericht.spannungen.map(s => s.nummer)).toEqual([1, 2, 3, 4, 5]);
    const rosa = bericht.spannungen.find(s => s.id === "epistemologische-wendung-rosa")!;
    expect(rosa.thesen.some(r => r.startsWith("THS-rosa-qualitaet-einer-beziehung@"))).toBe(true);
    expect(rosa.argumente.some(r => r.startsWith("ARG-vierfache-abgrenzung-rosa@"))).toBe(true);
    expect(rosa.literatur).toContain("QLL-rosa-resonanz-2016");
    expect(rosa.offen).toContain("OPP-gestaltung-und-unverfuegbarkeit");
    // Die Regel, nicht der Stand: Teil VII war hier als leer festgeschrieben und
    // machte den ersten Lauf rot, der dort Sätze fand.
    for (const s of bericht.spannungen) {
      expect(s.luecken.includes("keine These"), s.id).toBe(s.thesen.length === 0);
    }
    const ohneApparat = abdeckungsBericht({ spannungen: spec.spannungen, bestimmungen: [], dateien: [] });
    expect(ohneApparat.spannungen.every(s => s.luecken.includes("keine These"))).toBe(true);
    expect(bericht.spannungen.find(s => s.id === "relationale-ontologie-asymmetrie")!.bestimmungen.length).toBeGreaterThan(0);
  });
});

describe("Kohärenz: Heuristik und unentschiedene Befunde", () => {
  const theseA = these({
    id: "THS-maschine-antwortet-intentional",
    satz: "Die Maschine antwortet mit eigener Intentionalität in der Begegnung.",
  });
  const werk = [
    {
      id: "chunkgegen1",
      text: "Die Maschine antwortet ohne Intentionalität in der Begegnung. Das ist der ontologische Neologismus.",
    },
  ];

  it("erkennt einen Polaritätswechsel und ignoriert raw-Korpus", () => {
    expect(
      polaritaetsWiderspruch(
        "Die Maschine antwortet mit eigener Intentionalität in der Begegnung.",
        "Die Maschine antwortet ohne Intentionalität in der Begegnung."
      )
    ).toBe(true);

    const kandidaten = heuristischeKandidaten({
      thesen: [theseA],
      werk,
      korpus: [
        {
          id: "RAW-1",
          status: "raw",
          prompt: "Frage",
          response: "Die Maschine antwortet ohne Intentionalität in der Begegnung.",
        },
        {
          id: "PUB-1",
          status: "published",
          prompt: "Frage",
          response: "Die Maschine antwortet ohne Intentionalität in der Begegnung.",
        },
      ],
    });
    expect(kandidaten.some(k => k.art === "werk" && k.gegen === "chunkgegen1")).toBe(true);
    expect(kandidaten.some(k => k.gegen === "RAW-1")).toBe(false);
    expect(kandidaten.some(k => k.art === "korpus" && k.gegen === "PUB-1")).toBe(true);
    expect(nurKuratiert([
      { id: "RAW-1", status: "raw", prompt: "", response: "" },
      { id: "APP-1", status: "approved", prompt: "", response: "" },
    ]).map(e => e.id)).toEqual(["APP-1"]);
  });

  it("schreibt Kandidaten nur als raw, vorläufig, ergebnis offen", async () => {
    const ergebnis = await pruefeKohaerenz({
      thesen: [theseA],
      werk,
      korpus: [],
      jetzt: JETZT,
      prinzipienVersion: 1,
      live: false,
    });
    expect(ergebnis.kandidaten.length).toBeGreaterThan(0);
    for (const b of ergebnis.befunde) {
      expect(b.status).toBe("raw");
      expect(b.vorlaeufig).toBe(true);
      expect(b.ergebnis).toBe("offen");
      expect(b.pruefart).toBe("kohaerenz");
      expect(b.model).toBe("keines");
      expect(b.ziel).toBe(versionsRef(theseA.id, 1));
    }
    const nochmal = await pruefeKohaerenz({
      thesen: [theseA],
      werk,
      korpus: [],
      jetzt: JETZT,
      prinzipienVersion: 1,
      live: false,
    });
    expect(nochmal.eingabeHash).toBe(ergebnis.eingabeHash);
    expect(nochmal.kandidaten).toEqual(ergebnis.kandidaten);
  });

  it("protokolliert die Übereinstimmung zweier Richter, entscheidet aber nicht", async () => {
    const theseRef = versionsRef(theseA.id, 1);
    const antwort = JSON.stringify({
      kandidaten: [
        {
          these: theseRef,
          art: "werk",
          gegen: "chunkgegen1",
          these_satz: theseA.satz,
          gegen_satz: "Die Maschine antwortet ohne Intentionalität in der Begegnung.",
          hinweis: "Gegensatz",
        },
      ],
    });
    const ergebnis = await pruefeKohaerenz({
      thesen: [theseA],
      werk,
      korpus: [{ id: "RAW-9", status: "raw", prompt: "x", response: "Die Maschine antwortet ohne Intentionalität in der Begegnung." }],
      jetzt: JETZT,
      prinzipienVersion: 1,
      live: true,
      prompt: { version: 1, dienst: "apparat-kohaerenz", system: "Richter", user: "{{THESEN}}" },
      rufeGemini: async () => ({ text: antwort, model: "gemini-mock" }),
      rufeClaude: async () => ({ text: antwort, model: "claude-mock" }),
    });
    expect(ergebnis.protokoll.modus).toBe("live");
    expect(ergebnis.protokoll.gemini?.modell).toBe("gemini-mock");
    expect(ergebnis.protokoll.claude?.modell).toBe("claude-mock");
    expect(ergebnis.kandidaten.every(k => k.these === theseRef)).toBe(true);
    expect(ergebnis.befunde.every(b => b.ergebnis === "offen" && b.status === "raw")).toBe(true);
    expect(ergebnis.kandidaten.some(k => k.gegen === "RAW-9")).toBe(false);
  });

  it("weist einen Befund ab, der den Widerspruch selbst entscheidet", () => {
    const kandidat = {
      these: "THS-rosa-qualitaet-einer-beziehung@v1",
      art: "werk" as const,
      gegen: "567ba07a0bfc",
      these_satz: "Rosa versteht Resonanz als Qualität einer Beziehung zwischen Subjekt und Welt.",
      gegen_satz: "Resonanz ist nicht Eigenschaft einer Beziehung, sondern das Beziehungsgeschehen selbst.",
      hinweis: "Unentschieden.",
      uebereinstimmung: "heuristik" as const,
    };
    const befund = baueKohaerenzBefund({
      kandidat,
      jetzt: JETZT,
      prinzipienVersion: loadApparatPrinzipien(ROOT).version,
      eingabeHash: "0123456789abcdef",
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m6-"));
    fs.cpSync(path.join(ROOT, "content/metawerk/apparat"), dir, { recursive: true });
    fs.mkdirSync(path.join(dir, "befunde"), { recursive: true });
    fs.writeFileSync(path.join(dir, "befunde", `${befund.id}.json`), renderBefund(befund), "utf8");
    const ok = validateApparat({ dir });
    expect(ok.filter(p => p.schwere === "fehler").map(p => `${p.id} ${p.detail}`)).toEqual([]);

    const entschieden = { ...befund, ergebnis: "nicht-gueltig" };
    fs.writeFileSync(path.join(dir, "befunde", `${befund.id}.json`), renderBefund(entschieden), "utf8");
    const schlecht = validateApparat({ dir });
    expect(schlecht.some(p => /nicht automatisch entschieden/.test(p.detail))).toBe(true);
  });
});

describe("Literatur-Startliste", () => {
  it("gleicht alle keyWorks ab und erfindet keine Kennung", () => {
    const quellen = loadApparat().dateien.flatMap(d => (d.rec.kind === "quelle" ? [d.rec] : []));
    const bericht = literaturStartliste(quellen);
    expect(bericht.keyWorks).toBe(alleKeyWorks().length);
    expect(bericht.keyWorks).toBe(PHILOSOPHERS.reduce((n, p) => n + p.keyWorks.length, 0));
    const rosa = [...bericht.ungeprueft, ...bericht.geprueft, ...bericht.fehlend].find(
      e => e.philosoph === "rosa" && e.titel === "Resonanz" && e.jahr === 2016
    );
    expect(rosa?.stand).toBe("ungeprueft");
    expect(rosa?.quelle).toBe("QLL-rosa-resonanz-2016");
    expect(rosa?.hatKennung).toBe(false);
    expect(rosa?.hatStelle).toBe(false);
    expect(bericht.fehlend.length).toBe(bericht.keyWorks - 1);
    expect(bericht.geprueft).toEqual([]);
    const json = JSON.stringify(bericht);
    expect(json).not.toMatch(/10\.\d{4,9}\//);
    expect(json).not.toMatch(/"isbn"/);
  });

  it("zählt ein Werk erst als geprüft mit Kennung, Stelle und geprueft_von", () => {
    const roh = quelleLiteratur({
      id: "QLL-kant-kritik",
      philosoph: "kant",
      titel: "Kritik der reinen Vernunft",
      jahr: 1781,
    });
    const ohne = literaturStartliste([roh], PHILOSOPHERS.filter(p => p.id === "kant"));
    expect(ohne.ungeprueft).toHaveLength(1);

    const fertig = quelleLiteratur({
      id: "QLL-kant-kritik-bestaetigt",
      philosoph: "kant",
      titel: "Kritik der reinen Vernunft",
      jahr: 1781,
      status: "geprueft",
      doi: "10.1000/182",
      stelle: { angabe: "A 1", bestaetigt_von: "Markus Oehring" },
      geprueft_von: "Markus Oehring",
    });
    const mit = literaturStartliste([fertig], PHILOSOPHERS.filter(p => p.id === "kant"));
    expect(mit.geprueft.some(e => e.titel === "Kritik der reinen Vernunft")).toBe(true);
  });
});

describe("CLI dry-run ohne Schlüssel", () => {
  it("läuft für Abdeckung, Kohärenz und Literatur und lässt den Apparat unberührt", () => {
    const vorher = metawerkStatus();
    const env = {
      ...process.env,
      GEMINI_API_KEY: "",
      GEMINI_API_KEY_FALLBACK: "",
      GEMINI_API_KEYS: "",
      ANTHROPIC_API_KEY: "",
    };
    const abdeckung = execFileSync("pnpm", ["-s", "metawerk", "apparat", "abdeckung"], {
      cwd: ROOT,
      env,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(abdeckung).toMatch(/Abdeckung des Begründungsgangs — 5 Spannungen/);
    expect(abdeckung).toMatch(/epistemologische-wendung-rosa/);
    expect(abdeckung).toMatch(/antwortfaehigkeit-ohne-intentionalitaet/);

    const kohaerenz = execFileSync("pnpm", ["-s", "metawerk", "apparat", "kohaerenz", "--dry-run"], {
      cwd: ROOT,
      env,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(kohaerenz).toMatch(/Kohärenzprüfung/);
    expect(kohaerenz).toMatch(/unentschieden/);
    expect(kohaerenz).toMatch(/Modus: heuristik/);

    const literatur = execFileSync("pnpm", ["-s", "metawerk", "apparat", "literatur-check"], {
      cwd: ROOT,
      env,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(literatur).toMatch(/Literatur-Startliste/);
    expect(literatur).toMatch(/QLL-rosa-resonanz-2016/);
    expect(literatur).toMatch(/E8/);

    const extract = execFileSync(
      "pnpm",
      ["-s", "metawerk", "apparat", "thesen", "--spannung", "schattenlicht-weltfaltung", "--dry-run"],
      { cwd: ROOT, env, encoding: "utf8", timeout: 60000 }
    );
    expect(extract).toMatch(/Dry-Run/);
    expect(extract).toMatch(/teil-v-schattenlicht/);

    expect(metawerkStatus()).toBe(vorher);
  }, 180000);
});
