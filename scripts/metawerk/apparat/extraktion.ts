/**
 * extraktion.ts — S1 und S2, ohne Netz.
 *
 * Das Modell schlägt vor. Was hier steht, entscheidet, was eine Datei wird:
 * wörtliches Zitat, keine Dublette, gültiges JSON, kein Grundsatz. Die
 * Grenzen im Prompt sind dieselben Konstanten, die der Filter anwendet.
 */
import crypto from "node:crypto";
import {
  contentHashFor,
  fingerprintFor,
  slugify,
} from "../lib/schema.js";
import type { PromptTemplate } from "../lib/spec.js";
import type { AbschnittChunk } from "./abschnitt.js";
import type { BegriffEintrag } from "./begriffe.js";
import {
  DEFINITIONSART,
  DEF_REF_RE,
  hashBefund,
  hashText,
  hashThese,
  versionsRef,
  type DefinitionRecord,
  type Definitionsart,
  type ExtraktionsProtokoll,
  type QuelleRecord,
  type TheseRecord,
  type BefundRecord,
} from "./schema.js";
import { findCycle } from "./graph.js";
import { normZitat, zitatInChunk } from "./zitat.js";

export const EXTRAKTION_GRENZEN = {
  maxThesen: 8,
  maxDefinitionen: 6,
  maxAusgangssaetze: 4,
  maxArgumente: 4,
} as const;

/** Kürzer ist ein Wort, keine Stelle. */
const MIN_ZITAT = 20;
const MAX_SATZ = 600;

export const EXTRAKTION_ACTOR = "metawerk-pipeline";
export const EXTRAKTION_NOTIZ = "M2 Extraktion, Vorschlag, ungeprüft";

export interface VerworfenEintrag {
  grund: string;
  hinweis: string;
}

export interface GepruefteThese {
  satz: string;
  zitat: string;
  chunkId: string;
  art: "these" | "abgrenzung" | "folgerung";
  begriffe: string[];
  vorschlag?: "ausgangssatz";
}

export interface GepruefteDefinition {
  begriff: string;
  definitionsart: Definitionsart;
  definiens: string;
  /** DEF-…@v1, nur solche, die bestehen oder in diesem Lauf bleiben. */
  verwendete: string[];
  zitat?: string;
  chunkId?: string;
}

export interface FilterErgebnis<T> {
  /** Gesetz, wenn die ganze Antwort keine verwertbare Liste war. */
  ganzUngueltig: string | null;
  gueltig: T[];
  verworfen: VerworfenEintrag[];
}

export interface TheseFilterKontext {
  chunks: Map<string, string>;
  begriffe: Set<string>;
  bestand: Array<{ satz: string; zitat: string }>;
  max: number;
}

export interface DefinitionBestand {
  ref: string;
  termini: string[];
  status: string;
}

export interface BegriffeFilterKontext {
  chunks: Map<string, string>;
  begriffe: Set<string>;
  bestandThesen: Array<{ satz: string; zitat: string }>;
  bestandDefinitionen: DefinitionBestand[];
  maxDefinitionen: number;
  maxAusgangssaetze: number;
}

export interface BegriffeFilterErgebnis {
  ganzUngueltig: string | null;
  definitionen: GepruefteDefinition[];
  ausgangssaetze: GepruefteThese[];
  verworfen: VerworfenEintrag[];
}

const SATZ_AUS_MODELL = new Set(["these", "abgrenzung", "folgerung"]);
const BEGRIFF_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function parseModellJson(
  raw: string
): { ok: true; wert: unknown } | { ok: false; grund: string } {
  let s = raw.replace(/^\uFEFF/, "").trim();
  const fence = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence?.[1]) s = fence[1].trim();
  const versuche = [s];
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) versuche.push(s.slice(start, end + 1));
  for (const body of versuche) {
    try {
      return { ok: true, wert: JSON.parse(body) as unknown };
    } catch {
      /* nächster Ausschnitt */
    }
  }
  return { ok: false, grund: "Die Ausgabe ist kein JSON-Objekt" };
}

