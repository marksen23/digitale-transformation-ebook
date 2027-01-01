/**
 * schema.ts — Datensätze des Begründungsgangs (Apparat).
 *
 * Acht Objekttypen unter content/metawerk/apparat/. Die Prosa des Metawerks
 * (Impulse, Resonanzen, Bestimmungen, Formprinzipien) bleibt unberührt.
 * Gemeinsame Metadaten folgen dem Metawerk: status, vorlaeufig, herkunft,
 * model, content_hash, audit_trail, anker_fingerprints.
 *
 * `art` auf einer These ist die Satzart (grundsatz | these | folgerung |
 * abgrenzung), nicht die Objektart. Die Objektart steht im Ordner und im
 * Feld `kind`, das nicht ins Frontmatter geschrieben wird.
 */
import { stringify as stringifyYaml } from "yaml";
import {
  HINWEIS_ACTOR,
  HINWEIS_NOTIZ_PREFIX,
  STATUS,
  canTransition,
  contentHashFor,
  type AnkerFingerprints,
  type AuditEvent,
  type Status,
} from "../lib/schema.js";
import { section, splitFrontmatter } from "../lib/spec.js";

// ─── Vokabular ──────────────────────────────────────────────────────────────

const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";

export type ApparatKind =
  | "these"
  | "definition"
  | "argument"
  | "quelle"
  | "einwand"
  | "erwiderung"
  | "befund"
  | "offen";

export const APPARAT_HERKUNFT = [
  "werk-zitat",
  "human-redaktion",
  "meta-rekonstruktion",
  "modell-einwand",
] as const;
export type ApparatHerkunft = (typeof APPARAT_HERKUNFT)[number];

export const HERKUNFT_FUER: Record<ApparatKind, readonly ApparatHerkunft[]> = {
  these: ["werk-zitat", "human-redaktion", "meta-rekonstruktion"],
  definition: ["werk-zitat", "human-redaktion", "meta-rekonstruktion"],
  argument: ["human-redaktion", "meta-rekonstruktion"],
  quelle: ["werk-zitat", "human-redaktion", "meta-rekonstruktion"],
  einwand: ["modell-einwand", "human-redaktion"],
  erwiderung: ["human-redaktion", "meta-rekonstruktion"],
  befund: ["meta-rekonstruktion"],
  offen: ["human-redaktion", "meta-rekonstruktion"],
};

export const SATZ_ART = [
  "grundsatz",
  "these",
  "folgerung",
  "abgrenzung",
] as const;
export type SatzArt = (typeof SATZ_ART)[number];

/** Kennzeichnung eines maschinellen Vorschlags. Ein Grundsatz ist das nicht. */
export const VORSCHLAG = ["ausgangssatz"] as const;
export type Vorschlag = (typeof VORSCHLAG)[number];

export const SCHLUSSFORM = [
  "deduktiv",
  "abduktiv",
  "transzendental",
  "analogisch",
] as const;
export type Schlussform = (typeof SCHLUSSFORM)[number];

export const DEFINITIONSART = [
  "nominal",
  "real",
  "abgrenzend",
  "gebrauch",
] as const;
export type Definitionsart = (typeof DEFINITIONSART)[number];

export const QUELLEN_TYP = [
  "werk",
  "korpus",
  "erkenntnis",
  "literatur",
] as const;
export type QuellenTyp = (typeof QUELLEN_TYP)[number];

export const EINWAND_ART = [
  "gegen-praemisse",
  "gegen-schluss",
  "gegen-deutung",
  "gegen-zitat",
] as const;
export type EinwandArt = (typeof EINWAND_ART)[number];

export const EINWAND_ROLLE = [
  "gegenposition",
  "grenzfall",
  "selbstkritik",
] as const;
export type EinwandRolle = (typeof EINWAND_ROLLE)[number];

/**
 * Prüfarten. `z3` und `lean` sind keine Prüfart: das Werkzeug heißt im
 * Befund `werkzeug: z3`, die Frage heißt `formale-gueltigkeit` oder
 * `grundsatz-konsistenz`. `extraktion` ist das Laufprotokoll, kein Urteil.
 */
export const PRUEFART = [
  "zitat-treue",
  "zirkelschluss",
  "zirkeldefinition",
  "schema",
  "literatur-kennung",
  "referenz",
  "extraktion",
  "formale-gueltigkeit",
  "grundsatz-konsistenz",
  "kohaerenz",
] as const;
export type Pruefart = (typeof PRUEFART)[number];

/**
 * Nie „bewiesen“ oder „wahr“. Ein bestandener Gang ist gültig relativ zu
 * seinen Prämissen. `gueltig-relativ` ist der M1-Wert.
 * `gueltig-relativ-zu-praemissen` ist das Ergebnis einer bestätigten
 * Z3-Prüfung (M3): unerfüllbar ist Prämissen ∧ ¬Folgerung, nichts weiter.
 */
export const BEFUND_ERGEBNIS = [
  "gueltig-relativ",
  "gueltig-relativ-zu-praemissen",
  "nicht-gueltig",
  "offen",
] as const;

/** Notation einer Formalisierung. `z3` und `lean` sind keine Notation. */
export const FORMALISIERUNG_NOTATION = [
  "argumentkarte",
  "aussagenlogik",
  "modallogik",
] as const;
export type FormalisierungNotation = (typeof FORMALISIERUNG_NOTATION)[number];
export type BefundErgebnis = (typeof BEFUND_ERGEBNIS)[number];

