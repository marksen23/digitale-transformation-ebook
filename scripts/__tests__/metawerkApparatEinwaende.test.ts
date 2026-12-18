/**
 * Begründungsgang M4, Zweitstimme S5: kein echtes Modell.
 * Der Mock schreibt EIN-… mit status raw und vorlaeufig true,
 * hält den Budget-Deckel und lässt validate grün.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leseBudget } from "../metawerk/apparat/budget";
import { fuehreEinwaende } from "../metawerk/apparat/einwaende";
import { hashText, hashThese, renderArgument, renderThese, type ArgumentRecord, type TheseRecord } from "../metawerk/apparat/schema";
import { loadApparat, loadApparatPrinzipien } from "../metawerk/apparat/store";
import { validateApparat } from "../metawerk/apparat/validate";
import { parsePromptTemplate } from "../metawerk/lib/spec";

const ROOT = path.resolve(__dirname, "../..");
const TS = "2026-12-18T18:30:00.000Z";
const SPANNUNG = "epistemologische-wendung-rosa";
const prinzipien = loadApparatPrinzipien(ROOT);
const prompt = parsePromptTemplate(
  fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat/einwaende-kritik.md"), "utf8")
);

const STEELMAN =
  "Der Schluss nennt ein damit, das die Prämissen nicht tragen. Die versteckte Prämisse ist, dass die Abgrenzung schon die Folgerung sei. Der Ausdruck verschiebt den Begriff. Ein Strohmann wäre, dem Gegner die Gegenthese in den Mund zu legen.";

function leer(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "apparat-s5-"));
}

function schreib(dir: string, rel: string, text: string): void {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function these(id: string): string {
  const satz = `Satz ${id}, vorläufig.`;
  const content_hash = hashThese(satz, "");
  const rec: TheseRecord = {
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
    audit_trail: [{ event: "created", ts: TS, actor: "Markus Oehring", content_hash, notiz: "Test" }],
    satz,
    zitat: "",
  };
  return renderThese(rec);
}

function argument(id: string): string {
  const karte = "Die Karte verbindet Prämisse und Folgerung, ohne den Schluss für gültig zu erklären.";
  const content_hash = hashText(karte);
  const rec: ArgumentRecord = {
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
    praemissen: ["THS-praemisse@v1"],
    folgerung: "THS-folge@v1",
    formalisierung: {
      notation: "argumentkarte",
      lesart: "Unbestätigte Lesart.",
      lesart_bestaetigt_von: null,
    },
    befunde: [],
    einwaende: [],
    spannungen: [SPANNUNG],
    anker: ["begriff:resonanz"],
    apparatprinzipien_version: prinzipien.version,
    content_hash,
    audit_trail: [{ event: "created", ts: TS, actor: "Markus Oehring", content_hash, notiz: "Test" }],
    karte,
  };
  return renderArgument(rec);
}

function korpus(dir: string, args: string[] = ["ARG-gang"]): void {
  schreib(dir, "thesen/THS-praemisse/v1.md", these("THS-praemisse"));
  schreib(dir, "thesen/THS-folge/v1.md", these("THS-folge"));
  for (const id of args) schreib(dir, `argumente/${id}/v1.md`, argument(id));
}

function antwort(slug: string): string {
  return JSON.stringify({
    slug,
    art: "gegen-schluss",
    rolle: "gegenposition",
    steelman: STEELMAN,
  });
}

function fehler(dir: string): string[] {
  return validateApparat({ dir }).filter(p => p.schwere === "fehler").map(p => `${p.regel}: ${p.detail}`);
}

describe("Zweitstimme", () => {
  it("spricht im Prompt als Kritiker und nicht als Freigabe", () => {
    expect(prompt.version).toBe(1);
    expect(prompt.dienst).toBe("apparat-einwaende");
    const ganz = `${prompt.system}\n${prompt.user}`;
    expect(ganz).toMatch(/Gegenargument|stärksten Einwand/);
    expect(ganz).toMatch(/versteckte Prämissen/);
    expect(ganz).toMatch(/Begriffsverschiebungen/);
    expect(ganz).toMatch(/Strohmänner/);
    expect(ganz).toMatch(/status: raw/);
    expect(ganz).not.toMatch(/formprinzipien/);
    expect(ganz).not.toMatch(/aufgenommen/);
  });

  it("schreibt aus einem Mock einen rohen, vorläufigen Einwand und lässt das Argument stehen", async () => {
    const dir = leer();
    korpus(dir);
    const arg = fs.readFileSync(path.join(dir, "argumente/ARG-gang/v1.md"), "utf8");
    let calls = 0;
    const erg = await awaitLauf(dir, ["ARG-gang@v1"], { maxAufrufe: 2, maxTokens: 8000 }, async () => {
      calls += 1;
      return { text: antwort("gegen-das-damit"), model: "mock-zweitstimme" };
    });
    expect(erg.fehler).toBeNull();
    expect(calls).toBe(1);
    expect(fs.readFileSync(path.join(dir, "argumente/ARG-gang/v1.md"), "utf8")).toBe(arg);
    const bestand = loadApparat(dir);
    const einwand = bestand.dateien.find(d => d.rec.kind === "einwand");
    expect(einwand?.rec.kind).toBe("einwand");
    if (einwand?.rec.kind === "einwand") {
      expect(einwand.rec.id).toBe("EIN-gegen-das-damit");
      expect(einwand.rec.status).toBe("raw");
      expect(einwand.rec.vorlaeufig).toBe(true);
      expect(einwand.rec.herkunft).toBe("modell-einwand");
      expect(einwand.rec.model).toBe("mock-zweitstimme");
      expect(einwand.rec.ziel).toBe("ARG-gang@v1");
    }
    expect(erg.protokoll?.dienst).toBe("einwaende");
    expect(erg.protokoll?.angenommen).toEqual(["EIN-gegen-das-damit"]);
    expect(fehler(dir)).toEqual([]);
  });

  it("ruft bei Deckel null kein Modell und legt keinen Einwand an", async () => {
    const dir = leer();
    korpus(dir);
    let calls = 0;
    const erg = await awaitLauf(dir, ["ARG-gang@v1"], { maxAufrufe: 0, maxTokens: 8000 }, async () => {
      calls += 1;
      return { text: antwort("nie"), model: "mock-zweitstimme" };
    });
    expect(calls).toBe(0);
    expect(erg.protokoll?.budget_erreicht).toBe(true);
    expect(erg.protokoll?.aufrufe).toBe(0);
    expect(erg.geschrieben.some(f => f.startsWith("einwaende/"))).toBe(false);
    expect(fehler(dir)).toEqual([]);
  });

  it("hört nach dem Aufruf-Deckel auf", async () => {
    const dir = leer();
    korpus(dir, ["ARG-eins", "ARG-zwei"]);
    let calls = 0;
    const erg = await awaitLauf(dir, ["ARG-eins@v1", "ARG-zwei@v1"], { maxAufrufe: 1, maxTokens: 8000 }, async () => {
      calls += 1;
      return { text: antwort(calls === 1 ? "erster" : "zweiter"), model: "mock-zweitstimme" };
    });
    expect(calls).toBe(1);
    expect(erg.protokoll?.angenommen).toEqual(["EIN-erster"]);
    expect(erg.protokoll?.budget_erreicht).toBe(true);
    expect(erg.protokoll?.verworfen.some(v => v.grund === "budget")).toBe(true);
    expect(fehler(dir)).toEqual([]);
  });

  it("schreibt im Dry-Run nichts und ruft kein Modell", async () => {
    const dir = leer();
    korpus(dir);
    const vorher = fs.readdirSync(dir, { recursive: true }).map(String).sort();
    let calls = 0;
    const r = await fuehreEinwaende({
      ziele: ["ARG-gang@v1"],
      dir,
      prompt,
      budget: leseBudget({ maxAufrufe: 2, maxTokens: 8000 }),
      jetzt: TS,
      prinzipienVersion: prinzipien.version,
      dryRun: true,
      rufe: async () => {
        calls += 1;
        throw new Error("dry-run");
      },
    });
    expect(calls).toBe(0);
    expect(r.geschrieben).toEqual([]);
    expect(r.protokoll).toBeNull();
    expect(r.prompts[0]?.user).toContain("ARG-gang@v1");
    expect(fs.readdirSync(dir, { recursive: true }).map(String).sort()).toEqual(vorher);
  });

  it("verwirft eine Ausgabe, die kein Einwand ist, und gibt nichts frei", async () => {
    const dir = leer();
    korpus(dir);
    const erg = await awaitLauf(dir, ["ARG-gang@v1"], { maxAufrufe: 2, maxTokens: 8000 }, async () => ({
      text: "{\"slug\":\"x\",\"art\":\"gegen-schluss\",\"rolle\":\"gegenposition\",\"steelman\":\"kurz\"}",
      model: "mock-zweitstimme",
    }));
    expect(erg.protokoll?.angenommen).toEqual([]);
    expect(erg.protokoll?.verworfen.some(v => v.grund === "schema")).toBe(true);
    expect(erg.geschrieben.some(f => f.startsWith("einwaende/"))).toBe(false);
    expect(fehler(dir)).toEqual([]);
  });
});

function awaitLauf(
  dir: string,
  ziele: string[],
  budget: { maxAufrufe: number; maxTokens: number },
  rufe: NonNullable<Parameters<typeof fuehreEinwaende>[0]["rufe"]>
) {
  return fuehreEinwaende({
    ziele,
    dir,
    prompt,
    budget,
    jetzt: TS,
    prinzipienVersion: prinzipien.version,
    dryRun: false,
    rufe,
  });
}