export function filterThesen(
  roh: unknown,
  ctx: TheseFilterKontext
): FilterErgebnis<GepruefteThese> {
  const liste = kandidatenListe(roh, "kandidaten");
  if (typeof liste === "string") {
    return { ganzUngueltig: liste, gueltig: [], verworfen: [{ grund: "schema", hinweis: liste }] };
  }
  return filterTheseListe(liste, ctx, "these");
}

export function filterBegriffe(
  roh: unknown,
  ctx: BegriffeFilterKontext
): BegriffeFilterErgebnis {
  if (!istObjekt(roh)) {
    const hinweis = "Die Ausgabe ist kein JSON-Objekt mit definitionen und ausgangssaetze";
    return { ganzUngueltig: hinweis, definitionen: [], ausgangssaetze: [], verworfen: [{ grund: "schema", hinweis }] };
  }
  if (!Array.isArray(roh.definitionen) || !Array.isArray(roh.ausgangssaetze)) {
    const hinweis = "definitionen und ausgangssaetze müssen Listen sein";
    return { ganzUngueltig: hinweis, definitionen: [], ausgangssaetze: [], verworfen: [{ grund: "schema", hinweis }] };
  }
  const verworfen: VerworfenEintrag[] = [];
  const definitionen = filterDefinitionen(roh.definitionen, ctx, verworfen);
  const ausgang = filterTheseListe(roh.ausgangssaetze, {
    chunks: ctx.chunks,
    begriffe: ctx.begriffe,
    bestand: ctx.bestandThesen,
    max: ctx.maxAusgangssaetze,
  }, "ausgangssatz");
  verworfen.push(...ausgang.verworfen);
  return { ganzUngueltig: null, definitionen, ausgangssaetze: ausgang.gueltig, verworfen };
}

function filterTheseListe(
  liste: unknown[],
  ctx: TheseFilterKontext,
  modus: "these" | "ausgangssatz"
): FilterErgebnis<GepruefteThese> {
  const verworfen: VerworfenEintrag[] = [];
  const gueltig: GepruefteThese[] = [];
  const satze = new Set(ctx.bestand.map(t => normZitat(t.satz)).filter(Boolean));
  const zitate = new Set(ctx.bestand.map(t => normZitat(t.zitat)).filter(Boolean));
  for (const roh of liste) {
    const geprueft = pruefeTheseEintrag(roh, ctx, modus, satze, zitate);
    if ("verworfen" in geprueft) {
      verworfen.push(geprueft.verworfen);
      continue;
    }
    if (gueltig.length >= ctx.max) {
      verworfen.push({
        grund: "deckel-anzahl",
        hinweis: `höchstens ${ctx.max} ${modus === "ausgangssatz" ? "Ausgangssätze" : "Thesen"}`,
      });
      continue;
    }
    satze.add(normZitat(geprueft.these.satz));
    zitate.add(normZitat(geprueft.these.zitat));
    gueltig.push(geprueft.these);
  }
  return { ganzUngueltig: null, gueltig, verworfen };
}

