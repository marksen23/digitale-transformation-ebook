/**
 * einwaende.ts — Zweitstimme (S5). Erzeugt EIN-… mit status raw.
 *
 * Derselbe Deckel wie die Extraktion (`budget.ts`), dasselbe
 * Laufprotokoll als Befund (`baueBefund`, `pruefart: extraktion`,
 * `dienst: einwaende`). Das Modell ist austauschbar. Dry-Run ruft es
 * nicht auf und schreibt nichts in den Apparat. Die Pipeline bestätigt
 * keine Lesart, setzt keinen Grundsatz und gibt nichts frei.
 */
import path from "node:path";
import type { PromptTemplate } from "../lib/spec.js";
import { writeNew } from "../lib/store.js";
import { darfRufen, schaetzeTokens, type BudgetGrenzen } from "./budget.js";
import {
  baueBefund,
  befundId,
  befundRel,
  eingabeHash,
  parseModellJson,
  type VerworfenEintrag,
} from "./extraktion.js";
import {
  EINWAND_ART,
  EINWAND_ROLLE,
  ID_RE,
  hashText,
  renderBefund,
  renderEinwand,
  versionsRef,
  type EinwandRecord,
  type ExtraktionsProtokoll,
  type TheseRecord,
} from "./schema.js";
import { loadApparat, loadApparatPrinzipien } from "./store.js";
import type { ModellRuf } from "./lauf.js";

const EINWAND_ACTOR = "metawerk-pipeline";
const EINWAND_NOTIZ = "M4 Zweitstimme, Einwand, ungeprüft. Kein Status außer raw.";
const MAX_VERSUCHE = 2;

export interface EinwandLaufOptionen {
  ziele: string[];
  dir: string;
  prompt: PromptTemplate;
  budget: BudgetGrenzen;
  jetzt: string;
  prinzipienVersion?: number;
  dryRun: boolean;
  rufe?: ModellRuf;
}

export interface EinwandLaufErgebnis {
  dryRun: boolean;
  fehler: string | null;
  geschrieben: string[];
  bericht: string;
  prompts: Array<{ ziel: string; system: string; user: string }>;
  protokoll: ExtraktionsProtokoll | null;
}

interface ZielStoff {
  ziel: string;
  art: string;
  schlussform: string;
  praemissen: string;
  folgerung: string;
  lesart: string;
  karte: string;
  thesen: string;
}

function fuellen(tpl: string, vars: Record<string, string>): { text: string; offen: string[] } {
  const offen: string[] = [];
  const text = tpl.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_m, key: string) => {
    if (!(key in vars)) {
      offen.push(key);
      return "";
    }
    return vars[key] ?? "";
  });
  return { text, offen };
}

function stoffFuer(dir: string, ziel: string): ZielStoff | { fehler: string } {
  const bestand = loadApparat(dir);
  const argument = bestand.dateien.find(
    d => d.rec.kind === "argument" && versionsRef(d.rec.id, d.rec.version) === ziel
  );
  if (argument && argument.rec.kind === "argument") {
    const a = argument.rec;
    return {
      ziel,
      art: "Argument",
      schlussform: a.schlussform,
      praemissen: a.praemissen.join(", "),
      folgerung: a.folgerung,
      lesart: a.formalisierung?.lesart ?? "(keine Formalisierung)",
      karte: a.karte,
      thesen: thesenText(bestand.dateien.flatMap(d => (d.rec.kind === "these" ? [d.rec] : [])), [
        a.folgerung,
        ...a.praemissen,
      ]),
    };
  }
  const these = bestand.dateien.find(
    d => d.rec.kind === "these" && versionsRef(d.rec.id, d.rec.version) === ziel
  );
  if (these && these.rec.kind === "these") {
    const t = these.rec;
    return {
      ziel,
      art: "These",
      schlussform: "(These, kein Schluss)",
      praemissen: "—",
      folgerung: "—",
      lesart: t.formel?.lesart ?? "(keine Formel)",
      karte: t.satz,
      thesen: `${ziel}: ${t.satz}`,
    };
  }
  return { fehler: `${ziel} ist kein ARG-…@vN und kein THS-…@vN im Bestand` };
}

function thesenText(thesen: TheseRecord[], refs: string[]): string {
  return refs
    .map(ref => {
      const t = thesen.find(x => versionsRef(x.id, x.version) === ref);
      return t ? `${ref}: ${t.satz}` : `${ref}: (nicht im Bestand)`;
    })
    .join("\n");
}

export function montiereEinwand(
  prompt: PromptTemplate,
  stoff: ZielStoff
): { system: string; user: string; offen: string[] } {
  const vars: Record<string, string> = {
    ZIEL: stoff.ziel,
    ART_DES_ZIELS: stoff.art,
    SCHLUSSFORM: stoff.schlussform,
    PRAEMISSEN: stoff.praemissen,
    FOLGERUNG: stoff.folgerung,
    LESART: stoff.lesart,
    KARTE: stoff.karte,
    THESEN: stoff.thesen,
  };
  const system = fuellen(prompt.system, vars);
  const user = fuellen(prompt.user, vars);
  return { system: system.text, user: user.text, offen: [...new Set([...system.offen, ...user.offen])] };
}

