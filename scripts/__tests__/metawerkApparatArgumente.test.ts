/**
 * Argument-Rekonstruktion (S3) ohne Live-Modell.
 * Dry-Run, Mock, nur raw, unbestätigte Lesart, Kreis und Deckel.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXTRAKTION_GRENZEN } from "../metawerk/apparat/extraktion";
import { fuehreExtraktion, type LaufOptionen, type ModellRuf } from "../metawerk/apparat/lauf";
import { hashText, renderThese, type TheseRecord } from "../metawerk/apparat/schema";
import { loadApparatPrinzipien } from "../metawerk/apparat/store";
import { validateApparat, type ApparatKontext } from "../metawerk/apparat/validate";
import { parsePromptTemplate } from "../metawerk/lib/spec";
import type { AbschnittChunk, AbschnittSpec } from "../metawerk/apparat/abschnitt";
import { leseBudget } from "../metawerk/apparat/budget";

const ROOT = path.resolve(__dirname, "../..");
const SPANNUNG = "epistemologische-wendung-rosa";
const JETZT = "2026-12-18T16:00:00.000Z";
const prinzipien = loadApparatPrinzipien(ROOT);
const prompt = parsePromptTemplate(
  fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat/argumente-rekonstruktion.md"), "utf8")
);

const abschnitt: AbschnittSpec = {
  id: "teil-v-1.3",
  titel: "Teil V, 1.3 — Test",
  part: "teil5",
  anfang: "anfang",
  ende: "ende",
  spannung: SPANNUNG,
};
const chunk: AbschnittChunk = { id: "chunk", part: "teil5", position: 1, text: "Ein Abschnitt für die Karte." };

function these(id: string, satz: string): TheseRecord {
  const hash = hashText(satz);
  return {
    kind: "these",
    id,
    slug: id.slice("THS-".length),
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: JETZT,
    herkunft: "human-redaktion",
    model: "keines",
    status: "raw",
    art: "these",
    spannungen: [SPANNUNG],
    anker: ["begriff:resonanz"],
    apparatprinzipien_version: prinzipien.version,
    content_hash: hash,
    audit_trail: [
      { event: "created", ts: JETZT, actor: "apparat-pilot", content_hash: hash, notiz: "Test" },
    ],
    satz,
    zitat: "",
  };
}

const alpha = these("THS-alpha", "Alpha ist der erste Satz des Gangs.");
const beta = these("THS-beta", "Beta ist der zweite Satz des Gangs.");

function optionen(dir: string, extra: Partial<LaufOptionen> = {}): LaufOptionen {
  return {
    dienst: "argumente",
    abschnitt,
    chunks: [chunk],
    spannung: SPANNUNG,
    spannungTitel: "Vierfache Abgrenzung",
    begriffe: [{ id: "resonanz", label: "Resonanz", description: "Grundmodus." }],
    bestandThesen: [alpha, beta],
    bestandDefinitionen: [],
    bestandArgumente: [],
    quellen: new Set(),
    prinzipienVersion: prinzipien.version,
    prinzipienText: prinzipien.text,
    prompt,
    budget: leseBudget({ maxAufrufe: 2, maxTokens: 8000, env: {} }),
    jetzt: JETZT,
    dir,
    dryRun: false,
    ...extra,
  };
}

function karteJson(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    kandidaten: [
      {
        slug: "aus-dem-abschnitt",
        praemissen: ["THS-alpha@v1"],
        folgerung: "THS-beta@v1",
        schlussform: "deduktiv",
        karte: "Alpha wird als Prämisse gelesen, Beta als Folgerung. Ob das trägt, ist offen.",
        ...extra,
      },
    ],
  });
}

function zähler(ruf: ModellRuf): { ruf: ModellRuf; anzahl: () => number } {
  let n = 0;
  return {
    anzahl: () => n,
    ruf: async (system, user) => {
      n += 1;
      return ruf(system, user);
    },
  };
}

function kontext(): ApparatKontext {
  return {
    werkTexte: new Map(),
    begriffe: new Set(["resonanz"]),
    korpus: new Set(),
    erkenntnisse: new Set(),
    spannungen: new Set([SPANNUNG]),
    metawerkResonanzen: new Set(),
  };
}

function mitThesen(dir: string): void {
  fs.mkdirSync(path.join(dir, "thesen/THS-alpha"), { recursive: true });
  fs.mkdirSync(path.join(dir, "thesen/THS-beta"), { recursive: true });
  fs.writeFileSync(path.join(dir, "thesen/THS-alpha/v1.md"), renderThese(alpha));
  fs.writeFileSync(path.join(dir, "thesen/THS-beta/v1.md"), renderThese(beta));
}

describe("Argument-Rekonstruktion", () => {
  it("ruft im Dry-Run kein Modell und lässt den Prompt ohne offene Platzhalter", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-arg-"));
    const ergebnis = await fuehreExtraktion(optionen(dir, {
      dryRun: true,
      rufe: async () => {
        throw new Error("Modell wurde aufgerufen");
      },
    }));
    expect(ergebnis.fehler).toBeNull();
    expect(ergebnis.geschrieben).toEqual([]);
    expect(fs.readdirSync(dir)).toEqual([]);
    expect(ergebnis.bericht).toContain("Kein Modell wird aufgerufen");
    expect(ergebnis.bericht).toContain("lesart_bestaetigt_von null");
    expect(ergebnis.prompt.user).toContain(`Höchstens ${EXTRAKTION_GRENZEN.maxArgumente}`);
    expect(ergebnis.prompt.user).toContain("THS-alpha@v1");
    expect(ergebnis.prompt.system).not.toMatch(/\{\{[A-Z_]+\}\}/);
    expect(ergebnis.prompt.user).not.toMatch(/\{\{[A-Z_]+\}\}/);
    // Hier stand `toBe(1)` — eine festgeschriebene Tagesform, die bei jedem
    // Prompt-Bump bricht, ohne etwas zu schützen (dieselbe Sorte wie die
    // Pilot-Tests aus CLAUDE.md #26). Geprüft gehört, dass der Lader die
    // Version DER DATEI meldet, welche auch immer das ist.
    const kopf = fs.readFileSync(
      path.join(ROOT, "prompts/metawerk/apparat/argumente-rekonstruktion.md"),
      "utf8"
    );
    const inDatei = Number(/^version:\s*(\d+)$/m.exec(kopf)?.[1]);
    expect(Number.isInteger(inDatei) && inDatei >= 1).toBe(true);
    expect(prompt.version).toBe(inDatei);
  });

  it("schreibt nur raw, bestätigt keine Lesart und besteht die Prüfung", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-arg-"));
    mitThesen(dir);
    const mock = zähler(async () => ({ text: karteJson(), model: "gemini-2.5-pro" }));
    const ergebnis = await fuehreExtraktion(optionen(dir, { rufe: mock.ruf }));
    expect(ergebnis.fehler).toBeNull();
    expect(mock.anzahl()).toBe(1);
    const datei = ergebnis.geschrieben.find(f => f.startsWith("argumente/"));
    expect(datei).toBeTruthy();
    const md = fs.readFileSync(path.join(dir, datei!), "utf8");
    expect(md).toContain("status: raw");
    expect(md).toContain("vorlaeufig: true");
    expect(md).toContain("herkunft: meta-rekonstruktion");
    expect(md).toContain("model: gemini-2.5-pro");
    expect(md).toContain("notation: argumentkarte");
    expect(md).toContain("lesart_bestaetigt_von: null");
    expect(md).not.toContain("aussagenlogik");
    expect(md).not.toContain("art: grundsatz");
    const fehler = validateApparat({ dir, kontext: kontext(), prinzipienVersion: prinzipien.version })
      .filter(p => p.schwere === "fehler");
    expect(fehler.map(p => `${p.id} ${p.regel}: ${p.detail}`)).toEqual([]);
    expect(ergebnis.protokoll?.dienst).toBe("argumente");
    expect(ergebnis.protokoll?.tokens_quelle).toBe("schaetzung");
    expect(ergebnis.protokoll?.tokens_eingabe).toBeGreaterThan(0);
    expect(ergebnis.protokoll?.modell).toBe("gemini-2.5-pro");
  });

  it("verwirft eine fehlende These, einen Kreis und ein Beweiswort", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-arg-"));
    const mock = zähler(async () => ({
      text: JSON.stringify({
        kandidaten: [
          {
            slug: "ins-leere",
            praemissen: ["THS-fehlt@v1"],
            folgerung: "THS-beta@v1",
            schlussform: "deduktiv",
            karte: "Eine Prämisse, die der Abschnitt nicht hat, trägt nichts.",
          },
          {
            slug: "im-kreis",
            praemissen: ["THS-beta@v1"],
            folgerung: "THS-alpha@v1",
            schlussform: "deduktiv",
            karte: "Beta zurück nach Alpha, und Alpha zeigt schon auf Beta.",
          },
          {
            slug: "zu-sicher",
            praemissen: ["THS-alpha@v1"],
            folgerung: "THS-beta@v1",
            schlussform: "deduktiv",
            karte: "Der Schluss ist bewiesen und damit erledigt.",
          },
        ],
      }),
      model: "gemini-2.5-pro",
    }));
    const ergebnis = await fuehreExtraktion(optionen(dir, {
      rufe: mock.ruf,
      bestandArgumente: [
        {
          kind: "argument",
          id: "ARG-schon",
          slug: "schon",
          version: 1,
          vorgaenger: null,
          vorlaeufig: true,
          ts: JETZT,
          herkunft: "meta-rekonstruktion",
          model: "keines",
          status: "raw",
          schlussform: "deduktiv",
          praemissen: ["THS-alpha@v1"],
          folgerung: "THS-beta@v1",
          formalisierung: null,
          befunde: [],
          einwaende: [],
          spannungen: [SPANNUNG],
          anker: [],
          apparatprinzipien_version: 1,
          content_hash: hashText("schon"),
          audit_trail: null,
          karte: "schon",
        },
      ],
    }));
    expect(ergebnis.geschrieben.filter(f => f.startsWith("argumente/"))).toEqual([]);
    expect(ergebnis.protokoll?.verworfen.map(v => v.grund).sort()).toEqual(
      ["beweis-wort", "referenz", "zirkelschluss"].sort()
    );
  });

  it("hält den Aufruf-Deckel, bevor ein zweites Mal gerufen wird", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-arg-"));
    const mock = zähler(async () => ({ text: "kein json", model: "gemini-2.5-pro" }));
    const ergebnis = await fuehreExtraktion(optionen(dir, {
      rufe: mock.ruf,
      budget: { maxAufrufe: 1, maxTokens: 8000 },
    }));
    expect(mock.anzahl()).toBe(1);
    expect(ergebnis.protokoll?.budget_erreicht).toBe(true);
    expect(ergebnis.protokoll?.aufrufe).toBe(1);
  });
});