function pruefeTheseEintrag(
  roh: unknown,
  ctx: TheseFilterKontext,
  modus: "these" | "ausgangssatz",
  satze: Set<string>,
  zitate: Set<string>
): { these: GepruefteThese } | { verworfen: VerworfenEintrag } {
  if (!istObjekt(roh)) return verworfen("schema", "Kandidat ist kein Objekt");
  const satz = textFeld(roh.satz);
  const zitat = textFeld(roh.zitat);
  const chunkId = blankeChunkId(textFeld(roh.chunk));
  if (!satz) return verworfen("schema", "Satz fehlt");
  if (satz.length > MAX_SATZ) return verworfen("schema", "Satz ist länger als ein Satz");
  if (!zitat) {
    return verworfen(
      "zitat-treue",
      modus === "ausgangssatz"
        ? "ein Ausgangssatz-Vorschlag braucht ein wörtliches Werkzitat"
        : "These ohne wörtliches Zitat"
    );
  }
  if (normZitat(zitat).length < MIN_ZITAT) return verworfen("schema", "Zitat zu kurz, um eine Stelle zu sein");
  if (!chunkId) return verworfen("chunk-unbekannt", "Chunk-ID fehlt");
  const text = ctx.chunks.get(chunkId);
  if (text === undefined) return verworfen("chunk-unbekannt", `Chunk ${chunkId} gehört nicht zum Abschnitt`);
  if (!zitatInChunk(zitat, text)) return verworfen("zitat-treue", `Zitat steht nicht wörtlich in werk:${chunkId}`);
  if (satze.has(normZitat(satz)) || zitate.has(normZitat(zitat))) {
    return verworfen("dublette", `schon im Bestand: ${normZitat(zitat).slice(0, 80)}`);
  }
  let art: GepruefteThese["art"] = "these";
  if (modus === "these") {
    const genannt = textFeld(roh.art) ?? "";
    if (genannt === "grundsatz") {
      return verworfen("grundsatz-von-maschine", "einen Grundsatz setzt Markus; S1 schreibt keinen");
    }
    if (!SATZ_AUS_MODELL.has(genannt)) {
      return verworfen("schema", `art „${genannt || "—"}“ ist keine Satzart der Extraktion`);
    }
    art = genannt as GepruefteThese["art"];
  }
  const begriffeRoh = stringListe(roh.begriffe);
  if (begriffeRoh === null) return verworfen("schema", "begriffe muss eine Liste von IDs sein");
  const begriffe = [...new Set(begriffeRoh.filter(id => ctx.begriffe.has(id)))];
  return {
    these: {
      satz,
      zitat,
      chunkId,
      art,
      begriffe,
      ...(modus === "ausgangssatz" ? { vorschlag: "ausgangssatz" as const } : {}),
    },
  };
}

function filterDefinitionen(
  liste: unknown[],
  ctx: BegriffeFilterKontext,
  verworfen: VerworfenEintrag[]
): GepruefteDefinition[] {
  const schon = new Set<string>();
  for (const d of ctx.bestandDefinitionen) {
    const begriff = begriffVon(d.ref);
    if (begriff) schon.add(begriff);
  }
  const rohGueltig: GepruefteDefinition[] = [];
  const gesehen = new Set<string>();
  for (const roh of liste) {
    const geprueft = pruefeDefinition(roh, ctx, schon, gesehen);
    if ("verworfen" in geprueft) {
      verworfen.push(geprueft.verworfen);
      continue;
    }
    gesehen.add(geprueft.definition.begriff);
    rohGueltig.push(geprueft.definition);
  }
  const ohneKreis = loeseZirkel(rohGueltig, ctx.bestandDefinitionen, verworfen);
  const begrenzt = ohneKreis.slice(0, ctx.maxDefinitionen);
  for (const extra of ohneKreis.slice(ctx.maxDefinitionen)) {
    verworfen.push({ grund: "deckel-anzahl", hinweis: `höchstens ${ctx.maxDefinitionen} Definitionen (${extra.begriff})` });
  }
  const da = new Set<string>([
    ...ctx.bestandDefinitionen.filter(d => d.status !== "verworfen").map(d => d.ref),
    ...begrenzt.map(d => defRef(d.begriff)),
  ]);
  for (const d of begrenzt) d.verwendete = d.verwendete.filter(t => da.has(t));
  return begrenzt;
}