export const ID_RE: Record<ApparatKind, RegExp> = {
  these: new RegExp(`^THS-${SLUG}$`),
  definition: new RegExp(`^DEF-${SLUG}$`),
  argument: new RegExp(`^ARG-${SLUG}$`),
  quelle: new RegExp(`^QLL-${SLUG}$`),
  einwand: new RegExp(`^EIN-${SLUG}$`),
  erwiderung: new RegExp(`^ERW-${SLUG}$`),
  befund: new RegExp(`^PRF-${SLUG}$`),
  offen: new RegExp(`^OPP-${SLUG}$`),
};

export const THESE_REF_RE = new RegExp(`^(THS-${SLUG})@v([1-9]\\d*)$`);
export const DEF_REF_RE = new RegExp(`^(DEF-${SLUG})@v([1-9]\\d*)$`);
export const ARG_REF_RE = new RegExp(`^(ARG-${SLUG})@v([1-9]\\d*)$`);

/** Actor, die einen Status nicht wechseln und nichts bestätigen dürfen. */
export const MASCHINEN_ACTOR = new Set([
  "system",
  "metawerk-pipeline",
  "apparat-pilot",
]);

/** Ein Name, der weder leer ist noch zu den Maschinen-Kennungen gehört. */
export function istMenschlicherActor(actor: string | null | undefined): boolean {
  const name = actor?.trim() ?? "";
  return name.length > 0 && !MASCHINEN_ACTOR.has(name);
}

/**
 * Wirft, wenn der Actor fehlt oder eine Maschinen-Kennung ist.
 * Review und Bestätigung rufen das auf, bevor irgendetwas geschrieben wird.
 */
export function verlangeMenschlichenActor(actor: string | undefined): string {
  const name = actor?.trim() ?? "";
  if (!istMenschlicherActor(name)) {
    throw new Error(
      name
        ? `„${name}" darf keinen Apparat prüfen oder bestätigen (${[...MASCHINEN_ACTOR].join(", ")})`
        : "--actor fehlt: eine Prüfung oder Bestätigung braucht den Namen eines Menschen"
    );
  }
  return name;
}

const VERBOTENE_STATUS =
  /^(final|fertig|abgeschlossen|vollendet|kanonisch|endgueltig|endgültig|bewiesen)$/i;

export function versionsRef(id: string, version: number): string {
  return `${id}@v${version}`;
}

