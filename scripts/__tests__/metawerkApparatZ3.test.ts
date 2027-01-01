/**
 * Z3 auf den Fehler-Fixtures. Echter Solver, kein Modell.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { istKripkeGegenmodell, parseFormel } from "../metawerk/apparat/logik";
import { loadApparat } from "../metawerk/apparat/store";
import {
  ID_RE,
  doppelteBefunde,
  hashText,
  renderArgument,
  renderBefund,
  trenneVorhandene,
  type ApparatDatei,
  type ArgumentRecord,
  type BefundRecord,
  type TheseRecord,
} from "../metawerk/apparat/schema";
import {
  apparatKontextAusRepo,
  validateApparat,
  validateApparatBestand,
} from "../metawerk/apparat/validate";
import {
  pruefeAuftrag,
  z3Beenden,
  type PruefErgebnis,
} from "../metawerk/apparat/z3pruefung";

const FIX = path.join(__dirname, "fixtures/metawerk/apparat");
const JETZT = "2026-12-18T12:00:00.000Z";

afterAll(async () => {
  await z3Beenden();
});

async function lauf(name: string, jetzt = JETZT): Promise<PruefErgebnis> {
  const bestand = loadApparat(path.join(FIX, name));
  expect(bestand.probleme, bestand.probleme.map(p => p.detail).join("\n")).toEqual([]);
  return pruefeAuftrag({
    argumente: bestand.dateien.flatMap(d => (d.rec.kind === "argument" ? [d.rec as ArgumentRecord] : [])),
    thesen: bestand.dateien.flatMap(d => (d.rec.kind === "these" ? [d.rec as TheseRecord] : [])),
    jetzt,
    prinzipienVersion: 1,
  });
}

describe("Z3", () => {
  it("erkennt Modus Ponens als gültig relativ zu den Prämissen", async () => {
    const r = await lauf("z3-modus-ponens");
    expect(r.fehler).toEqual([]);
    expect(r.befunde).toHaveLength(1);
    const b = r.befunde[0]!;
    expect(b.pruefart).toBe("formale-gueltigkeit");
    expect(b.ergebnis).toBe("gueltig-relativ-zu-praemissen");
    expect(b.werkzeug).toBe("z3");
    expect(b.werkzeug_version).toMatch(/5\.5\.0/);
    expect(b.reproduzierbar).toBe(true);
    expect(b.eingabe_hash).toMatch(/^[0-9a-f]{16}$/);
    expect(b.z3?.lesart).toBe("bestaetigt");
    expect(b.z3?.rechnung).toBe("gueltig-relativ-zu-praemissen");
    expect(b.z3?.gegenmodell).toBeUndefined();
    expect(b.model).toBe("keines");
    expect(b.status).toBe("raw");

    const bestand = loadApparat(path.join(FIX, "z3-modus-ponens"));
    const arg = bestand.dateien[0]?.rec;
    if (!arg || arg.kind !== "argument") throw new Error("Fixture");
    const karteHash = hashText(arg.karte);
    const korrigiert: ArgumentRecord = {
      ...arg,
      content_hash: karteHash,
      audit_trail: [
        {
          event: "created",
          ts: JETZT,
          actor: "apparat-pilot",
          content_hash: karteHash,
          notiz: "Fixture",
        },
      ],
    };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-z3-"));
    fs.mkdirSync(path.join(dir, "argumente/ARG-modus-ponens"), { recursive: true });
    fs.writeFileSync(path.join(dir, "argumente/ARG-modus-ponens/v1.md"), renderArgument(korrigiert));
    fs.mkdirSync(path.join(dir, "befunde"), { recursive: true });
    fs.writeFileSync(path.join(dir, "befunde", `${b.id}.json`), renderBefund(b));
    const fehler = validateApparat({
      dir,
      kontext: {
        werkTexte: new Map(),
        begriffe: new Set(),
        korpus: new Set(),
        erkenntnisse: new Set(),
        spannungen: new Set(["epistemologische-wendung-rosa"]),
        metawerkResonanzen: new Set(),
      },
      prinzipienVersion: 1,
    }).filter(p => p.schwere === "fehler");
    expect(fehler.filter(p => p.id.startsWith("PRF-")).map(p => `${p.id} ${p.regel}: ${p.detail}`)).toEqual([]);
  }, 20000);

  it("erkennt die Bejahung des Nachsatzes und gibt das Gegenmodell", async () => {
    const r = await lauf("z3-bejahung-des-nachsatzes");
    expect(r.befunde).toHaveLength(1);
    const b = r.befunde[0]!;
    expect(b.ergebnis).toBe("nicht-gueltig");
    expect(b.z3?.rechnung).toBe("nicht-gueltig");
    expect(b.z3?.gegenmodell).toEqual({ art: "aussagenlogik", belegung: { P: false, Q: true } });
    expect(r.fehler.some(z => z.includes("nicht-gueltig"))).toBe(true);
  }, 20000);

  it("meldet eine inkonsistente Grundsatzmenge als Fehler", async () => {
    const r = await lauf("z3-inkonsistente-grundsaetze");
    expect(r.befunde).toHaveLength(1);
    const b = r.befunde[0]!;
    expect(b.pruefart).toBe("grundsatz-konsistenz");
    expect(b.ergebnis).toBe("nicht-gueltig");
    expect(b.z3?.lesart).toBe("bestaetigt");
    expect(b.z3?.gegenmodell).toBeUndefined();
    expect(b.z3?.beteiligte).toEqual(["THS-nicht-p@v1", "THS-p@v1"]);
    expect(r.fehler.some(z => z.includes("Grundsatzmenge"))).toBe(true);
    expect(r.werkzeugVersion).toMatch(/5\.5\.0/);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-z3-"));
    fs.mkdirSync(path.join(dir, "befunde"), { recursive: true });
    fs.writeFileSync(path.join(dir, "befunde", `${b.id}.json`), renderBefund(b));
    const schema = validateApparat({
      dir,
      kontext: {
        werkTexte: new Map(),
        begriffe: new Set(),
        korpus: new Set(),
        erkenntnisse: new Set(),
        spannungen: new Set(["epistemologische-wendung-rosa"]),
        metawerkResonanzen: new Set(),
      },
      prinzipienVersion: 1,
    }).filter(p => p.id.startsWith("PRF-") && p.regel !== "referenz" && p.schwere === "fehler");
    expect(schema.map(p => `${p.regel}: ${p.detail}`)).toEqual([]);
  }, 20000);

  it("zählt eine unbestätigte Lesart nicht als formalen Befund", async () => {
    const r = await lauf("z3-lesart-unbestaetigt");
    const b = r.befunde[0]!;
    expect(b.ergebnis).toBe("offen");
    expect(b.z3?.lesart).toBe("unbestaetigt");
    expect(b.z3?.rechnung).toBe("gueltig-relativ-zu-praemissen");
    expect(b.z3?.hinweis).toMatch(/unbestätigt/i);
    expect(r.fehler).toEqual([]);
  }, 20000);

  it("liefert für dieselbe Eingabe denselben Hash", async () => {
    const a = await lauf("z3-modus-ponens");
    const b = await lauf("z3-modus-ponens");
    expect(a.befunde[0]?.eingabe_hash).toBe(b.befunde[0]?.eingabe_hash);
    expect(a.befunde[0]?.id).toBe(b.befunde[0]?.id);
    const andere = await lauf("z3-lesart-unbestaetigt");
    expect(andere.befunde[0]?.eingabe_hash).not.toBe(a.befunde[0]?.eingabe_hash);
  }, 20000);

  it("findet für □P ⊢ P in K ein Gegenmodell", async () => {
    const r = await lauf("z3-modallogik-t");
    const b = r.befunde[0]!;
    expect(b.ergebnis).toBe("nicht-gueltig");
    expect(b.z3?.notation).toBe("modallogik");
    const modell = b.z3?.gegenmodell;
    expect(modell?.art).toBe("modallogik");
    if (modell?.art !== "modallogik") return;
    const box = parseFormel("□P", "modallogik");
    const p = parseFormel("P", "modallogik");
    if (!box.ok || !p.ok) throw new Error("Formel");
    expect(istKripkeGegenmodell([box.formel], p.formel, modell)).toBe(true);
    expect(modell.belegung.P?.[modell.auswertungswelt]).toBe(false);
  }, 20000);
});

/**
 * Die ID eines Befunds trägt den Zeitstempel des Laufs. Ein zweiter Lauf
 * rechnet dasselbe und bekäme eine neue ID: ohne diese Regel legte
 * `pruefen --schreiben` jeden Befund ein zweites Mal an (gemessen am
 * 01.01.2027: vier formalisierte Argumente, zwei davon schon mit Befund, das
 * Kommando wollte vier schreiben). Der Apparat kann nichts löschen.
 */