function pruefeDefinition(
  roh: unknown,
  ctx: BegriffeFilterKontext,
  schon: Set<string>,
  gesehen: Set<string>
): { definition: GepruefteDefinition } | { verworfen: VerworfenEintrag } {
  if (!istObjekt(roh)) return verworfen("schema", "Definition ist kein Objekt");
  const begriff = textFeld(roh.begriff);
  const definiens = textFeld(roh.definiens);
  const art = textFeld(roh.definitionsart);
  if (!begriff || !BEGRIFF_RE.test(begriff)) return verworfen("schema", "begriff fehlt oder hat kein ID-Format");
  if (!ctx.begriffe.has(begriff)) return verworfen("begriff-unbekannt", `Begriff ${begriff} steht nicht im Netz`);
  if (schon.has(begriff) || gesehen.has(begriff)) {
    return verworfen("begriff-schon-definiert", `DEF-${begriff} existiert bereits`);
  }
  if (!definiens) return verworfen("schema", "Definiens fehlt");
  if (!art || !DEFINITIONSART.includes(art as Definitionsart)) {
    return verworfen("schema", `definitionsart „${art ?? "—"}“ (${DEFINITIONSART.join("|")})`);
  }
  const terminiRoh = stringListe(roh.verwendete_termini);
  if (terminiRoh === null) return verworfen("schema", "verwendete_termini muss eine Liste von IDs sein");
  const zitatLage = optionalesZitat(roh);
  if (zitatLage === "kaputt") return verworfen("schema", "Zitat und Chunk gehören zusammen und sind Zeichenketten");
  let zitat: string | undefined;
  let chunkId: string | undefined;
  if (zitatLage) {
    if (normZitat(zitatLage.zitat).length < MIN_ZITAT) {
      return verworfen("schema", "Zitat zu kurz, um eine Stelle zu sein");
    }
    const text = ctx.chunks.get(zitatLage.chunk);
    if (text === undefined) return verworfen("chunk-unbekannt", `Chunk ${zitatLage.chunk} gehört nicht zum Abschnitt`);
    if (!zitatInChunk(zitatLage.zitat, text)) {
      return verworfen("zitat-treue", `Zitat steht nicht wörtlich in werk:${zitatLage.chunk}`);
    }
    zitat = zitatLage.zitat;
    chunkId = zitatLage.chunk;
  }
  const verwendete = [...new Set(
    terminiRoh
      .filter(id => id !== begriff && ctx.begriffe.has(id) && BEGRIFF_RE.test(id))
      .map(id => defRef(id))
  )];
  return {
    definition: {
      begriff,
      definitionsart: art as Definitionsart,
      definiens,
      verwendete,
      ...(zitat && chunkId ? { zitat, chunkId } : {}),
    },
  };
}

/**
 * Nimmt Kandidaten in Begriffs-ID-Reihenfolge auf. Wer einen Kreis
 * schließen würde, fällt. Danach zeigt kein Terminus auf einen
 * verworfenen Kandidaten.
 */
function loeseZirkel(
  kandidaten: GepruefteDefinition[],
  bestand: DefinitionBestand[],
  verworfen: VerworfenEintrag[]
): GepruefteDefinition[] {
  const gereiht = [...kandidaten].sort((a, b) => a.begriff.localeCompare(b.begriff));
  const kanten: Array<[string, string]> = [];
  for (const d of bestand) {
    if (d.status === "verworfen") continue;
    for (const t of d.termini) kanten.push([d.ref, t]);
  }
  const behalten = new Set<string>();
  for (const k of gereiht) {
    const ref = defRef(k.begriff);
    const probe: Array<[string, string]> = [
      ...kanten,
      ...k.verwendete.filter(t => t !== ref).map(t => [ref, t] as [string, string]),
    ];
    if (findCycle(probe)) {
      verworfen.push({ grund: "zirkeldefinition", hinweis: `${ref} würde einen Kreis schließen` });
      continue;
    }
    kanten.push(...k.verwendete.filter(t => t !== ref).map(t => [ref, t] as [string, string]));
    behalten.add(k.begriff);
  }
  return kandidaten.filter(k => behalten.has(k.begriff));
}