/** Pfad relativ zum Ordner `apparat/`, Schrägstriche. README und Fremdes: null. */
export function apparatKindForRel(rel: string): ApparatKind | null {
  const rest = rel.replace(/\\/g, "/").replace(/^\.\//, "");
  if (/^thesen\/THS-[a-z0-9-]+\/v[1-9]\d*\.md$/.test(rest)) return "these";
  if (/^definitionen\/DEF-[a-z0-9-]+\/v[1-9]\d*\.md$/.test(rest))
    return "definition";
  if (/^argumente\/ARG-[a-z0-9-]+\/v[1-9]\d*\.md$/.test(rest))
    return "argument";
  if (/^quellen\/QLL-[a-z0-9-]+\.md$/.test(rest)) return "quelle";
  if (/^einwaende\/EIN-[a-z0-9-]+\.md$/.test(rest)) return "einwand";
  if (/^erwiderungen\/ERW-[a-z0-9-]+\.md$/.test(rest)) return "erwiderung";
  if (/^befunde\/PRF-[a-z0-9-]+\.json$/.test(rest)) return "befund";
  if (/^offen\/OPP-[a-z0-9-]+\.md$/.test(rest)) return "offen";
  return null;
}

export function apparatArtForFile(f: string): ApparatKind | null {
  const n = f.replace(/\\/g, "/");
  const prefix = "content/metawerk/apparat/";
  if (!n.startsWith(prefix)) return null;
  return apparatKindForRel(n.slice(prefix.length));
}

// ─── Hash (gleiche Konvention wie der Resonanz-Korpus und das Metawerk) ────

export function hashThese(satz: string, zitat: string): string {
  return contentHashFor(zitat.trim(), satz.trim());
}
/**
 * Eine bestätigte Stelle ist append-only eine NEUE Quelle: dieselbe ID
 * umzuschreiben wäre eine gefälschte Bestätigung. Die Nachfolge steckt deshalb
 * allein in der ID — und sie steht hier, weil zwei Stellen sie brauchen:
 * `planeStelle` schreibt sie, der Export löst sie auf. Zwei Schreibweisen an
 * zwei Orten sind genau der Bruch aus CLAUDE.md #25.
 */
export const BESTAETIGUNG_SUFFIX = "-bestaetigt";

/** Die ID, unter der die Bestätigung einer Quelle steht. */
export function bestaetigungsId(quellId: string): string {
  return `${quellId}${BESTAETIGUNG_SUFFIX}`;
}

/** Die bestätigte Quelle hinter einer Bestätigung, oder null. */
export function bestaetigteQuelle(id: string): string | null {
  return id.endsWith(BESTAETIGUNG_SUFFIX) ? id.slice(0, -BESTAETIGUNG_SUFFIX.length) : null;
}

export function hashText(text: string): string {
  return contentHashFor("", text.trim());
}
/** Prüfarten, deren Ergebnis allein aus Eingabe und Werkzeug folgt. */
export const FORMALE_PRUEFARTEN: readonly string[] = ["formale-gueltigkeit", "grundsatz-konsistenz"];

type BefundKern = Pick<
  BefundRecord,
  "pruefart" | "ziel" | "eingabe_hash" | "werkzeug" | "werkzeug_version"
>;

/**
 * Woran man erkennt, dass eine formale Prüfung schon einmal gerechnet wurde:
 * dieselbe Prüfart am selben Ziel mit derselben Eingabe und demselben Werkzeug.
 * Die ID taugt dafür nicht, sie trägt den Zeitstempel des Laufs. Diese Stelle
 * teilen der Schreibweg (`pruefen --schreiben`) und die Validierung
 * (`befund-doppelt`); zwei Fassungen der Regel wären der Bruch, den sie verhindert.
 */
export function befundSchluessel(b: BefundKern): string {
  return JSON.stringify([b.pruefart, b.ziel, b.eingabe_hash, b.werkzeug, b.werkzeug_version]);
}

export interface VorhandenerBefund {
  befund: BefundRecord;
  /** Der Befund im Bestand, der dieselbe Prüfung schon trägt. */
  bestehend: BefundRecord;
}

/**
 * Teilt frisch gerechnete Befunde in neue und solche, die der Bestand schon
 * hat. Auch ein verworfener Befund zählt als vorhanden: dieselbe Eingabe ergäbe
 * denselben Befund noch einmal, und der Apparat kann nichts löschen.
 */
export function trenneVorhandene(
  gerechnet: readonly BefundRecord[],
  bestand: readonly BefundRecord[]
): { neu: BefundRecord[]; vorhanden: VorhandenerBefund[] } {
  const bekannt = new Map<string, BefundRecord>();
  for (const b of bestand) {
    if (!FORMALE_PRUEFARTEN.includes(b.pruefart)) continue;
    const key = befundSchluessel(b);
    if (!bekannt.has(key)) bekannt.set(key, b);
  }
  const neu: BefundRecord[] = [];
  const vorhanden: VorhandenerBefund[] = [];
  for (const b of gerechnet) {
    const bestehend = FORMALE_PRUEFARTEN.includes(b.pruefart) ? bekannt.get(befundSchluessel(b)) : undefined;
    if (bestehend) vorhanden.push({ befund: b, bestehend });
    else neu.push(b);
  }
  return { neu, vorhanden };
}

/** Formale Befunde, die eine Prüfung ein zweites Mal tragen. Der erste nach ID bleibt. */
export function doppelteBefunde(
  bestand: readonly BefundRecord[]
): { id: string; erster: string }[] {
  const erste = new Map<string, string>();
  const out: { id: string; erster: string }[] = [];
  for (const b of [...bestand].sort((a, c) => (a.id < c.id ? -1 : a.id > c.id ? 1 : 0))) {
    if (!FORMALE_PRUEFARTEN.includes(b.pruefart)) continue;
    const key = befundSchluessel(b);
    const erster = erste.get(key);
    if (erster) out.push({ id: b.id, erster });
    else erste.set(key, b.id);
  }
  return out;
}

export function hashBefund(
  b: Pick<
    BefundRecord,
    | "pruefart"
    | "ergebnis"
    | "werkzeug"
    | "werkzeug_version"
    | "eingabe_hash"
    | "ziel"
  >
): string {
  const payload = [
    b.pruefart,
    b.ergebnis,
    b.werkzeug,
    b.werkzeug_version,
    b.eingabe_hash,
    b.ziel,
  ].join("\n");
  return contentHashFor("befund", payload);
}

// ─── Datensätze ─────────────────────────────────────────────────────────────

export interface StelleAngabe {
  angabe: string;
  bestaetigt_von: string | null;
}

export interface FormelBlock {
  /** Dieselbe Reihenfolge wie `praemissen` des Arguments. */
  praemissen: string[];
  folgerung: string;
}

export interface Formalisierung {
  /**
   * `argumentkarte` ohne Formeln, oder `aussagenlogik` / `modallogik` mit
   * `formeln`. `z3` und `lean` weist der Validator ab: Z3 ist das Werkzeug,
   * nicht die Notation.
   */
  notation: string;
  lesart: string;
  /** Bleibt null, bis ein Mensch die Lesart bestätigt. Eine Bestätigung ist kein Beweis. */
  lesart_bestaetigt_von: string | null;
  /** Nur bei `aussagenlogik` und `modallogik`. */
  formeln?: FormelBlock;
}

/** Formalisierter Grundsatz. Nur bei `art: grundsatz`, und nur als Angabe, nicht als Beweis. */
export interface FormelAngabe {
  notation: string;
  ausdruck: string;
  lesart: string;
  lesart_bestaetigt_von: string | null;
}

export type AussagenGegenmodell = {
  art: "aussagenlogik";
  /** Atom → Wahrheitswert. Schlüssel alphabetisch. */
  belegung: Record<string, boolean>;
};

export type ModalGegenmodell = {
  art: "modallogik";
  welten: string[];
  auswertungswelt: string;
  zugang: Array<[string, string]>;
  /** Atom → Welt → Wahrheitswert. */
  belegung: Record<string, Record<string, boolean>>;
};

export type Gegenmodell = AussagenGegenmodell | ModalGegenmodell;

/**
 * Widerspruchskandidat der Kohärenzprüfung (M6). Liegt am Befund, nicht
 * im `content_hash`. `ergebnis` bleibt `offen`: Markus entscheidet.
 */
export interface KohaerenzAnhang {
  art: "werk" | "korpus" | "these" | string;
  gegen: string;
  these_satz: string;
  gegen_satz: string;
  hinweis: string;
  /** Live-Lauf: ob Gemini und Claude denselben Kandidaten nannten. Heuristik: `heuristik`. */
  uebereinstimmung: "heuristik" | "beide" | "einer" | "keine" | string;
}

/**
 * Was Z3 gerechnet hat. Liegt am Befund, nicht im `content_hash` — wie das
 * Extraktionsprotokoll. `lesart: unbestaetigt` heißt: die Rechnung zählt
 * nicht als bestätigter formaler Befund, `ergebnis` bleibt `offen`.
 */
export interface Z3Anhang {
  lesart: "bestaetigt" | "unbestaetigt" | string;
  rechnung: "gueltig-relativ-zu-praemissen" | "nicht-gueltig" | "offen" | string;
  hinweis: string;
  notation: string;
  formeln: FormelBlock;
  /** Bei der Grundsatz-Konsistenz die beteiligten THS-…@vN, sortiert. */
  beteiligte?: string[];
  gegenmodell?: Gegenmodell;
}

interface Gemeinsam {
  id: string;
  vorlaeufig: boolean;
  ts: string;
  herkunft: string;
  model: string;
  status: string;
  apparatprinzipien_version: number;
  content_hash: string;
  audit_trail: AuditEvent[] | null;
  anker: string[];
  anker_fingerprints?: AnkerFingerprints;
  werk_anker?: string;
  zitat?: string;
}

interface Versionsspur {
  slug: string;
  version: number;
  vorgaenger: string | null;
}

export interface TheseRecord extends Gemeinsam, Versionsspur {
  kind: "these";
  /** Satzart, nicht Objektart. */
  art: string;
  /**
   * Gesetzt, wenn die These ein Vorschlag für einen Ausgangssatz ist.
   * `art` bleibt `these`. Den Grundsatz setzt ein Mensch.
   */
  vorschlag?: Vorschlag;
  spannungen: string[];
  quelle?: string;
  /** Gesetzt nur bei `art: grundsatz`, wenn der Satz formalisiert ist. */
  formel?: FormelAngabe;
  satz: string;
  zitat: string;
}

/** Laufprotokoll einer Extraktion. Hängt am Befund mit `pruefart: extraktion`. */
export interface ExtraktionsProtokoll {
  dienst: "thesen" | "begriffe" | "argumente" | "einwaende";
  prompt_version: number;
  /** Dasselbe wie `model` am Befund. `keines`, wenn kein Modell geantwortet hat. */
  modell: string;
  tokens_eingabe: number;
  tokens_ausgabe: number;
  /** Die Wrapper liefern keine Provider-Zahlen. Länge/4, siehe budget.ts. */
  tokens_quelle: "schaetzung";
  aufrufe: number;
  /** THS-…@vN oder DEF-…@vN, die dieser Lauf geschrieben hat. */
  angenommen: string[];
  verworfen: Array<{ grund: string; hinweis: string }>;
  budget_max_aufrufe: number;
  budget_max_tokens: number;
  budget_erreicht: boolean;
}

export interface DefinitionRecord extends Gemeinsam, Versionsspur {
  kind: "definition";
  begriff: string;
  definitionsart: string;
  verwendete_termini: string[];
  definiens: string;
}

export interface ArgumentRecord extends Gemeinsam, Versionsspur {
  kind: "argument";
  schlussform: string;
  praemissen: string[];
  folgerung: string;
  formalisierung: Formalisierung | null;
  befunde: string[];
  einwaende: string[];
  spannungen: string[];
  karte: string;
}

export interface QuelleRecord extends Gemeinsam {
  kind: "quelle";
  typ: string;
  korpus_id?: string;
  erkenntnis_id?: string;
  philosoph?: string;
  titel?: string;
  jahr?: number;
  doi?: string;
  isbn?: string;
  stelle: StelleAngabe | null;
  geprueft_von: string | null;
  nachweis: string;
}

export interface EinwandRecord extends Gemeinsam {
  kind: "einwand";
  ziel: string;
  art: string;
  rolle: string;
  steelman: string;
}

export interface ErwiderungRecord extends Gemeinsam {
  kind: "erwiderung";
  einwand: string;
  text: string;
}

export interface BefundRecord {
  kind: "befund";
  id: string;
  pruefart: string;
  ergebnis: string;
  werkzeug: string;
  werkzeug_version: string;
  eingabe_hash: string;
  reproduzierbar: boolean;
  ziel: string;
  vorlaeufig: boolean;
  ts: string;
  herkunft: string;
  model: string;
  status: string;
  apparatprinzipien_version: number;
  content_hash: string;
  audit_trail: AuditEvent[] | null;
  /** Nur bei `pruefart: extraktion`. Ein M1-Befund hat das Feld nicht. */
  protokoll?: ExtraktionsProtokoll;
  /** Nur bei `formale-gueltigkeit` und `grundsatz-konsistenz`. */
  z3?: Z3Anhang;
  /** Nur bei `pruefart: kohaerenz`. */
  kohaerenz?: KohaerenzAnhang;
}

export interface OffenRecord extends Gemeinsam {
  kind: "offen";
  thesen: string[];
  spannungen: string[];
  frage: string;
}

export type ApparatRecord =
  | TheseRecord
  | DefinitionRecord
  | ArgumentRecord
  | QuelleRecord
  | EinwandRecord
  | ErwiderungRecord
  | BefundRecord
  | OffenRecord;

export interface ApparatDatei<T extends ApparatRecord = ApparatRecord> {
  file: string;
  /** Pfad relativ zum Apparat-Wurzelordner, mit `/`. */
  rel: string;
  text: string;
  /** Frontmatter, bei Befunden das JSON-Objekt. Der Validator prüft Typen daran, nicht an der bereits umgegossenen Sicht. */
  fm: Record<string, unknown>;
  rec: T;
}

// ─── Lesen ──────────────────────────────────────────────────────────────────

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function strOpt(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}
function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : Number.NaN;
}
function bool(v: unknown): boolean {
  return v === true;
}
function strList(v: unknown): string[] {
  return Array.isArray(v) && v.every(x => typeof x === "string")
    ? (v as string[])
    : [];
}
function strOrNull(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return typeof v === "string" ? v : null;
}

