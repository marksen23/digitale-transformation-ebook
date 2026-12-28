/**
 * lauf.ts — ein Extraktionslauf. Das Modell ist austauschbar (Tests
 * übergeben einen Mock). Dry-Run ruft es nicht auf und schreibt nichts
 * in den Apparat.
 */
import fs from "node:fs";
import path from "node:path";
import type { PromptTemplate } from "../lib/spec.js";
import { writeNew } from "../lib/store.js";
import type { AbschnittChunk, AbschnittSpec } from "./abschnitt.js";
import {
  argumentRel,
  baueArgument,
  filterArgumente,
  refDesArguments,
  type ArgumentImGang,
  type GeprueftesArgument,
  type TheseImGang,
} from "./argumente.js";
import type { BegriffEintrag } from "./begriffe.js";
import { darfRufen, schaetzeTokens, type BudgetGrenzen } from "./budget.js";
import { geltenderStand } from "./fassungen.js";
import {
  baueBefund,
  baueDefinition,
  baueThese,
  baueWerkQuelle,
  befundId,
  befundRel,
  definitionRel,
  eingabeHash,
  filterBegriffe,
  filterThesen,
  montierePrompt,
  parseModellJson,
  refDerDefinition,
  refDerThese,
  theseRel,
  werkQuelleId,
  EXTRAKTION_GRENZEN,
  type DefinitionBestand,
  type GepruefteDefinition,
  type GepruefteThese,
  type VerworfenEintrag,
} from "./extraktion.js";
import {
  renderArgument,
  renderBefund,
  renderDefinition,
  renderQuelle,
  renderThese,
  type ArgumentRecord,
  type DefinitionRecord,
  type ExtraktionsProtokoll,
  type TheseRecord,
} from "./schema.js";

export type ModellRuf = (
  system: string,
  user: string
) => Promise<{ text: string; model: string } | { error: string }>;

export type ExtraktionsDienst = "thesen" | "begriffe" | "argumente";

export interface LaufOptionen {
  dienst: ExtraktionsDienst;
  abschnitt: AbschnittSpec;
  chunks: AbschnittChunk[];
  spannung: string;
  spannungTitel: string;
  begriffe: BegriffEintrag[];
  bestandThesen: TheseRecord[];
  bestandDefinitionen: DefinitionRecord[];
  /** Für `argumente`. Sonst leer. */
  bestandArgumente?: ArgumentRecord[];
  /** IDs der vorhandenen Quellen. Fehlt eine Werkstelle, legt der Lauf sie an. */
  quellen: Set<string>;
  prinzipienVersion: number;
  prinzipienText: string;
  prompt: PromptTemplate;
  /** Optionaler Prüfhinweis; lenkt den Fokus, ersetzt keinen Schutzwall. */
  hinweis?: string;
  budget: BudgetGrenzen;
  jetzt: string;
  /** Apparat-Ordner. Dry-Run schreibt hier nicht hin. */
  dir: string;
  dryRun: boolean;
  rufe?: ModellRuf;
}

export interface LaufErgebnis {
  dryRun: boolean;
  fehler: string | null;
  geschrieben: string[];
  bericht: string;
  prompt: { system: string; user: string; version: number };
  eingabeSchaetzung: number;
  protokoll: ExtraktionsProtokoll | null;
}

const MAX_VERSUCHE = 2;

function thesenFuerArgumente(opts: LaufOptionen, thesen: TheseRecord[]): TheseRecord[] {
  const chunks = new Set(opts.chunks.map(c => c.id));
  return thesen.filter(t => {
    if (t.status === "verworfen") return false;
    if (t.spannungen.includes(opts.spannung)) return true;
    const id = t.werk_anker?.startsWith("werk:") ? t.werk_anker.slice("werk:".length) : "";
    return id.length > 0 && chunks.has(id);
  });
}