export function theseIdentitaet(satz: string, belegt: Set<string>): { id: string; slug: string } {
  const basis = slugify(satz).slice(0, 48).replace(/-+$/g, "") || "kandidat";
  let slug = basis;
  let id = `THS-${slug}`;
  if (belegt.has(id)) {
    const h = crypto.createHash("sha1").update(normZitat(satz)).digest("hex").slice(0, 6);
    slug = `${basis}-${h}`.replace(/-+$/g, "").slice(0, 60).replace(/-+$/g, "");
    id = `THS-${slug}`;
  }
  let n = 2;
  while (belegt.has(id) && n < 50) {
    slug = `${basis}-${n}`.slice(0, 60).replace(/-+$/g, "");
    id = `THS-${slug}`;
    n++;
  }
  belegt.add(id);
  return { id, slug };
}

/** Eine Werkstelle hat genau eine Quelle, gleich wie viele Sätze sie trägt. */
export function werkQuelleId(chunkId: string): string {
  return `QLL-werk-${chunkId}`;
}

/**
 * Die Werkquelle zu einem Zitat, unbestätigt. Bis zum 28.12.2026 legte der
 * Lauf keine an: acht veröffentlichte Sätze standen ohne Beleg da, und es gab
 * nichts, was ein Mensch hätte bestätigen können.
 */
export function baueWerkQuelle(
  k: { chunkId: string; zitat: string },
  opts: { fundort: string; jetzt: string; prinzipienVersion: number; chunkText: string }
): QuelleRecord {
  const werkAnker = `werk:${k.chunkId}`;
  const angabe = `${opts.fundort}, Chunk ${k.chunkId}`;
  const nachweis =
    `Werkstelle ${angabe}. Das Zitat steht wörtlich in diesem Chunk. ` +
    "Die Stelle ist mechanisch geprüft und menschlich noch nicht bestätigt.";
  const content_hash = hashText(nachweis);
  return {
    kind: "quelle",
    id: werkQuelleId(k.chunkId),
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "werk-zitat",
    model: "keines",
    status: "raw",
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [{
      event: "created",
      ts: opts.jetzt,
      actor: EXTRAKTION_ACTOR,
      content_hash,
      notiz: "Beleg zu einem extrahierten Satz, wörtlich aus dem Werk",
    }],
    anker: [werkAnker],
    werk_anker: werkAnker,
    anker_fingerprints: { [werkAnker]: fingerprintFor(opts.chunkText) },
    zitat: k.zitat,
    typ: "werk",
    stelle: { angabe, bestaetigt_von: null },
    geprueft_von: null,
    nachweis,
  };
}

export function baueThese(
  k: GepruefteThese,
  opts: {
    spannung: string;
    modell: string;
    jetzt: string;
    prinzipienVersion: number;
    chunkText: string;
    belegt: Set<string>;
  }
): TheseRecord {
  const { id, slug } = theseIdentitaet(k.satz, opts.belegt);
  const werkAnker = `werk:${k.chunkId}`;
  const content_hash = hashThese(k.satz, k.zitat);
  const rec: TheseRecord = {
    kind: "these",
    id,
    slug,
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "meta-rekonstruktion",
    model: opts.modell,
    status: "raw",
    art: k.art,
    ...(k.vorschlag ? { vorschlag: k.vorschlag } : {}),
    spannungen: [opts.spannung],
    anker: [werkAnker, ...k.begriffe.map(b => `begriff:${b}`)],
    werk_anker: werkAnker,
    anker_fingerprints: { [werkAnker]: fingerprintFor(opts.chunkText) },
    quelle: werkQuelleId(k.chunkId),
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [{
      event: "created",
      ts: opts.jetzt,
      actor: EXTRAKTION_ACTOR,
      content_hash,
      notiz: EXTRAKTION_NOTIZ,
    }],
    satz: k.satz,
    zitat: k.zitat,
  };
  return rec;
}