function fingerprints(v: unknown): AnkerFingerprints | undefined {
  if (v == null || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: AnkerFingerprints = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const fp = (raw as Record<string, unknown>).fp;
    const anfang = (raw as Record<string, unknown>).anfang;
    if (typeof fp === "string" && typeof anfang === "string")
      out[k] = { fp, anfang };
  }
  return Object.keys(out).length ? out : undefined;
}

function audit(v: unknown): AuditEvent[] | null {
  if (!Array.isArray(v)) return null;
  return v as AuditEvent[];
}

function stelle(v: unknown): StelleAngabe | null {
  if (v == null) return null;
  if (typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  return {
    angabe: typeof o.angabe === "string" ? o.angabe : "",
    bestaetigt_von:
      typeof o.bestaetigt_von === "string" ? o.bestaetigt_von : null,
  };
}

function lesartVon(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return typeof v === "string" ? v : null;
}

function formelBlock(v: unknown): FormelBlock | undefined {
  if (v == null || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const praemissen = Array.isArray(o.praemissen)
    ? o.praemissen.map(x => (typeof x === "string" ? x : ""))
    : [];
  return {
    praemissen,
    folgerung: typeof o.folgerung === "string" ? o.folgerung : "",
  };
}

function formelAngabe(v: unknown): FormelAngabe | undefined {
  if (v == null) return undefined;
  if (typeof v !== "object" || Array.isArray(v)) {
    return { notation: "", ausdruck: "", lesart: "", lesart_bestaetigt_von: null };
  }
  const o = v as Record<string, unknown>;
  return {
    notation: str(o.notation),
    ausdruck: str(o.ausdruck),
    lesart: str(o.lesart),
    lesart_bestaetigt_von: lesartVon(o.lesart_bestaetigt_von),
  };
}

function formalisierung(v: unknown): Formalisierung | null {
  if (v == null || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const formeln = "formeln" in o ? formelBlock(o.formeln) : undefined;
  return {
    notation: str(o.notation),
    lesart: str(o.lesart),
    lesart_bestaetigt_von: lesartVon(o.lesart_bestaetigt_von),
    ...(formeln ? { formeln } : {}),
  };
}

function gemeinsam(fm: Record<string, unknown>): Gemeinsam {
  const fp = fingerprints(fm.anker_fingerprints);
  return {
    id: str(fm.id),
    vorlaeufig: bool(fm.vorlaeufig),
    ts: str(fm.ts),
    herkunft: str(fm.herkunft),
    model: str(fm.model),
    status: str(fm.status),
    apparatprinzipien_version: num(fm.apparatprinzipien_version),
    content_hash: str(fm.content_hash),
    audit_trail: audit(fm.audit_trail),
    anker: strList(fm.anker),
    ...(fp ? { anker_fingerprints: fp } : {}),
    ...(strOpt(fm.werk_anker) ? { werk_anker: str(fm.werk_anker) } : {}),
    ...(typeof fm.zitat === "string" ? { zitat: fm.zitat } : {}),
  };
}

function versionsspur(fm: Record<string, unknown>): Versionsspur {
  return {
    slug: str(fm.slug),
    version: num(fm.version),
    vorgaenger:
      fm.vorgaenger === null
        ? null
        : (strOpt(fm.vorgaenger) ??
          (typeof fm.vorgaenger === "string" ? fm.vorgaenger : null)),
  };
}

export function parseThese(md: string): TheseRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "these",
    ...gemeinsam(fm),
    ...versionsspur(fm),
    art: str(fm.art),
    ...(fm.vorschlag === "ausgangssatz" ? { vorschlag: "ausgangssatz" as const } : {}),
    ...(fm.formel != null ? { formel: formelAngabe(fm.formel) } : {}),
    spannungen: strList(fm.spannungen),
    ...(strOpt(fm.quelle) ? { quelle: str(fm.quelle) } : {}),
    satz: section(body, "Satz"),
    zitat: section(body, "Zitat"),
  };
}

export function parseDefinition(md: string): DefinitionRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "definition",
    ...gemeinsam(fm),
    ...versionsspur(fm),
    begriff: str(fm.begriff),
    definitionsart: str(fm.definitionsart),
    verwendete_termini: strList(fm.verwendete_termini),
    definiens: section(body, "Definiens"),
    ...(section(body, "Zitat") ? { zitat: section(body, "Zitat") } : {}),
  };
}