function slugVon(raw: string): string | null {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/^ein-/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(base) || base.length < 3 || base.length > 80) return null;
  return base;
}

function liesEinwand(
  wert: unknown,
  ziel: string
): { ok: true; slug: string; art: string; rolle: string; steelman: string } | { ok: false; grund: string } {
  if (!wert || typeof wert !== "object" || Array.isArray(wert)) {
    return { ok: false, grund: "Die Ausgabe ist kein JSON-Objekt" };
  }
  const o = wert as Record<string, unknown>;
  if (typeof o.ziel === "string" && o.ziel.trim() && o.ziel.trim() !== ziel) {
    return { ok: false, grund: `Ziel „${o.ziel}" weicht von ${ziel} ab` };
  }
  const slug = typeof o.slug === "string" ? slugVon(o.slug) : null;
  if (!slug) return { ok: false, grund: "slug fehlt oder ist kein EIN-Slug" };
  if (typeof o.art !== "string" || !EINWAND_ART.includes(o.art as (typeof EINWAND_ART)[number])) {
    return { ok: false, grund: `art „${String(o.art)}" ist keine Einwand-Art` };
  }
  if (typeof o.rolle !== "string" || !EINWAND_ROLLE.includes(o.rolle as (typeof EINWAND_ROLLE)[number])) {
    return { ok: false, grund: `rolle „${String(o.rolle)}" ist keine Einwand-Rolle` };
  }
  const steelman = typeof o.steelman === "string" ? o.steelman.trim() : "";
  if (steelman.length < 40) return { ok: false, grund: "steelman ist zu kurz für einen Einwand" };
  return { ok: true, slug, art: o.art, rolle: o.rolle, steelman };
}

function baueEinwand(
  geprueft: { slug: string; art: string; rolle: string; steelman: string },
  ziel: string,
  modell: string,
  jetzt: string,
  prinzipienVersion: number
): EinwandRecord {
  const id = `EIN-${geprueft.slug}`;
  const content_hash = hashText(geprueft.steelman);
  return {
    kind: "einwand",
    id,
    vorlaeufig: true,
    ts: jetzt,
    herkunft: "modell-einwand",
    model: modell,
    status: "raw",
    apparatprinzipien_version: prinzipienVersion,
    content_hash,
    audit_trail: [{
      event: "created",
      ts: jetzt,
      actor: EINWAND_ACTOR,
      content_hash,
      notiz: EINWAND_NOTIZ,
    }],
    anker: [],
    ziel,
    art: geprueft.art,
    rolle: geprueft.rolle,
    steelman: geprueft.steelman,
  };
}

function schreibeDatei(
  dir: string,
  rel: string,
  inhalt: string,
  verworfen: VerworfenEintrag[],
  id: string
): boolean {
  try {
    writeNew(path.join(dir, rel), inhalt);
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    verworfen.push({ grund: "dublette", hinweis: `${id} nicht geschrieben (${msg.slice(0, 120)})` });
    return false;
  }
}

function korrektur(user: string, grund: string): string {
  return [
    user,
    "",
    "Die vorige Ausgabe wurde verworfen.",
    grund,
    "Antworte erneut mit genau einem JSON-Objekt, ohne Markdown und ohne Vorwort.",
  ].join("\n");
}