export function baueDefinition(
  k: GepruefteDefinition,
  opts: {
    modell: string;
    jetzt: string;
    prinzipienVersion: number;
    chunkText?: string;
  }
): DefinitionRecord {
  const id = `DEF-${k.begriff}`;
  const content_hash = hashText(k.definiens);
  const werkAnker = k.chunkId ? `werk:${k.chunkId}` : undefined;
  const anker = [
    ...(werkAnker ? [werkAnker] : []),
    `begriff:${k.begriff}`,
  ];
  const rec: DefinitionRecord = {
    kind: "definition",
    id,
    slug: k.begriff,
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "meta-rekonstruktion",
    model: opts.modell,
    status: "raw",
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [{
      event: "created",
      ts: opts.jetzt,
      actor: EXTRAKTION_ACTOR,
      content_hash,
      notiz: EXTRAKTION_NOTIZ,
    }],
    anker,
    ...(werkAnker && opts.chunkText
      ? { werk_anker: werkAnker, anker_fingerprints: { [werkAnker]: fingerprintFor(opts.chunkText) } }
      : {}),
    begriff: k.begriff,
    definitionsart: k.definitionsart,
    verwendete_termini: k.verwendete,
    definiens: k.definiens,
    ...(k.zitat ? { zitat: k.zitat } : {}),
  };
  return rec;
}

export function befundId(
  dienst: "thesen" | "begriffe" | "argumente" | "einwaende",
  ts: string,
  hash: string
): string {
  const stempel = ts.replace(/\D/g, "").slice(0, 17) || "0";
  return `PRF-${dienst}-${stempel}-${hash.slice(0, 6)}`;
}

export function baueBefund(opts: {
  id: string;
  ziel: string;
  jetzt: string;
  prinzipienVersion: number;
  eingabeHash: string;
  werkzeug: string;
  werkzeugVersion: string;
  protokoll: ExtraktionsProtokoll;
  notiz?: string;
}): BefundRecord {
  const kern = {
    pruefart: "extraktion",
    ergebnis: "offen",
    werkzeug: opts.werkzeug,
    werkzeug_version: opts.werkzeugVersion,
    eingabe_hash: opts.eingabeHash,
    ziel: opts.ziel,
  };
  const content_hash = hashBefund(kern);
  return {
    kind: "befund",
    id: opts.id,
    ...kern,
    reproduzierbar: false,
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "meta-rekonstruktion",
    model: opts.protokoll.modell,
    status: "raw",
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [{
      event: "created",
      ts: opts.jetzt,
      actor: EXTRAKTION_ACTOR,
      content_hash,
      notiz: opts.notiz ?? EXTRAKTION_NOTIZ,
    }],
    protokoll: opts.protokoll,
  };
}

export function theseRel(r: TheseRecord): string {
  return `thesen/${r.id}/v${r.version}.md`;
}
export function definitionRel(r: DefinitionRecord): string {
  return `definitionen/${r.id}/v${r.version}.md`;
}
export function befundRel(id: string): string {
  return `befunde/${id}.json`;
}

export function eingabeHash(teile: string[]): string {
  return contentHashFor("apparat-extraktion", teile.join("\n---\n"));
}