export function parseArgument(md: string): ArgumentRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "argument",
    ...gemeinsam(fm),
    ...versionsspur(fm),
    schlussform: str(fm.schlussform),
    praemissen: strList(fm.praemissen),
    folgerung: str(fm.folgerung),
    formalisierung:
      fm.formalisierung == null ? null : formalisierung(fm.formalisierung),
    befunde: strList(fm.befunde),
    einwaende: strList(fm.einwaende),
    spannungen: strList(fm.spannungen),
    karte: section(body, "Karte"),
  };
}

export function parseQuelle(md: string): QuelleRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "quelle",
    ...gemeinsam(fm),
    typ: str(fm.typ),
    ...(strOpt(fm.korpus_id) ? { korpus_id: str(fm.korpus_id) } : {}),
    ...(strOpt(fm.erkenntnis_id)
      ? { erkenntnis_id: str(fm.erkenntnis_id) }
      : {}),
    ...(strOpt(fm.philosoph) ? { philosoph: str(fm.philosoph) } : {}),
    ...(strOpt(fm.titel) ? { titel: str(fm.titel) } : {}),
    ...(typeof fm.jahr === "number" ? { jahr: fm.jahr } : {}),
    ...(typeof fm.doi === "string" ? { doi: fm.doi } : {}),
    ...(typeof fm.isbn === "string" ? { isbn: fm.isbn } : {}),
    stelle: stelle(fm.stelle),
    geprueft_von: strOrNull(fm.geprueft_von),
    nachweis: section(body, "Nachweis"),
  };
}