export async function fuehreExtraktion(opts: LaufOptionen): Promise<LaufErgebnis> {
  // Das Modell sieht jeden Satz einmal, in der geltenden Fassung. Sonst baute es
  // dasselbe Argument über @v1 und @v2 zweimal, und die Dublettenprüfung sähe zwei.
  const geltend = geltenderStand([...opts.bestandThesen, ...(opts.bestandArgumente ?? [])]);
  const geltendeThesen = geltend.flatMap(r => (r.kind === "these" ? [r] : []));
  const bestandArgumente = geltend.flatMap(r => (r.kind === "argument" ? [r] : []));
  const sichtbareThesen = opts.dienst === "argumente" ? thesenFuerArgumente(opts, geltendeThesen) : geltendeThesen;
  const montage = montierePrompt({
    abschnittId: opts.abschnitt.id,
    abschnittTitel: opts.abschnitt.titel,
    spannung: opts.spannung,
    spannungTitel: opts.spannungTitel,
    ...(opts.hinweis ? { hinweis: opts.hinweis } : {}),
    chunks: opts.chunks,
    begriffe: opts.begriffe,
    bestandThesen: sichtbareThesen.map(t => ({
      id: t.id,
      version: t.version,
      satz: t.satz,
      zitat: t.zitat,
    })),
    bestandDefinitionen: opts.bestandDefinitionen.map(d => ({
      ref: `${d.id}@v${d.version}`,
      definiens: d.definiens,
    })),
    bestandArgumente: bestandArgumente
      .filter(a => a.status !== "verworfen")
      .map(a => ({
        ref: `${a.id}@v${a.version}`,
        praemissen: a.praemissen,
        folgerung: a.folgerung,
      })),
    prinzipienVersion: opts.prinzipienVersion,
    prinzipienText: opts.prinzipienText,
    prompt: opts.prompt,
  });
  const eingabeSchaetzung = schaetzeTokens(`${montage.system}\n${montage.user}`);
  const bericht = baueBericht(opts, montage.system, montage.user, eingabeSchaetzung);
  const prompt = { system: montage.system, user: montage.user, version: opts.prompt.version };
  if (montage.offen.length) {
    return {
      dryRun: opts.dryRun,
      fehler: `Prompt-Platzhalter offen: ${montage.offen.join(", ")}`,
      geschrieben: [],
      bericht,
      prompt,
      eingabeSchaetzung,
      protokoll: null,
    };
  }
  if (opts.dryRun) {
    return {
      dryRun: true,
      fehler: null,
      geschrieben: [],
      bericht,
      prompt,
      eingabeSchaetzung,
      protokoll: null,
    };
  }
  if (!opts.rufe) {
    return {
      dryRun: false,
      fehler: "Modell-Aufruf fehlt",
      geschrieben: [],
      bericht,
      prompt,
      eingabeSchaetzung,
      protokoll: null,
    };
  }

  const hash = eingabeHash([
    opts.dienst,
    String(opts.prompt.version),
    opts.abschnitt.id,
    opts.spannung,
    ...opts.chunks.map(c => `${c.id}\n${c.text}`),
  ]);
  const chunks = new Map(opts.chunks.map(c => [c.id, c.text]));
  const bestandSaetze = opts.bestandThesen.map(t => ({ satz: t.satz, zitat: t.zitat }));
  const bestandKanten: DefinitionBestand[] = opts.bestandDefinitionen.map(d => ({
    ref: `${d.id}@v${d.version}`,
    termini: d.verwendete_termini,
    status: d.status,
  }));

  const stand = { aufrufe: 0, tokens: 0 };
  let tokensEin = 0;
  let tokensAus = 0;
  let modell = "keines";
  let budgetErreicht = false;
  let fehler: string | null = null;
  let user = montage.user;
  const schemaFehler: VerworfenEintrag[] = [];
  let thesen: GepruefteThese[] = [];
  let definitionen: GepruefteDefinition[] = [];
  let argumente: GeprueftesArgument[] = [];
  let verworfen: VerworfenEintrag[] = [];
  let geparst = false;

  for (let versuch = 0; versuch < MAX_VERSUCHE; versuch++) {
    const eingabe = schaetzeTokens(`${montage.system}\n${user}`);
    const block = darfRufen(stand, opts.budget, eingabe);
    if (block) {
      budgetErreicht = true;
      if (stand.aufrufe === 0) fehler = block;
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
      schemaFehler.push({ grund: "schema", hinweis: json.grund });
      user = korrektur(montage.user, json.grund);
      continue;
    }
    if (opts.dienst === "thesen") {
      const gefiltert = filterThesen(json.wert, {
        chunks,
        begriffe: new Set(opts.begriffe.map(b => b.id)),
        bestand: bestandSaetze,
        max: EXTRAKTION_GRENZEN.maxThesen,
      });
      if (gefiltert.ganzUngueltig) {
        schemaFehler.push({ grund: "schema", hinweis: gefiltert.ganzUngueltig });
        user = korrektur(montage.user, gefiltert.ganzUngueltig);
        continue;
      }
      thesen = gefiltert.gueltig;
      verworfen = [...schemaFehler, ...gefiltert.verworfen];
      geparst = true;
      break;
    }
    if (opts.dienst === "argumente") {
      const theseMap = new Map<string, TheseImGang>();
      for (const t of sichtbareThesen) {
        theseMap.set(`${t.id}@v${t.version}`, {
          ref: `${t.id}@v${t.version}`,
          status: t.status,
          anker: t.anker,
          ...(t.anker_fingerprints ? { fingerprints: t.anker_fingerprints } : {}),
        });
      }
      const bestand: ArgumentImGang[] = bestandArgumente.map(a => ({
        id: a.id,
        ref: `${a.id}@v${a.version}`,
        status: a.status,
        praemissen: a.praemissen,
        folgerung: a.folgerung,
      }));
      const gefiltert = filterArgumente(json.wert, {
        thesen: theseMap,
        bestand,
        max: EXTRAKTION_GRENZEN.maxArgumente,
      });
      if (gefiltert.ganzUngueltig) {
        schemaFehler.push({ grund: "schema", hinweis: gefiltert.ganzUngueltig });
        user = korrektur(montage.user, gefiltert.ganzUngueltig);
        continue;
      }
      argumente = gefiltert.gueltig;
      verworfen = [...schemaFehler, ...gefiltert.verworfen];
      geparst = true;
      break;
    }
    const gefiltert = filterBegriffe(json.wert, {
      chunks,
      begriffe: new Set(opts.begriffe.map(b => b.id)),
      bestandThesen: bestandSaetze,
      bestandDefinitionen: bestandKanten,
      maxDefinitionen: EXTRAKTION_GRENZEN.maxDefinitionen,
      maxAusgangssaetze: EXTRAKTION_GRENZEN.maxAusgangssaetze,
    });
    if (gefiltert.ganzUngueltig) {
      schemaFehler.push({ grund: "schema", hinweis: gefiltert.ganzUngueltig });
      user = korrektur(montage.user, gefiltert.ganzUngueltig);
      continue;
    }
    definitionen = gefiltert.definitionen;
    thesen = gefiltert.ausgangssaetze;
    verworfen = [...schemaFehler, ...gefiltert.verworfen];
    geparst = true;
    break;
  }
  if (!geparst) verworfen = [...schemaFehler, ...verworfen];

  const modellDerDateien = modell === "keines" ? null : modell;
  const belegt = new Set(opts.bestandThesen.map(t => t.id));
  const quellen = new Set(opts.quellen);
  const geschrieben: string[] = [];
  const angenommen: string[] = [];
  const materialOpts = {
    spannung: opts.spannung,
    modell: modellDerDateien ?? "keines",
    jetzt: opts.jetzt,
    prinzipienVersion: opts.prinzipienVersion,
    belegt,
  };

  if (modellDerDateien && geparst) {
    for (const k of definitionen) {
      const text = k.chunkId ? chunks.get(k.chunkId) : undefined;
      const rec = baueDefinition(k, { ...materialOpts, ...(text ? { chunkText: text } : {}) });
      const rel = definitionRel(rec);
      if (schreibe(opts.dir, rel, renderDefinition(rec), verworfen, rec.id)) {
        geschrieben.push(rel);
        angenommen.push(refDerDefinition(rec));
      }
    }
    for (const k of argumente) {
      const rec = baueArgument(k, {
        spannung: opts.spannung,
        modell: modellDerDateien,
        jetzt: opts.jetzt,
        prinzipienVersion: opts.prinzipienVersion,
      });
      const rel = argumentRel(rec);
      if (schreibe(opts.dir, rel, renderArgument(rec), verworfen, rec.id)) {
        geschrieben.push(rel);
        angenommen.push(refDesArguments(rec));
      }
    }
    for (const k of thesen) {
      const text = chunks.get(k.chunkId);
      if (text === undefined) continue;
      const rec = baueThese(k, { ...materialOpts, chunkText: text });
      const rel = theseRel(rec);
      if (schreibe(opts.dir, rel, renderThese(rec), verworfen, rec.id)) {
        geschrieben.push(rel);
        angenommen.push(refDerThese(rec));
        const quelleId = werkQuelleId(k.chunkId);
        if (quellen.has(quelleId)) continue;
        const quelle = baueWerkQuelle(k, {
          fundort: opts.abschnitt.titel,
          jetzt: opts.jetzt,
          prinzipienVersion: opts.prinzipienVersion,
          chunkText: text,
        });
        const quelleRel = `quellen/${quelleId}.md`;
        if (schreibe(opts.dir, quelleRel, renderQuelle(quelle), verworfen, quelleId)) {
          geschrieben.push(quelleRel);
          quellen.add(quelleId);
        }
      }
    }
  }

  const id = befundId(opts.dienst, opts.jetzt, hash);
  const protokoll: ExtraktionsProtokoll = {
    dienst: opts.dienst,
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
  const ziel = angenommen[0] ?? id;
  const befund = baueBefund({
    id,
    ziel,
    jetzt: opts.jetzt,
    prinzipienVersion: opts.prinzipienVersion,
    eingabeHash: hash,
    werkzeug: `apparat-${opts.dienst}`,
    werkzeugVersion: String(opts.prompt.version),
    protokoll,
  });
  const rel = befundRel(id);
  if (!schreibe(opts.dir, rel, renderBefund(befund), verworfen, id)) {
    return {
      dryRun: false,
      fehler: fehler ?? `Protokoll ${id} konnte nicht geschrieben werden`,
      geschrieben,
      bericht,
      prompt,
      eingabeSchaetzung,
      protokoll: null,
    };
  }
  geschrieben.push(rel);
  return { dryRun: false, fehler, geschrieben, bericht, prompt, eingabeSchaetzung, protokoll };
}

function schreibe(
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

function baueBericht(
  opts: LaufOptionen,
  system: string,
  user: string,
  schaetzung: number
): string {
  const ueber = schaetzung > opts.budget.maxTokens;
  return [
    `# Dry-Run apparat ${opts.dienst}`,
    "",
    `Abschnitt: ${opts.abschnitt.id} — ${opts.abschnitt.titel}`,
    `Chunks (${opts.chunks.length}): ${opts.chunks.map(c => c.id).join(", ") || "—"}`,
    `Spannung: ${opts.spannung} — ${opts.spannungTitel}`,
    `Budget: höchstens ${opts.budget.maxAufrufe} Aufrufe, ${opts.budget.maxTokens} Tokens (Schätzung Länge/4)`,
    `Geschätzte Eingabe: ${schaetzung} Tokens`,
    ueber
      ? `! Ein echter Lauf bricht vor dem Modell ab: die Eingabe liegt über dem Token-Deckel.`
      : `Ein echter Lauf bliebe unter dem Deckel.`,
    "",
    "Keine Datei wird geschrieben. Kein Modell wird aufgerufen.",
    "Ein echter Lauf schreibt nur status raw, vorlaeufig true, herkunft meta-rekonstruktion, und nennt das Modell.",
    opts.dienst === "argumente"
      ? "Argumentkarten tragen notation argumentkarte und lesart_bestaetigt_von null. Eine Formel und ein Grundsatz entstehen nicht."
      : "Ausgangssatz-Vorschläge tragen art these und vorschlag ausgangssatz. art grundsatz entsteht nicht.",
    "Das Laufprotokoll ist ein Befund PRF-… mit Modell, Tokens, Eingabe-Hash und den verworfenen Kandidaten.",
    "",
    "## SYSTEM",
    "",
    "```text",
    system,
    "```",
    "",
    "## USER",
    "",
    "```text",
    user,
    "```",
    "",
  ].join("\n");
}

/** Bericht nach tmp/metawerk, git-ignoriert. */
export function schreibeBericht(root: string, dienst: string, jetzt: string, bericht: string): string {
  const dir = path.join(root, "tmp/metawerk");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${jetzt.replace(/[:.]/g, "-")}-apparat-${dienst}.md`);
  fs.writeFileSync(file, bericht, "utf8");
  return file;
}