export interface MontageEingabe {
  abschnittId: string;
  abschnittTitel: string;
  spannung: string;
  spannungTitel: string;
  chunks: AbschnittChunk[];
  begriffe: BegriffEintrag[];
  bestandThesen: Array<{ id: string; version: number; satz: string; zitat: string }>;
  bestandDefinitionen: Array<{ ref: string; definiens: string }>;
  bestandArgumente: Array<{ ref: string; praemissen: string[]; folgerung: string }>;
  prinzipienVersion: number;
  prinzipienText: string;
  prompt: PromptTemplate;
  /**
   * Optionaler Prüfhinweis aus dem Dispatch. Lenkt den Fokus (etwa auf einen
   * Satz, den noch kein Argument trägt) und steht im Audit. Ohne ihn konnte der
   * Dienst nicht angezielt werden: die Workflow-Eingabe `hinweis` erreichte bis
   * zum 26.12.2026 nur die Prosa-Dienste, und kein Apparat-Prompt hatte einen
   * Platz dafür — dreizehntes Vorkommen des Musters aus CLAUDE.md #14…#26.
   */
  hinweis?: string;
}

/** Füllt nur Platzhalter, die in der Vorlage stehen. Chunk-Text wird nicht noch einmal gelesen. */
export function fuellePrompt(
  tpl: string,
  vars: Record<string, string | number>
): { text: string; offen: string[] } {
  const verlangt = [...tpl.matchAll(/\{\{([A-Z_]+)\}\}/g)].map(m => m[1]);
  const text = tpl.replace(/\{\{([A-Z_]+)\}\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
  const offen = [...new Set(verlangt.filter(k => !(k in vars)))];
  return { text, offen };
}

export function montierePrompt(
  eingabe: MontageEingabe
): { system: string; user: string; offen: string[] } {
  const vars: Record<string, string | number> = {
    APPARATPRINZIPIEN_VERSION: eingabe.prinzipienVersion,
    APPARATPRINZIPIEN: eingabe.prinzipienText.trim() || "(keine)",
    ABSCHNITT: `${eingabe.abschnittId} — ${eingabe.abschnittTitel}`,
    SPANNUNG: `${eingabe.spannung} — ${eingabe.spannungTitel}`,
    HINWEIS: eingabe.hinweis?.trim() || "(keiner)",
    CHUNKS: chunkBlock(eingabe.chunks),
    BEGRIFFE: begriffBlock(eingabe.begriffe),
    BESTAND_THESEN: thesenBlock(eingabe.bestandThesen),
    BESTAND_DEFINITIONEN: definitionsBlock(eingabe.bestandDefinitionen),
    BESTAND_ARGUMENTE: argumenteBlock(eingabe.bestandArgumente),
    MAX_THESEN: EXTRAKTION_GRENZEN.maxThesen,
    MAX_DEFINITIONEN: EXTRAKTION_GRENZEN.maxDefinitionen,
    MAX_AUSGANGSSAETZE: EXTRAKTION_GRENZEN.maxAusgangssaetze,
    MAX_ARGUMENTE: EXTRAKTION_GRENZEN.maxArgumente,
  };
  const system = fuellePrompt(eingabe.prompt.system, vars);
  const user = fuellePrompt(eingabe.prompt.user, vars);
  return {
    system: system.text,
    user: user.text,
    offen: [...new Set([...system.offen, ...user.offen])],
  };
}

export function refDerThese(r: TheseRecord): string {
  return versionsRef(r.id, r.version);
}
export function refDerDefinition(r: DefinitionRecord): string {
  return versionsRef(r.id, r.version);
}

function chunkBlock(chunks: AbschnittChunk[]): string {
  if (!chunks.length) return "(keine)";
  return chunks.map(c => `[werk:${c.id}]\n${c.text.trim()}`).join("\n\n");
}

function begriffBlock(xs: BegriffEintrag[]): string {
  if (!xs.length) return "(keine)";
  return xs
    .map(b => `- [${b.id}] ${b.label}: ${b.description.replace(/\s+/g, " ").trim()}`)
    .join("\n");
}

function thesenBlock(
  xs: Array<{ id: string; version: number; satz: string; zitat: string }>
): string {
  if (!xs.length) return "(keine)";
  return xs
    .map(t => `- ${t.id}@v${t.version}\n  Satz: ${eineZeile(t.satz)}\n  Zitat: ${eineZeile(t.zitat)}`)
    .join("\n");
}

function definitionsBlock(xs: Array<{ ref: string; definiens: string }>): string {
  if (!xs.length) return "(keine)";
  return xs.map(d => `- ${d.ref}: ${eineZeile(d.definiens)}`).join("\n");
}

function argumenteBlock(
  xs: Array<{ ref: string; praemissen: string[]; folgerung: string }>
): string {
  if (!xs.length) return "(keine)";
  return xs
    .map(a => `- ${a.ref}: ${a.praemissen.join(", ")} → ${a.folgerung}`)
    .join("\n");
}

function eineZeile(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function kandidatenListe(roh: unknown, key: string): unknown[] | string {
  const geparst = rohUndGeparst(roh);
  if (typeof geparst === "string") return geparst;
  const liste = geparst[key];
  if (!Array.isArray(liste)) return `Feld ${key} fehlt oder ist keine Liste`;
  return liste;
}

/** parseModellJson-Ergebnis oder schon ein Objekt. */
function rohUndGeparst(roh: unknown): Record<string, unknown> | string {
  if (typeof roh === "string") {
    const geparst = parseModellJson(roh);
    if (!geparst.ok) return geparst.grund;
    if (!istObjekt(geparst.wert)) return "Die Ausgabe ist kein JSON-Objekt";
    return geparst.wert;
  }
  if (!istObjekt(roh)) return "Die Ausgabe ist kein JSON-Objekt";
  return roh;
}

/**
 * Entfernt das `werk:`-Präfix einer vom Modell genannten Chunk-ID.
 *
 * Der Prompt zeigt jeden Chunk als `[werk:<id>]` (siehe die Chunk-Block-
 * Funktion weiter unten), die Nachschlage-Map ist aber nach der blanken ID
 * geschlüsselt, und das Präfix setzen die Anker-Bauer selbst wieder davor.
 * Ein Modell, das die ID so zurückgibt, wie es sie gelesen hat, ist damit
 * nicht im Unrecht — es wurde bis hierher nur verworfen. Am 25.12.2026 fielen
 * so 8 von 8 Kandidaten des Abschnitts teil-vi-resonanzimperativ mit
 * `chunk-unbekannt` heraus, obwohl alle acht IDs existieren und alle acht im
 * Fenster des Abschnitts liegen (nachgerechnet, Lauf 51866618158).
 */
function blankeChunkId<T extends string | null | undefined>(value: T): T {
  if (typeof value !== "string") return value;
  return (value.startsWith("werk:") ? value.slice("werk:".length) : value) as T;
}

function istObjekt(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function textFeld(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
}

function stringListe(v: unknown): string[] | null {
  if (v == null) return [];
  if (!Array.isArray(v) || v.some(x => typeof x !== "string")) return null;
  return v.map(x => x.trim()).filter(Boolean);
}

function optionalesZitat(
  o: Record<string, unknown>
): { zitat: string; chunk: string } | null | "kaputt" {
  const zitatLeer = o.zitat == null || (typeof o.zitat === "string" && !o.zitat.trim());
  const chunkLeer = o.chunk == null || (typeof o.chunk === "string" && !o.chunk.trim());
  if (zitatLeer && chunkLeer) return null;
  if (zitatLeer || chunkLeer) return "kaputt";
  if (typeof o.zitat !== "string" || typeof o.chunk !== "string") return "kaputt";
  return { zitat: o.zitat.trim(), chunk: blankeChunkId(o.chunk.trim()) };
}

function verworfen(grund: string, hinweis: string): { verworfen: VerworfenEintrag } {
  return { verworfen: { grund, hinweis } };
}

function defRef(begriff: string): string {
  return `DEF-${begriff}@v1`;
}

function begriffVon(ref: string): string | null {
  const m = DEF_REF_RE.exec(ref);
  if (!m?.[1]) return null;
  return m[1].slice("DEF-".length);
}