export function parseEinwand(md: string): EinwandRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "einwand",
    ...gemeinsam(fm),
    ziel: str(fm.ziel),
    art: str(fm.art),
    rolle: str(fm.rolle),
    steelman: section(body, "Steelman"),
  };
}

export function parseErwiderung(md: string): ErwiderungRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "erwiderung",
    ...gemeinsam(fm),
    einwand: str(fm.einwand),
    text: section(body, "Erwiderung"),
  };
}

export function parseOffen(md: string): OffenRecord {
  const { fm, body } = splitFrontmatter(md);
  return {
    kind: "offen",
    ...gemeinsam(fm),
    thesen: strList(fm.thesen),
    spannungen: strList(fm.spannungen),
    frage: section(body, "Frage"),
  };
}

export function parseBefund(json: string): {
  rec: BefundRecord;
  fm: Record<string, unknown>;
} {
  const fm = JSON.parse(json) as Record<string, unknown>;
  const protokoll = liesProtokoll(fm.protokoll);
  const z3 = liesZ3(fm.z3);
  const kohaerenz = liesKohaerenz(fm.kohaerenz);
  const rec: BefundRecord = {
    kind: "befund",
    id: str(fm.id),
    pruefart: str(fm.pruefart),
    ergebnis: str(fm.ergebnis),
    werkzeug: str(fm.werkzeug),
    werkzeug_version: str(fm.werkzeug_version),
    eingabe_hash: str(fm.eingabe_hash),
    reproduzierbar: fm.reproduzierbar === true,
    ziel: str(fm.ziel),
    vorlaeufig: bool(fm.vorlaeufig),
    ts: str(fm.ts),
    herkunft: str(fm.herkunft),
    model: str(fm.model),
    status: str(fm.status),
    apparatprinzipien_version: num(fm.apparatprinzipien_version),
    content_hash: str(fm.content_hash),
    audit_trail: audit(fm.audit_trail),
    ...(protokoll ? { protokoll } : {}),
    ...(z3 ? { z3 } : {}),
    ...(kohaerenz ? { kohaerenz } : {}),
  };
  return { rec, fm };
}

function liesKohaerenz(v: unknown): KohaerenzAnhang | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.art !== "string" || typeof o.gegen !== "string") return undefined;
  if (typeof o.these_satz !== "string" || typeof o.gegen_satz !== "string") return undefined;
  if (typeof o.hinweis !== "string" || typeof o.uebereinstimmung !== "string") return undefined;
  return {
    art: o.art,
    gegen: o.gegen,
    these_satz: o.these_satz,
    gegen_satz: o.gegen_satz,
    hinweis: o.hinweis,
    uebereinstimmung: o.uebereinstimmung,
  };
}

function liesZ3(v: unknown): Z3Anhang | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const formeln = formelBlock(o.formeln) ?? { praemissen: [], folgerung: "" };
  const gegen = liesGegenmodell(o.gegenmodell);
  const beteiligte = Array.isArray(o.beteiligte)
    ? o.beteiligte.filter((x): x is string => typeof x === "string")
    : undefined;
  return {
    lesart: typeof o.lesart === "string" ? o.lesart : "",
    rechnung: typeof o.rechnung === "string" ? o.rechnung : "",
    hinweis: typeof o.hinweis === "string" ? o.hinweis : "",
    notation: typeof o.notation === "string" ? o.notation : "",
    formeln,
    ...(beteiligte ? { beteiligte } : {}),
    ...(gegen ? { gegenmodell: gegen } : {}),
  };
}

function boolMap(v: unknown): Record<string, boolean> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, boolean> = {};
  for (const [k, wert] of Object.entries(v as Record<string, unknown>)) {
    if (typeof wert !== "boolean") return null;
    out[k] = wert;
  }
  return out;
}

function liesGegenmodell(v: unknown): Gegenmodell | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (o.art === "aussagenlogik") {
    const belegung = boolMap(o.belegung);
    if (!belegung) return undefined;
    return { art: "aussagenlogik", belegung };
  }
  if (o.art !== "modallogik") return undefined;
  if (!Array.isArray(o.welten) || o.welten.some(x => typeof x !== "string")) return undefined;
  if (typeof o.auswertungswelt !== "string") return undefined;
  if (!Array.isArray(o.zugang)) return undefined;
  const zugang: Array<[string, string]> = [];
  for (const paar of o.zugang) {
    if (!Array.isArray(paar) || paar.length !== 2) return undefined;
    if (typeof paar[0] !== "string" || typeof paar[1] !== "string") return undefined;
    zugang.push([paar[0], paar[1]]);
  }
  if (!o.belegung || typeof o.belegung !== "object" || Array.isArray(o.belegung)) return undefined;
  const belegung: Record<string, Record<string, boolean>> = {};
  for (const [atom, welten] of Object.entries(o.belegung as Record<string, unknown>)) {
    const map = boolMap(welten);
    if (!map) return undefined;
    belegung[atom] = map;
  }
  return {
    art: "modallogik",
    welten: o.welten as string[],
    auswertungswelt: o.auswertungswelt,
    zugang,
    belegung,
  };
}