export async function fuehreEinwaende(opts: EinwandLaufOptionen): Promise<EinwandLaufErgebnis> {
  const prinzipienVersion = opts.prinzipienVersion ?? loadApparatPrinzipien().version;
  const prompts: EinwandLaufErgebnis["prompts"] = [];
  const stoffe: ZielStoff[] = [];
  const vorherVerworfen: VerworfenEintrag[] = [];
  for (const ziel of opts.ziele) {
    const stoff = stoffFuer(opts.dir, ziel);
    if ("fehler" in stoff) {
      vorherVerworfen.push({ grund: "referenz", hinweis: stoff.fehler });
      continue;
    }
    const montage = montiereEinwand(opts.prompt, stoff);
    prompts.push({ ziel, system: montage.system, user: montage.user });
    if (montage.offen.length) {
      return {
        dryRun: opts.dryRun,
        fehler: `Prompt-Platzhalter offen: ${montage.offen.join(", ")}`,
        geschrieben: [],
        bericht: bericht(opts, prompts),
        prompts,
        protokoll: null,
      };
    }
    stoffe.push(stoff);
  }
  const text = bericht(opts, prompts);
  if (opts.dryRun) {
    return { dryRun: true, fehler: null, geschrieben: [], bericht: text, prompts, protokoll: null };
  }
  if (!opts.rufe) {
    return { dryRun: false, fehler: "Modell-Aufruf fehlt", geschrieben: [], bericht: text, prompts, protokoll: null };
  }

  const stand = { aufrufe: 0, tokens: 0 };
  let tokensEin = 0;
  let tokensAus = 0;
  let modell = "keines";
  let budgetErreicht = false;
  let fehler: string | null = null;
  const verworfen: VerworfenEintrag[] = [...vorherVerworfen];
  const angenommen: string[] = [];
  const geschrieben: string[] = [];
  const belegt = new Set(
    loadApparat(opts.dir).dateien.flatMap(d => (d.rec.kind === "einwand" ? [d.rec.id] : []))
  );

  for (const stoff of stoffe) {
    const montage = montiereEinwand(opts.prompt, stoff);
    let user = montage.user;
    let geschafft = false;
    for (let versuch = 0; versuch < MAX_VERSUCHE && !geschafft; versuch++) {
      const eingabe = schaetzeTokens(`${montage.system}\n${user}`);
      const block = darfRufen(stand, opts.budget, eingabe);
      if (block) {
        budgetErreicht = true;
        verworfen.push({ grund: "budget", hinweis: `${stoff.ziel}: ${block}` });
        if (stand.aufrufe === 0 && !fehler) fehler = block;
        break;
      }
      const res = await opts.rufe(montage.system, user);
      stand.aufrufe += 1;
      stand.tokens += eingabe;
      tokensEin += eingabe;
      if ("error" in res) {
        verworfen.push({ grund: "modell", hinweis: res.error.replace(/\s+/g, " ").slice(0, 300) });
        fehler = res.error;
        break;
      }
      if (res.model.trim()) modell = res.model.trim();
      const aus = schaetzeTokens(res.text);
      stand.tokens += aus;
      tokensAus += aus;
      const json = parseModellJson(res.text);
      if (!json.ok) {
        verworfen.push({ grund: "schema", hinweis: json.grund });
        user = korrektur(montage.user, json.grund);
        continue;
      }
      const gelesen = liesEinwand(json.wert, stoff.ziel);
      if (!gelesen.ok) {
        verworfen.push({ grund: "schema", hinweis: gelesen.grund });
        user = korrektur(montage.user, gelesen.grund);
        continue;
      }
      const rec = baueEinwand(gelesen, stoff.ziel, modell, opts.jetzt, prinzipienVersion);
      if (!ID_RE.einwand.test(rec.id) || belegt.has(rec.id)) {
        verworfen.push({ grund: "dublette", hinweis: `${rec.id} ist schon vergeben oder ungültig` });
        break;
      }
      const rel = `einwaende/${rec.id}.md`;
      if (schreibeDatei(opts.dir, rel, renderEinwand(rec), verworfen, rec.id)) {
        geschrieben.push(rel);
        angenommen.push(rec.id);
        belegt.add(rec.id);
        geschafft = true;
      }
    }
    if (fehler || budgetErreicht) break;
  }

  const hash = eingabeHash(["einwaende", String(opts.prompt.version), ...opts.ziele]);
  const id = befundId("einwaende", opts.jetzt, hash);
  const protokoll: ExtraktionsProtokoll = {
    dienst: "einwaende",
    prompt_version: opts.prompt.version,
    modell,
    tokens_eingabe: tokensEin,
    tokens_ausgabe: tokensAus,
    tokens_quelle: "schaetzung",
    aufrufe: stand.aufrufe,
    angenommen,
    verworfen,
    budget_max_aufrufe: opts.budget.maxAufrufe,
    budget_max_tokens: opts.budget.maxTokens,
    budget_erreicht: budgetErreicht,
  };
  const befund = baueBefund({
    id,
    ziel: angenommen[0] ?? id,
    jetzt: opts.jetzt,
    prinzipienVersion,
    eingabeHash: hash,
    werkzeug: "apparat-einwaende",
    werkzeugVersion: String(opts.prompt.version),
    protokoll,
    notiz: EINWAND_NOTIZ,
  });
  const rel = befundRel(id);
  if (!schreibeDatei(opts.dir, rel, renderBefund(befund), verworfen, id)) {
    fehler = fehler ?? `Protokoll ${id} konnte nicht geschrieben werden`;
  } else {
    geschrieben.push(rel);
  }
  if (!angenommen.length && !fehler) {
    fehler = verworfen[0]?.hinweis ?? "kein Einwand geschrieben";
  }
  return { dryRun: false, fehler, geschrieben, bericht: text, prompts, protokoll };
}

function bericht(opts: EinwandLaufOptionen, prompts: EinwandLaufErgebnis["prompts"]): string {
  const bloecke = prompts.flatMap(p => [
    `## ${p.ziel}`,
    "",
    "### SYSTEM",
    "",
    "```text",
    p.system,
    "```",
    "",
    "### USER",
    "",
    "```text",
    p.user,
    "```",
    "",
  ]);
  return [
    "# Dry-Run apparat einwaende",
    "",
    `Ziele: ${opts.ziele.join(", ") || "—"}`,
    `Budget: höchstens ${opts.budget.maxAufrufe} Aufrufe, ${opts.budget.maxTokens} Tokens (Schätzung Länge/4)`,
    "",
    "Keine Datei wird geschrieben. Kein Modell wird aufgerufen.",
    "Ein echter Lauf schreibt EIN-… mit status raw, vorlaeufig true, herkunft modell-einwand.",
    "Er bestätigt keine Lesart, setzt keinen Grundsatz und gibt nichts frei.",
    "",
    ...bloecke,
  ].join("\n");
}