describe("Ein Befund je Prüfung", () => {
  const SPAETER = "2026-12-19T09:30:00.000Z";

  it("schreibt einen Befund nicht ein zweites Mal, auch unter neuer ID", async () => {
    const erster = (await lauf("z3-modus-ponens")).befunde;
    const zweiter = (await lauf("z3-modus-ponens", SPAETER)).befunde;
    expect(zweiter[0]?.id).not.toBe(erster[0]?.id);
    const { neu, vorhanden } = trenneVorhandene(zweiter, erster);
    expect(neu).toEqual([]);
    expect(vorhanden.map(v => v.bestehend.id)).toEqual([erster[0]!.id]);
  }, 20000);

  it("schreibt, was der Bestand noch nicht trägt", async () => {
    const bestand = (await lauf("z3-modus-ponens")).befunde;
    const andere = (await lauf("z3-bejahung-des-nachsatzes", SPAETER)).befunde;
    expect(trenneVorhandene(andere, bestand).neu).toEqual(andere);
    expect(trenneVorhandene(andere, []).neu).toEqual(andere);
  }, 20000);

  it("rechnet neu, wenn Eingabe oder Werkzeug sich ändern", async () => {
    const b = (await lauf("z3-modus-ponens")).befunde[0]!;
    const neuer = (await lauf("z3-modus-ponens", SPAETER)).befunde;
    expect(trenneVorhandene(neuer, [{ ...b, eingabe_hash: "0".repeat(16) }]).neu).toEqual(neuer);
    expect(trenneVorhandene(neuer, [{ ...b, werkzeug_version: "0.0.0" }]).neu).toEqual(neuer);
    expect(trenneVorhandene(neuer, [{ ...b, ziel: "ARG-anderes@v1" }]).neu).toEqual(neuer);
  }, 20000);

  it("zählt auch einen verworfenen Befund als vorhanden, ein Protokoll nicht", async () => {
    const b = (await lauf("z3-modus-ponens")).befunde[0]!;
    const neuer = (await lauf("z3-modus-ponens", SPAETER)).befunde;
    expect(trenneVorhandene(neuer, [{ ...b, status: "verworfen" }]).neu).toEqual([]);
    expect(trenneVorhandene(neuer, [{ ...b, pruefart: "extraktion" }]).neu).toEqual(neuer);
  }, 20000);

  it("gibt jedem Befund eine ID, die das ID-Format besteht, auch wenn der Schnitt auf einem Bindestrich endet", async () => {
    // „arg-konstitution-ohne-symmetrie-“ ist genau 32 Zeichen: Am 01.01.2027
    // schrieb das Kommando dafür eine ID mit „--“, die die Validierung abwies.
    const bestand = loadApparat(path.join(FIX, "z3-modus-ponens"));
    const argumente = bestand.dateien.flatMap(d =>
      d.rec.kind === "argument" ? [{ ...(d.rec as ArgumentRecord), id: "ARG-konstitution-ohne-symmetrie", version: 3 }] : []
    );
    const r = await pruefeAuftrag({ argumente, thesen: [], jetzt: JETZT, prinzipienVersion: 1 });
    expect(r.befunde.map(b => b.ziel)).toEqual(["ARG-konstitution-ohne-symmetrie@v3"]);
    expect(r.befunde[0]!.id).toMatch(ID_RE.befund);
    expect(r.befunde[0]!.id).not.toContain("--");
  }, 20000);

  it("meldet im Bestand den späteren von zwei gleichen Befunden, nicht den ersten", async () => {
    const a = (await lauf("z3-modus-ponens")).befunde[0]!;
    const b = (await lauf("z3-modus-ponens", SPAETER)).befunde[0]!;
    expect(doppelteBefunde([b, a])).toEqual([{ id: b.id, erster: a.id }]);
    expect(doppelteBefunde([a])).toEqual([]);
  }, 20000);

  it("lässt die Validierung einen doppelten Befund nicht durch", async () => {
    const a = (await lauf("z3-modus-ponens")).befunde[0]!;
    const b = (await lauf("z3-modus-ponens", SPAETER)).befunde[0]!;
    const datei = (r: BefundRecord): ApparatDatei => {
      const text = renderBefund(r);
      return {
        file: `/nirgends/befunde/${r.id}.json`,
        rel: `befunde/${r.id}.json`,
        text,
        fm: JSON.parse(text) as Record<string, unknown>,
        rec: r,
      };
    };
    const regeln = (recs: BefundRecord[]): string[] =>
      validateApparatBestand({ dateien: recs.map(datei), probleme: [] }, apparatKontextAusRepo(), 1)
        .filter(p => p.regel === "befund-doppelt")
        .map(p => `${p.schwere}:${p.id}`);
    expect(regeln([a, b])).toEqual([`fehler:${b.id}`]);
    expect(regeln([a])).toEqual([]);
  }, 20000);
});