function liesProtokoll(v: unknown): ExtraktionsProtokoll | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (
    o.dienst !== "thesen" &&
    o.dienst !== "begriffe" &&
    o.dienst !== "argumente" &&
    o.dienst !== "einwaende"
  ) {
    return undefined;
  }
  if (typeof o.modell !== "string" || !o.modell) return undefined;
  if (o.tokens_quelle !== "schaetzung") return undefined;
  const zahlen = [
    "tokens_eingabe",
    "tokens_ausgabe",
    "aufrufe",
    "prompt_version",
    "budget_max_aufrufe",
    "budget_max_tokens",
  ] as const;
  for (const k of zahlen) {
    if (!Number.isInteger(o[k]) || (o[k] as number) < 0) return undefined;
  }
  if (typeof o.budget_erreicht !== "boolean") return undefined;
  if (!Array.isArray(o.angenommen) || o.angenommen.some(x => typeof x !== "string")) {
    return undefined;
  }
  if (!Array.isArray(o.verworfen)) return undefined;
  const verworfen: ExtraktionsProtokoll["verworfen"] = [];
  for (const eintrag of o.verworfen) {
    if (!eintrag || typeof eintrag !== "object" || Array.isArray(eintrag)) return undefined;
    const e = eintrag as Record<string, unknown>;
    if (typeof e.grund !== "string" || !e.grund || typeof e.hinweis !== "string") return undefined;
    verworfen.push({ grund: e.grund, hinweis: e.hinweis });
  }
  return {
    dienst: o.dienst,
    prompt_version: o.prompt_version as number,
    modell: o.modell,
    tokens_eingabe: o.tokens_eingabe as number,
    tokens_ausgabe: o.tokens_ausgabe as number,
    tokens_quelle: "schaetzung",
    aufrufe: o.aufrufe as number,
    angenommen: o.angenommen as string[],
    verworfen,
    budget_max_aufrufe: o.budget_max_aufrufe as number,
    budget_max_tokens: o.budget_max_tokens as number,
    budget_erreicht: o.budget_erreicht,
  };
}

// ─── Schreiben ──────────────────────────────────────────────────────────────

function fmBlock(obj: object): string {
  const defined: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) defined[k] = v;
  return `---\n${stringifyYaml(defined, { lineWidth: 0 }).trimEnd()}\n---\n`;
}

export function renderThese(r: TheseRecord): string {
  const { satz, zitat, kind: _k, ...fm } = r;
  return `${fmBlock(fm)}\n## Satz\n\n${satz.trim()}\n\n## Zitat\n\n${zitat.trim()}\n`;
}

export function renderDefinition(r: DefinitionRecord): string {
  const { definiens, zitat, kind: _k, ...fm } = r;
  const quote = zitat?.trim() ? `\n\n## Zitat\n\n${zitat.trim()}\n` : "\n";
  return `${fmBlock(fm)}\n## Definiens\n\n${definiens.trim()}${quote}`;
}

export function renderArgument(r: ArgumentRecord): string {
  const { karte, kind: _k, ...fm } = r;
  return `${fmBlock(fm)}\n## Karte\n\n${karte.trim()}\n`;
}

export function renderQuelle(r: QuelleRecord): string {
  const { nachweis, kind: _k, ...fm } = r;
  return `${fmBlock(fm)}\n## Nachweis\n\n${nachweis.trim()}\n`;
}

export function renderEinwand(r: EinwandRecord): string {
  const { steelman, kind: _k, ...fm } = r;
  return `${fmBlock(fm)}\n## Steelman\n\n${steelman.trim()}\n`;
}

export function renderErwiderung(r: ErwiderungRecord): string {
  const { text, kind: _k, ...fm } = r;
  return `${fmBlock(fm)}\n## Erwiderung\n\n${text.trim()}\n`;
}

export function renderOffen(r: OffenRecord): string {
  const { frage, kind: _k, ...fm } = r;
  return `${fmBlock(fm)}\n## Frage\n\n${frage.trim()}\n`;
}

export function renderBefund(r: BefundRecord): string {
  const { kind: _k, ...fm } = r;
  return `${JSON.stringify(fm, null, 2)}\n`;
}

// ─── Audit ──────────────────────────────────────────────────────────────────

export interface AuditProblem {
  regel: string;
  detail: string;
}

/**
 * Dieselbe Kette wie im Metawerk: created, dann nur erlaubte Übergänge,
 * Hash wandert ausschließlich über korrektur-Events mit. Ein Statuswechsel
 * braucht einen Menschen — die Pipeline und der Pilot-Actor zählen nicht.
 */
