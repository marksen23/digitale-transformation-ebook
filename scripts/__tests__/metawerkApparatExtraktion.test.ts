/**
 * Begründungsgang M2: Extraktion ohne Live-Modell.
 * Verworfene Zitate, Dubletten, ungültiges JSON, nur raw, Deckel, Dry-Run.
 * Was geschrieben wird, besteht `validateApparat`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ABSCHNITT_TEIL_V_1_3,
  chunksFuerAbschnitt,
  ladeWerkChunks,
  type AbschnittChunk,
  type AbschnittSpec,
} from "../metawerk/apparat/abschnitt";
import { waehleBegriffe, type BegriffEintrag } from "../metawerk/apparat/begriffe";
import { ganzeZahl, leseBudget } from "../metawerk/apparat/budget";
import {
  EXTRAKTION_GRENZEN,
  baueThese,
  baueWerkQuelle,
  filterBegriffe,
  filterThesen,
  type GepruefteThese,
} from "../metawerk/apparat/extraktion";
import {
  fuehreExtraktion,
  type LaufOptionen,
  type ModellRuf,
} from "../metawerk/apparat/lauf";
import { renderQuelle, renderThese, type TheseRecord } from "../metawerk/apparat/schema";
import { loadApparatPrinzipien } from "../metawerk/apparat/store";
import { validateApparat, type ApparatKontext } from "../metawerk/apparat/validate";
import { parsePromptTemplate } from "../metawerk/lib/spec";

const ROOT = path.resolve(__dirname, "../..");
const TEXT =
  "Rosa versteht Resonanz als Qualität einer Beziehung zwischen Subjekt und Welt. Die Resonanzvernunft radikalisiert diesen Ansatz – vor jeder Subjekt-Objekt-Trennung.";
const ZITAT =
  "Rosa versteht Resonanz als Qualität einer Beziehung zwischen Subjekt und Welt.";
const ZITAT_STRICH =
  "Die Resonanzvernunft radikalisiert diesen Ansatz – vor jeder Subjekt-Objekt-Trennung.";
const CHUNK = "aaaabbbbcccc";
const SPANNUNG = "epistemologische-wendung-rosa";
const JETZT = "2026-12-18T15:00:00.000Z";

const prinzipien = loadApparatPrinzipien(ROOT);
const promptThesen = parsePromptTemplate(
  fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat/thesen-extraktion.md"), "utf8")
);
const promptBegriffe = parsePromptTemplate(
  fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat/begriffe-extraktion.md"), "utf8")
);

const abschnitt: AbschnittSpec = {
  id: "teil-v-1.3",
  titel: "Teil V, 1.3 — Test",
  part: "teil5",
  anfang: "Rosa versteht",
  ende: "Subjekt-Objekt-Trennung.",
  spannung: SPANNUNG,
};
const chunk: AbschnittChunk = { id: CHUNK, part: "teil5", position: 1, text: TEXT };
const begriffe: BegriffEintrag[] = [
  { id: "resonanz", label: "Resonanz", description: "Der Grundmodus des Lebendigen." },
  { id: "vernunft", label: "Vernunft", description: "Antwortfähigkeit ohne Intentionalität." },
];

function kontext(): ApparatKontext {
  return {
    werkTexte: new Map([[CHUNK, TEXT]]),
    begriffe: new Set(["resonanz", "vernunft"]),
    korpus: new Set(),
    erkenntnisse: new Set(),
    spannungen: new Set([SPANNUNG]),
    metawerkResonanzen: new Set(),
  };
}

function optionen(dir: string, extra: Partial<LaufOptionen> = {}): LaufOptionen {
  return {
    dienst: "thesen",
    abschnitt,
    chunks: [chunk],
    spannung: SPANNUNG,
    spannungTitel: "Vierfache Abgrenzung",
    begriffe,
    bestandThesen: [],
    bestandDefinitionen: [],
    quellen: new Set(),
    prinzipienVersion: prinzipien.version,
    prinzipienText: prinzipien.text,
    prompt: promptThesen,
    budget: leseBudget({ maxAufrufe: 2, maxTokens: 8000, env: {} }),
    jetzt: JETZT,
    dir,
    dryRun: false,
    ...extra,
  };
}

function theseJson(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    kandidaten: [
      {
        satz: "Resonanz ist bei Rosa eine Qualität der Beziehung zwischen Subjekt und Welt.",
        zitat: ZITAT,
        chunk: CHUNK,
        art: "abgrenzung",
        begriffe: ["resonanz", "gibt-es-nicht"],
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

function regeln(dir: string): string[] {
  return validateApparat({ dir, kontext: kontext(), prinzipienVersion: prinzipien.version }).map(
    p => `${p.schwere}:${p.regel}`
  );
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

describe("Filter", () => {
  const ctx = {
    chunks: new Map([[CHUNK, TEXT]]),
    begriffe: new Set(["resonanz", "vernunft"]),
    bestand: [] as Array<{ satz: string; zitat: string }>,
    max: 8,
  };

  it("verwirft ein Zitat, das nicht im Chunk steht, und einen falschen Strich", () => {
    const erfunden = filterThesen(
      {
        kandidaten: [
          { satz: "Ein freier Satz ohne Stelle im Werk.", zitat: "Das steht so nicht im Chunk und ist lang genug.", chunk: CHUNK, art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(erfunden.gueltig).toEqual([]);
    expect(erfunden.verworfen.map(v => v.grund)).toEqual(["zitat-treue"]);

    const strich = filterThesen(
      {
        kandidaten: [
          { satz: "Der Strich wurde ersetzt.", zitat: ZITAT_STRICH.replace("–", "-"), chunk: CHUNK, art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(strich.gueltig).toEqual([]);
    expect(strich.verworfen[0]?.grund).toBe("zitat-treue");

    const echt = filterThesen(
      {
        kandidaten: [
          { satz: "Der Strich bleibt.", zitat: ZITAT_STRICH, chunk: CHUNK, art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(echt.gueltig).toHaveLength(1);
  });

  // Der Prompt zeigt jeden Chunk als `[werk:<id>]`, die Nachschlage-Map ist
  // nach der blanken ID geschlüsselt. Gibt das Modell die ID so zurück, wie es
  // sie gelesen hat, fiel der Kandidat bis zum 25.12.2026 mit
  // `chunk-unbekannt` heraus — an jenem Tag 8 von 8 im Abschnitt
  // teil-vi-resonanzimperativ (Lauf 51866618158), obwohl alle acht IDs
  // existieren und alle acht im Fenster des Abschnitts liegen. Der Prüfer
  // nannte das „gehört nicht zum Abschnitt", und das stimmte nicht.
  it("nimmt eine Chunk-ID auch mit werk:-Präfix an, so wie der Prompt sie zeigt", () => {
    const mitPraefix = filterThesen(
      {
        kandidaten: [
          { satz: "Ein Satz zur Stelle.", zitat: ZITAT, chunk: `werk:${CHUNK}`, art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(mitPraefix.verworfen, "mit Präfix darf nichts verworfen werden").toEqual([]);
    expect(mitPraefix.gueltig).toHaveLength(1);
    // Der Anker trägt das Präfix danach genau einmal, nicht doppelt.
    expect(mitPraefix.gueltig[0]?.chunkId).toBe(CHUNK);

    // Ohne Präfix bleibt es wie bisher.
    const ohne = filterThesen(
      {
        kandidaten: [
          { satz: "Derselbe Satz, blanke ID.", zitat: ZITAT, chunk: CHUNK, art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(ohne.gueltig).toHaveLength(1);

    // Eine ID, die es wirklich nicht gibt, bleibt verworfen — sonst prüfte
    // dieser Zweig nichts mehr.
    const erfunden = filterThesen(
      {
        kandidaten: [
          { satz: "Satz zu einer erfundenen Stelle.", zitat: ZITAT, chunk: "werk:ffffffffffff", art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(erfunden.gueltig).toEqual([]);
    expect(erfunden.verworfen[0]?.grund).toBe("chunk-unbekannt");
  });

  it("erkennt eine Dublette am Zitat, im Bestand und innerhalb des Laufs", () => {
    const imLauf = filterThesen(
      {
        kandidaten: [
          { satz: "Erster Satz zur Stelle.", zitat: ZITAT, chunk: CHUNK, art: "these", begriffe: [] },
          { satz: "Zweiter Satz, dasselbe Zitat.", zitat: ZITAT, chunk: CHUNK, art: "these", begriffe: [] },
        ],
      },
      ctx
    );
    expect(imLauf.gueltig).toHaveLength(1);
    expect(imLauf.verworfen.map(v => v.grund)).toEqual(["dublette"]);

    const gegenBestand = filterThesen(
      { kandidaten: [{ satz: "Noch ein Satz.", zitat: ZITAT, chunk: CHUNK, art: "these", begriffe: [] }] },
      { ...ctx, bestand: [{ satz: "schon da", zitat: ZITAT }] }
    );
    expect(gegenBestand.gueltig).toEqual([]);
    expect(gegenBestand.verworfen[0]?.grund).toBe("dublette");
  });

  it("verwirft eine ganze Antwort ohne Liste und einen Grundsatz aus S1", () => {
    const kaputt = filterThesen("kein json", ctx);
    expect(kaputt.ganzUngueltig).toBeTruthy();
    expect(kaputt.gueltig).toEqual([]);
    expect(kaputt.verworfen[0]?.grund).toBe("schema");

    const grundsatz = filterThesen(
      { kandidaten: [{ satz: "Ein Grundsatz.", zitat: ZITAT, chunk: CHUNK, art: "grundsatz", begriffe: [] }] },
      ctx
    );
    expect(grundsatz.gueltig).toEqual([]);
    expect(grundsatz.verworfen[0]?.grund).toBe("grundsatz-von-maschine");
  });

  it("lässt von zwei Definitionen, die einander brauchen, nur die stehen, die keinen Kreis schließt", () => {
    const r = filterBegriffe(
      {
        definitionen: [
          { begriff: "vernunft", definitionsart: "real", definiens: "Vernunft ist Antwortfähigkeit.", verwendete_termini: ["resonanz"] },
          { begriff: "resonanz", definitionsart: "real", definiens: "Resonanz ist der Grundmodus.", verwendete_termini: ["vernunft"] },
        ],
        ausgangssaetze: [
          { satz: "Ein Vorschlag zur Prüfung.", zitat: ZITAT, chunk: CHUNK, begriffe: ["resonanz"], art: "grundsatz" },
        ],
      },
      {
        chunks: ctx.chunks,
        begriffe: ctx.begriffe,
        bestandThesen: [],
        bestandDefinitionen: [],
        maxDefinitionen: 6,
        maxAusgangssaetze: 4,
      }
    );
    expect(r.ganzUngueltig).toBeNull();
    expect(r.definitionen.map(d => d.begriff)).toEqual(["resonanz"]);
    expect(r.definitionen[0]?.verwendete).toEqual([]);
    expect(r.verworfen.some(v => v.grund === "zirkeldefinition")).toBe(true);
    expect(r.ausgangssaetze[0]?.art).toBe("these");
    expect(r.ausgangssaetze[0]?.vorschlag).toBe("ausgangssatz");
  });
});

describe("Lauf", () => {
  it("schreibt nur raw, nennt das Modell, und besteht die Prüfung", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const mock = zähler(async () => ({ text: theseJson(), model: "gemini-2.5-pro" }));
    const ergebnis = await fuehreExtraktion(optionen(dir, { rufe: mock.ruf }));
    expect(ergebnis.fehler).toBeNull();
    expect(mock.anzahl()).toBe(1);
    const these = ergebnis.geschrieben.filter(f => f.startsWith("thesen/"));
    expect(these).toHaveLength(1);
    const md = fs.readFileSync(path.join(dir, these[0]!), "utf8");
    expect(md).toContain("status: raw");
    expect(md).toContain("vorlaeufig: true");
    expect(md).toContain("herkunft: meta-rekonstruktion");
    expect(md).toContain("model: gemini-2.5-pro");
    expect(md).not.toContain("art: grundsatz");
    expect(regeln(dir).filter(r => r.startsWith("fehler:"))).toEqual([]);
    expect(ergebnis.protokoll?.modell).toBe("gemini-2.5-pro");
    expect(ergebnis.protokoll?.tokens_quelle).toBe("schaetzung");
    expect(ergebnis.protokoll?.tokens_eingabe).toBeGreaterThan(0);
    expect(ergebnis.protokoll?.angenommen).toHaveLength(1);
  });

  it("legt zu jedem Satz die Werkquelle an, eine je Stelle und unbestätigt", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const zwei = JSON.stringify({
      kandidaten: [ZITAT, ZITAT_STRICH].map((zitat, i) => ({
        satz: `Der ${i + 1}. Satz liest diese Stelle auf eigene Weise.`,
        zitat,
        chunk: CHUNK,
        art: "these",
        begriffe: ["resonanz"],
      })),
    });
    const ergebnis = await fuehreExtraktion(
      optionen(dir, { rufe: async () => ({ text: zwei, model: "gemini-2.5-pro" }) })
    );
    const thesen = ergebnis.geschrieben.filter(f => f.startsWith("thesen/"));
    expect(thesen).toHaveLength(2);
    for (const t of thesen) {
      expect(fs.readFileSync(path.join(dir, t), "utf8")).toContain(`quelle: QLL-werk-${CHUNK}`);
    }
    expect(ergebnis.geschrieben.filter(f => f.startsWith("quellen/"))).toEqual([
      `quellen/QLL-werk-${CHUNK}.md`,
    ]);
    const quelle = fs.readFileSync(path.join(dir, `quellen/QLL-werk-${CHUNK}.md`), "utf8");
    expect(quelle).toContain("status: raw");
    expect(quelle).toContain("bestaetigt_von: null");
    expect(quelle).toContain("model: keines");
    expect(regeln(dir).filter(r => r.startsWith("fehler:"))).toEqual([]);
  });

  it("verwendet eine vorhandene Quelle weiter und legt keine zweite an", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const ergebnis = await fuehreExtraktion(
      optionen(dir, {
        quellen: new Set([`QLL-werk-${CHUNK}`]),
        rufe: async () => ({ text: theseJson(), model: "gemini-2.5-pro" }),
      })
    );
    const these = ergebnis.geschrieben.find(f => f.startsWith("thesen/"))!;
    expect(fs.readFileSync(path.join(dir, these), "utf8")).toContain(`quelle: QLL-werk-${CHUNK}`);
    expect(ergebnis.geschrieben.filter(f => f.startsWith("quellen/"))).toEqual([]);
    expect(ergebnis.protokoll?.verworfen).toEqual([]);
  });

  it("verwirft ungültiges JSON, ruft höchstens zweimal, legt keine These an", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const mock = zähler(async () => ({ text: "das ist kein json", model: "gemini-2.5-pro" }));
    const ergebnis = await fuehreExtraktion(optionen(dir, { rufe: mock.ruf }));
    expect(mock.anzahl()).toBe(2);
    expect(ergebnis.fehler).toBeNull();
    expect(ergebnis.geschrieben.filter(f => f.startsWith("thesen/"))).toEqual([]);
    expect(ergebnis.protokoll?.verworfen.filter(v => v.grund === "schema").length).toBe(2);
    expect(regeln(dir).filter(r => r.startsWith("fehler:"))).toEqual([]);
  });

  it("hält den Aufruf-Deckel und den Token-Deckel", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const mock = zähler(async () => ({ text: "kein json", model: "gemini-2.5-pro" }));
    const einer = await fuehreExtraktion(optionen(dir, {
      rufe: mock.ruf,
      budget: { maxAufrufe: 1, maxTokens: 8000 },
    }));
    expect(mock.anzahl()).toBe(1);
    expect(einer.protokoll?.budget_erreicht).toBe(true);
    expect(einer.protokoll?.aufrufe).toBe(1);
    expect(einer.fehler).toBeNull();

    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    let tokenCalls = 0;
    const gestoppt = await fuehreExtraktion(optionen(dir2, {
      rufe: async () => {
        tokenCalls += 1;
        return { text: theseJson(), model: "gemini-2.5-pro" };
      },
      budget: { maxAufrufe: 2, maxTokens: 1 },
    }));
    expect(tokenCalls).toBe(0);
    expect(gestoppt.fehler).toMatch(/Token-Deckel/);
    expect(gestoppt.protokoll?.aufrufe).toBe(0);
    expect(gestoppt.protokoll?.budget_erreicht).toBe(true);
    expect(gestoppt.geschrieben.some(f => f.startsWith("befunde/"))).toBe(true);
    expect(regeln(dir2).filter(r => r.startsWith("fehler:"))).toEqual([]);
  });

  it("ruft im Dry-Run kein Modell und schreibt keine Datei", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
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
    expect(ergebnis.prompt.user).toContain(`Höchstens ${EXTRAKTION_GRENZEN.maxThesen}`);
    expect(ergebnis.prompt.system).not.toMatch(/\{\{[A-Z_]+\}\}/);
    expect(ergebnis.prompt.user).not.toMatch(/\{\{[A-Z_]+\}\}/);
    expect(ergebnis.prompt.user).toContain(CHUNK);
  });

  it("schreibt Begriffe und einen Ausgangssatz-Vorschlag, der die Prüfung besteht", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const text = JSON.stringify({
      definitionen: [
        {
          begriff: "vernunft",
          definitionsart: "real",
          definiens: "Vernunft ist Antwortfähigkeit.",
          verwendete_termini: ["resonanz"],
        },
        {
          begriff: "resonanz",
          definitionsart: "real",
          definiens: "Resonanz ist der Grundmodus des Lebendigen.",
          verwendete_termini: ["vernunft"],
        },
        {
          begriff: "entfremdung",
          definitionsart: "abgrenzend",
          definiens: "Entfremdung ist das stumme Weltverhältnis.",
          verwendete_termini: [],
          zitat: "Das Zitat ist erfunden und lang genug für die Prüfung.",
          chunk: CHUNK,
        },
      ],
      ausgangssaetze: [
        {
          satz: "Ein Vorschlag, den Markus prüfen kann.",
          zitat: ZITAT,
          chunk: CHUNK,
          begriffe: ["resonanz"],
          art: "grundsatz",
        },
      ],
    });
    const ergebnis = await fuehreExtraktion(optionen(dir, {
      dienst: "begriffe",
      prompt: promptBegriffe,
      begriffe: [...begriffe, { id: "entfremdung", label: "Entfremdung", description: "Das stumme Weltverhältnis." }],
      rufe: async () => ({ text, model: "gemini-2.5-pro" }),
    }));
    expect(ergebnis.fehler).toBeNull();
    const defs = ergebnis.geschrieben.filter(f => f.startsWith("definitionen/"));
    const thesen = ergebnis.geschrieben.filter(f => f.startsWith("thesen/"));
    expect(defs.map(f => path.basename(path.dirname(f)))).toEqual(["DEF-resonanz"]);
    expect(thesen).toHaveLength(1);
    const md = fs.readFileSync(path.join(dir, thesen[0]!), "utf8");
    expect(md).toContain("art: these");
    expect(md).toContain("vorschlag: ausgangssatz");
    expect(md).toContain("status: raw");
    expect(md).not.toContain("art: grundsatz");
    expect(ergebnis.protokoll?.verworfen.some(v => v.grund === "zirkeldefinition")).toBe(true);
    expect(ergebnis.protokoll?.verworfen.some(v => v.grund === "zitat-treue")).toBe(true);
    expect(regeln(dir).filter(r => r.startsWith("fehler:"))).toEqual([]);
    for (const datei of ergebnis.geschrieben.map(f => fs.readFileSync(path.join(dir, f), "utf8"))) {
      expect(datei).not.toMatch(/art:\s*grundsatz/);
    }
  });
});

describe("Grundsatz und Status", () => {
  function schreibe(rec: TheseRecord): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-m2-"));
    const rel = `thesen/${rec.id}/v${rec.version}.md`;
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), renderThese(rec));
    const quelle = baueWerkQuelle(basis(), {
      fundort: abschnitt.titel,
      jetzt: JETZT,
      prinzipienVersion: prinzipien.version,
      chunkText: TEXT,
    });
    fs.mkdirSync(path.join(dir, "quellen"));
    fs.writeFileSync(path.join(dir, `quellen/${quelle.id}.md`), renderQuelle(quelle));
    return dir;
  }
  const basis = (): GepruefteThese => ({
    satz: "Ein Satz für die Status-Regel.",
    zitat: ZITAT,
    chunkId: CHUNK,
    art: "these",
    begriffe: ["resonanz"],
  });

  it("lässt einen rohen Grundsatz zu und einen geprüften nur mit menschlichem Statuswechsel", () => {
    const raw = baueThese(basis(), {
      spannung: SPANNUNG,
      modell: "keines",
      jetzt: JETZT,
      prinzipienVersion: prinzipien.version,
      chunkText: TEXT,
      belegt: new Set(),
    });
    raw.art = "grundsatz";
    raw.herkunft = "human-redaktion";
    raw.model = "keines";
    expect(regeln(schreibe(raw)).filter(r => r.startsWith("fehler:"))).toEqual([]);

    const ohneAudit = { ...raw, status: "geprueft" as const };
    expect(regeln(schreibe(ohneAudit))).toContain("fehler:audit");
    expect(regeln(schreibe(ohneAudit))).not.toContain("fehler:grundsatz");

    const mitMensch = {
      ...raw,
      status: "geprueft" as const,
      audit_trail: [
        ...(raw.audit_trail ?? []),
        {
          event: "status-changed" as const,
          ts: JETZT,
          actor: "Markus Oehring",
          from: "raw" as const,
          to: "geprueft" as const,
          notiz: "Prüfung",
        },
      ],
    };
    expect(regeln(schreibe(mitMensch)).filter(r => r.startsWith("fehler:"))).toEqual([]);
  });

  it("weist einen Vorschlag ab, der sich als Grundsatz ausgibt", () => {
    const rec = baueThese({ ...basis(), vorschlag: "ausgangssatz" }, {
      spannung: SPANNUNG,
      modell: "gemini-2.5-pro",
      jetzt: JETZT,
      prinzipienVersion: prinzipien.version,
      chunkText: TEXT,
      belegt: new Set(),
    });
    rec.art = "grundsatz";
    expect(regeln(schreibe(rec))).toContain("fehler:vorschlag");
  });
});

describe("Abschnitt und Budget", () => {
  it("liest den Deckel aus der Umgebung, die Flagge geht vor", () => {
    expect(ganzeZahl("")).toBeUndefined();
    expect(leseBudget({ env: { APPARAT_MAX_CALLS: "4", APPARAT_MAX_TOKENS: "100" } })).toEqual({
      maxAufrufe: 4,
      maxTokens: 100,
    });
    expect(leseBudget({ maxAufrufe: 0, env: { APPARAT_MAX_CALLS: "4" } }).maxAufrufe).toBe(0);
  });

  it("nimmt die Begriffe der Spannung zuerst", () => {
    const alle: BegriffEintrag[] = [
      { id: "welt", label: "Welt", description: "kurz" },
      { id: "resonanz", label: "Resonanz", description: "Grundmodus" },
      { id: "entfremdung", label: "Entfremdung", description: "das Stumme" },
    ];
    const gewählt = waehleBegriffe(alle, ["resonanz"], "Von Entfremdung ist die Rede, von Welt auch.");
    expect(gewählt.map(b => b.id)[0]).toBe("resonanz");
    expect(gewählt.map(b => b.id)).toContain("entfremdung");
    expect(gewählt.map(b => b.id)).not.toContain("welt");
  });

  it("findet Teil V, 1.3 über die Sätze und schließt die Pilot-Chunks ein", () => {
    const chunks = chunksFuerAbschnitt(ladeWerkChunks(ROOT), ABSCHNITT_TEIL_V_1_3);
    const ids = new Set(chunks.map(c => c.id));
    for (const id of ["567ba07a0bfc", "4a9c00c7f2bf", "68bec796a2be", "7639b78b292d", "9445a26ea0db"]) {
      expect(ids.has(id)).toBe(true);
    }
    expect(chunks.length).toBeGreaterThanOrEqual(5);
    expect(chunks.length).toBeLessThan(20);
    expect(chunks[0]?.text.includes("Der Begriff der Resonanz")).toBe(true);
  });
});

describe("CLI dry-run ohne Schlüssel", () => {
  it("läuft für thesen und begriffe und lässt den Apparat unberührt", () => {
    const vorher = metawerkStatus();
    const env = {
      ...process.env,
      GEMINI_API_KEY: "",
      GEMINI_API_KEY_FALLBACK: "",
      GEMINI_API_KEYS: "",
      ANTHROPIC_API_KEY: "",
    };
    for (const dienst of ["thesen", "begriffe"]) {
      const r = execFileSync("pnpm", ["metawerk", "apparat", dienst, "--dry-run"], {
        cwd: ROOT,
        env,
        encoding: "utf8",
        timeout: 120000,
      });
      expect(r).toMatch(/Dry-Run/);
      expect(r).toMatch(/kein Modell-Aufruf/);
      expect(r).not.toMatch(/über dem Token-Deckel/);
    }
    expect(metawerkStatus()).toBe(vorher);
  }, 180000);
});