export function auditProbleme(
  id: string,
  status: string,
  hash: string,
  trail: AuditEvent[] | null
): AuditProblem[] {
  const out: AuditProblem[] = [];
  const add = (regel: string, detail: string) => out.push({ regel, detail });
  if (!trail || trail.length === 0) {
    add("audit", `${id}: audit_trail fehlt`);
    return out;
  }
  const first = trail[0];
  if (!first || first.event !== "created")
    add("audit", `${id}: erstes Audit-Event ist nicht „created“`);
  let cur = "raw";
  let curHash = first?.content_hash;
  for (const ev of trail.slice(1)) {
    if (!ev || typeof ev !== "object") {
      add("audit", `${id}: Audit-Event ist kein Objekt`);
      continue;
    }
    if (ev.event === "korrektur") {
      if (!ev.actor) add("audit", `${id}: korrektur braucht einen actor`);
      if (!ev.content_hash)
        add("audit", `${id}: korrektur braucht den neuen content_hash`);
      if (!ev.notiz) add("audit", `${id}: korrektur braucht eine notiz`);
      curHash = ev.content_hash;
      continue;
    }
    if (ev.event === "hinweis") {
      if (ev.actor !== HINWEIS_ACTOR)
        add("audit", `${id}: Prüfhinweis trägt den actor ${HINWEIS_ACTOR}`);
      if (!ev.notiz?.startsWith(HINWEIS_NOTIZ_PREFIX))
        add("audit", `${id}: Prüfhinweis braucht die Meta-Verarbeitungs-Notiz`);
      continue;
    }
    if (ev.event !== "status-changed") {
      add("audit", `${id}: unbekanntes Audit-Event ${String(ev.event)}`);
      continue;
    }
    if (ev.from !== cur)
      add(
        "audit",
        `${id}: status-changed.from ${ev.from} ≠ vorheriger Status ${cur}`
      );
    const to = ev.to ?? "";
    if (
      !STATUS.includes(to as Status) ||
      !canTransition(cur as Status, to as Status)
    ) {
      add("status-gate", `${id}: Übergang ${cur} → ${to} ist nicht erlaubt`);
    }
    if (!ev.actor || MASCHINEN_ACTOR.has(ev.actor))
      add(
        "status-gate",
        `${id}: Statuswechsel braucht einen menschlichen actor`
      );
    cur = to || cur;
  }
  if (STATUS.includes(status as Status) && cur !== status)
    add("audit", `${id}: status ${status} ≠ letzter Audit-Status ${cur}`);
  if (curHash !== hash)
    add(
      "audit",
      `${id}: content_hash ${hash} ≠ letzter Audit-Hash ${curHash ?? "—"}`
    );
  return out;
}

export function statusErlaubt(status: string): boolean {
  return STATUS.includes(status as Status) && !VERBOTENE_STATUS.test(status);
}

// ─── Unveränderlichkeit ─────────────────────────────────────────────────────

/** Nach dem Anlegen dürfen sich nur Status und Audit ändern. */
const MUTABLE = new Set(["status", "audit_trail"]);
/**
 * Verweise auf Werkstellen dürfen nachgezogen werden, wenn ein neues
 * korrektur-Event das begründet. Der Text (und damit der Hash) bleibt.
 */
const KORREKTUR = new Set(["anker", "anker_fingerprints", "werk_anker"]);

function stable(v: unknown): string {
  const sort = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(sort);
    if (x && typeof x === "object") {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(x as object).sort())
        o[k] = sort((x as Record<string, unknown>)[k]);
      return o;
    }
    return x;
  };
  return JSON.stringify(sort(v));
}

/**
 * Vergleicht eine Apparat-Datei mit ihrem Stand auf der Basis.
 * Gilt für alle acht Typen, nicht nur für die versionierten: eine Quelle,
 * deren Stelle unter derselben ID stillschweigend umgeschrieben wird, wäre
 * eine gefälschte Bestätigung. Eine neue Fassung ist eine neue Version
 * (These, Definition, Argument) oder eine neue ID (die übrigen Typen).
 * Befunde geben auch per korrektur-Event keinen Feldinhalt frei — ein
 * anderes Ergebnis ist ein anderer Befund.
 */
export function compareApparatRevision(
  kind: ApparatKind,
  oldText: string,
  newText: string
): string[] {
  if (kind === "befund") return compareBefund(oldText, newText);
  const errs: string[] = [];
  const oldBody = splitFrontmatter(oldText).body.trim();
  const newBody = splitFrontmatter(newText).body.trim();
  if (oldBody !== newBody)
    errs.push(
      "Text einer bestehenden Fassung wurde überschrieben (neue Fassung als neue Version oder neue ID anlegen)"
    );
  const a = splitFrontmatter(oldText).fm;
  const b = splitFrontmatter(newText).fm;
  const ta = (a.audit_trail as unknown[]) ?? [];
  const tb = (b.audit_trail as unknown[]) ?? [];
  const neueKorrektur = tb
    .slice(ta.length)
    .some(e => (e as AuditEvent)?.event === "korrektur");
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (MUTABLE.has(k)) continue;
    if (KORREKTUR.has(k) && neueKorrektur) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      errs.push(
        KORREKTUR.has(k)
          ? `Feld „${k}“ einer bestehenden Fassung geändert, ohne dass ein korrektur-Event im audit_trail es begründet`
          : `Feld „${k}“ einer bestehenden Fassung geändert`
      );
    }
  }
  if (
    tb.length < ta.length ||
    ta.some((e, i) => JSON.stringify(e) !== JSON.stringify(tb[i]))
  ) {
    errs.push("audit_trail wurde umgeschrieben statt ergänzt");
  }
  return errs;
}

function compareBefund(oldText: string, newText: string): string[] {
  let a: Record<string, unknown>;
  let b: Record<string, unknown>;
  try {
    a = JSON.parse(oldText) as Record<string, unknown>;
    b = JSON.parse(newText) as Record<string, unknown>;
  } catch {
    return ["Befund-JSON nicht lesbar"];
  }
  const errs: string[] = [];
  const strip = (o: Record<string, unknown>) => {
    const { status: _s, audit_trail: _t, ...rest } = o;
    return rest;
  };
  if (stable(strip(a)) !== stable(strip(b))) {
    errs.push(
      "Befund wurde verändert (ein anderes Ergebnis ist ein neuer Befund, eine neue ID)"
    );
  }
  const ta = (a.audit_trail as unknown[]) ?? [];
  const tb = (b.audit_trail as unknown[]) ?? [];
  if (tb.length < ta.length || ta.some((e, i) => stable(e) !== stable(tb[i]))) {
    errs.push("audit_trail wurde umgeschrieben statt ergänzt");
  }
  return errs;
}

export { STATUS };
