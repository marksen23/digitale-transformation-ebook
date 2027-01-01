/**
 * z3pruefung.ts — Gültigkeit und Grundsatz-Konsistenz mit Z3 (M3).
 *
 * Das Paket `z3-solver` bringt Z3 als WebAssembly mit. Es gibt kein
 * Systempaket und keinen Netzabruf zur Laufzeit. Dieselbe Fassung läuft
 * lokal und in GitHub Actions.
 *
 * Ein Schluss ist gültig, wenn Prämissen ∧ ¬Folgerung unerfüllbar ist.
 * Das Ergebnis heißt dann `gueltig-relativ-zu-praemissen`. Es heißt nie,
 * der Satz sei bewiesen. Ist die Formelmenge erfüllbar, liefert Z3 ein
 * Gegenmodell (`nicht-gueltig`). Modallogik wird als Kripke-Modell von K
 * kodiert: Welten, Zugänglichkeit, Belegung; □ und ◇ sind die üblichen
 * Quantoren darüber. Aussagenlogik ist dieselbe Prüfung ohne Welten.
 *
 * Eine Rechnung zählt nur als bestätigter formaler Befund, wenn
 * `lesart_bestaetigt_von` gesetzt ist. Sonst bleibt `ergebnis: offen`
 * und der Anhang markiert die Lesart als unbestätigt. Die Rechnung steht
 * trotzdem in `z3.rechnung`.
 */
import { init, killThreads } from "z3-solver/build/node.js";
import { geltenderStand } from "./fassungen.js";
import { EXTRAKTION_ACTOR } from "./extraktion.js";
import {
  atome,
  eingabeHashHex,
  istGegenmodell,
  istKripkeGegenmodell,
  kanonisch,
  kanonischeGueltigkeit,
  kanonischeKonsistenz,
  parseFormel,
  type Formel,
  type KonsistenzZeile,
  type KripkeRahmen,
  type LogikNotation,
} from "./logik.js";
import {
  hashBefund,
  versionsRef,
  type ArgumentRecord,
  type BefundRecord,
  type Gegenmodell,
  type TheseRecord,
  type Z3Anhang,
} from "./schema.js";

const TIMEOUT_MS = 5000;

interface Z3Bool {
  sexpr(): string;
}
interface Z3Expr {
  sexpr(): string;
}
interface Z3Func {
  call(...args: Z3Expr[]): Z3Bool;
}
interface Z3Sort {
  readonly marke?: undefined;
}
interface Z3Vec {
  length(): number;
  get(i: number): Z3Expr;
}
interface Z3Model {
  eval(expr: Z3Bool, modelCompletion?: boolean): Z3Bool;
  get(sort: Z3Sort): Z3Vec;
}
interface Z3Solver {
  set(key: string, value: number): void;
  add(...xs: Z3Bool[]): void;
  check(): Promise<"sat" | "unsat" | "unknown">;
  model(): Z3Model;
}
interface Z3Ctx {
  Solver: new () => Z3Solver;
  Bool: { const(name: string): Z3Bool; sort(): Z3Sort; val(v: boolean): Z3Bool };
  Sort: { declare(name: string): Z3Sort };
  Function: { declare(name: string, ...sig: Z3Sort[]): Z3Func };
  Const(name: string, sort: Z3Sort): Z3Expr;
  ForAll(qs: Z3Expr[], body: Z3Bool): Z3Bool;
  Exists(qs: Z3Expr[], body: Z3Bool): Z3Bool;
  Implies(a: Z3Bool, b: Z3Bool): Z3Bool;
  Iff(a: Z3Bool, b: Z3Bool): Z3Bool;
  And(...xs: Z3Bool[]): Z3Bool;
  Or(...xs: Z3Bool[]): Z3Bool;
  Not(a: Z3Bool): Z3Bool;
  Eq(a: Z3Expr, b: Z3Expr): Z3Bool;
  isTrue(x: Z3Bool): boolean;
  isFalse(x: Z3Bool): boolean;
}
interface Z3Modul {
  getFullVersion(): string;
  Context: new (name: string) => Z3Ctx;
  em: unknown;
}

export type Z3Rechnung = "gueltig-relativ-zu-praemissen" | "nicht-gueltig" | "offen";

export interface GepruefterSchluss {
  ref: string;
  notation: LogikNotation;
  lesartBestaetigt: boolean;
  praemissen: Formel[];
  folgerung: Formel;
  rechnung: Z3Rechnung;
  gegenmodell?: Gegenmodell;
  hinweis: string;
}

export interface GepruefteMenge {
  zeilen: KonsistenzZeile[];
  lesartBestaetigt: boolean;
  rechnung: Z3Rechnung;
  hinweis: string;
}

export interface PruefErgebnis {
  werkzeugVersion: string;
  befunde: BefundRecord[];
  /** Bestätigte Ungültigkeit, bestätigter Widerspruch, unlesbare Formel. */
  fehler: string[];
  hinweise: string[];
}

let geladen: Promise<Z3Modul> | null = null;
let em: unknown = null;
let kontextZaehler = 0;

async function modul(): Promise<Z3Modul> {
  if (!geladen) {
    const lauf = (async () => {
      try {
        const api = (await init()) as Z3Modul;
        em = api.em;
        return api;
      } catch (e) {
        geladen = null;
        throw e;
      }
    })();
    geladen = lauf;
  }
  return geladen;
}

function kontext(api: Z3Modul): Z3Ctx {
  kontextZaehler += 1;
  return new api.Context(`apparat-${kontextZaehler}`);
}

/** Worker des Pakets halten den Prozess sonst offen. */
export async function z3Beenden(): Promise<void> {
  if (!em) return;
  const ref = em;
  em = null;
  geladen = null;
  await killThreads(ref as Parameters<typeof killThreads>[0]);
}

export function lesartBestaetigt(name: string | null | undefined): boolean {
  return typeof name === "string" && name.trim().length > 0;
}

function alle(ctx: Z3Ctx, xs: Z3Bool[]): Z3Bool {
  if (xs.length === 0) return ctx.Bool.val(true);
  if (xs.length === 1) return xs[0]!;
  return ctx.And(...xs);
}

function aussagenTerm(ctx: Z3Ctx, f: Formel, atome: Map<string, Z3Bool>): Z3Bool {
  switch (f.art) {
    case "atom":
      return atome.get(f.name) ?? ctx.Bool.val(false);
    case "nicht":
      return ctx.Not(aussagenTerm(ctx, f.innen, atome));
    case "und":
      return ctx.And(aussagenTerm(ctx, f.links, atome), aussagenTerm(ctx, f.rechts, atome));
    case "oder":
      return ctx.Or(aussagenTerm(ctx, f.links, atome), aussagenTerm(ctx, f.rechts, atome));
    case "impl":
      return ctx.Implies(aussagenTerm(ctx, f.links, atome), aussagenTerm(ctx, f.rechts, atome));
    case "aequiv":
      return ctx.Iff(aussagenTerm(ctx, f.links, atome), aussagenTerm(ctx, f.rechts, atome));
    case "box":
    case "dia":
      throw new Error("Modaloperator in der Aussagenlogik");
  }
}

interface ModalUmgebung {
  ctx: Z3Ctx;
  welt: Z3Expr;
  zugang: Z3Func;
  atome: Map<string, Z3Func>;
  sorte: Z3Sort;
  naechstes: { n: number };
}

function modalTerm(f: Formel, env: ModalUmgebung): Z3Bool {
  const { ctx } = env;
  switch (f.art) {
    case "atom": {
      const fn = env.atome.get(f.name);
      if (!fn) return ctx.Bool.val(false);
      return fn.call(env.welt);
    }
    case "nicht":
      return ctx.Not(modalTerm(f.innen, env));
    case "und":
      return ctx.And(modalTerm(f.links, env), modalTerm(f.rechts, env));
    case "oder":
      return ctx.Or(modalTerm(f.links, env), modalTerm(f.rechts, env));
    case "impl":
      return ctx.Implies(modalTerm(f.links, env), modalTerm(f.rechts, env));
    case "aequiv":
      return ctx.Iff(modalTerm(f.links, env), modalTerm(f.rechts, env));
    case "box": {
      env.naechstes.n += 1;
      const u = ctx.Const(`q${env.naechstes.n}`, env.sorte);
      return ctx.ForAll([u], ctx.Implies(env.zugang.call(env.welt, u), modalTerm(f.innen, { ...env, welt: u })));
    }
    case "dia": {
      env.naechstes.n += 1;
      const u = ctx.Const(`q${env.naechstes.n}`, env.sorte);
      return ctx.Exists([u], ctx.And(env.zugang.call(env.welt, u), modalTerm(f.innen, { ...env, welt: u })));
    }
  }
}

function boolWert(ctx: Z3Ctx, v: Z3Bool): boolean | null {
  if (ctx.isTrue(v)) return true;
  if (ctx.isFalse(v)) return false;
  return null;
}

async function pruefeAussagen(
  formeln: Formel[],
  negiereLetzte: boolean
): Promise<{ status: "sat" | "unsat" | "unknown"; belegung?: Record<string, boolean> }> {
  const api = await modul();
  const ctx = kontext(api);
  const namen = [...new Set(formeln.flatMap(atome))].sort();
  const map = new Map(namen.map(n => [n, ctx.Bool.const(n)]));
  const terme = formeln.map(f => aussagenTerm(ctx, f, map));
  const letzte = terme[terme.length - 1];
  const behauptet = negiereLetzte && letzte ? [...terme.slice(0, -1), ctx.Not(letzte)] : terme;
  const solver = new ctx.Solver();
  solver.set("timeout", TIMEOUT_MS);
  solver.add(alle(ctx, behauptet));
  const status = await solver.check();
  if (status !== "sat") return { status };
  const model = solver.model();
  const belegung: Record<string, boolean> = {};
  for (const name of namen) {
    const konst = map.get(name);
    if (!konst) continue;
    const wert = boolWert(ctx, model.eval(konst, true));
    if (wert === null) return { status: "unknown" };
    belegung[name] = wert;
  }
  return { status, belegung };
}

async function pruefeModal(
  formeln: Formel[],
  negiereLetzte: boolean
): Promise<{ status: "sat" | "unsat" | "unknown"; rahmen?: KripkeRahmen }> {
  const api = await modul();
  const ctx = kontext(api);
  const namen = [...new Set(formeln.flatMap(atome))].sort();
  const sorte = ctx.Sort.declare("World");
  const welt0 = ctx.Const("w0", sorte);
  const zugang = ctx.Function.declare("R", sorte, sorte, ctx.Bool.sort());
  const atomFns = new Map(namen.map(n => [n, ctx.Function.declare(n, sorte, ctx.Bool.sort())]));
  const env: ModalUmgebung = { ctx, welt: welt0, zugang, atome: atomFns, sorte, naechstes: { n: 0 } };
  const terme = formeln.map(f => modalTerm(f, env));
  const letzte = terme[terme.length - 1];
  const behauptet = negiereLetzte && letzte ? [...terme.slice(0, -1), ctx.Not(letzte)] : terme;
  const solver = new ctx.Solver();
  solver.set("timeout", TIMEOUT_MS);
  solver.add(alle(ctx, behauptet));
  const status = await solver.check();
  if (status !== "sat") return { status };
  const model = solver.model();
  const univ = model.get(sorte);
  const elemente: Z3Expr[] = [];
  for (let i = 0; i < univ.length(); i++) elemente.push(univ.get(i));
  if (!elemente.length) return { status: "unknown" };
  let auswertung = 0;
  for (let i = 0; i < elemente.length; i++) {
    const gleich = boolWert(ctx, model.eval(ctx.Eq(welt0, elemente[i]!), true));
    if (gleich === true) {
      auswertung = i;
      break;
    }
  }
  const geordnet = [elemente[auswertung]!, ...elemente.filter((_, i) => i !== auswertung)];
  const welten = geordnet.map((_, i) => `w${i}`);
  const zugangPaare: Array<[string, string]> = [];
  const belegung: Record<string, Record<string, boolean>> = {};
  for (const name of namen) belegung[name] = {};
  for (let i = 0; i < geordnet.length; i++) {
    const von = geordnet[i]!;
    const vonName = welten[i]!;
    for (const name of namen) {
      const fn = atomFns.get(name);
      if (!fn) continue;
      const wert = boolWert(ctx, model.eval(fn.call(von), true));
      if (wert === null) return { status: "unknown" };
      belegung[name]![vonName] = wert;
    }
    for (let j = 0; j < geordnet.length; j++) {
      const nach = geordnet[j]!;
      const wert = boolWert(ctx, model.eval(zugang.call(von, nach), true));
      if (wert === null) return { status: "unknown" };
      if (wert) zugangPaare.push([vonName, welten[j]!]);
    }
  }
  zugangPaare.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
  return {
    status,
    rahmen: { welten, auswertungswelt: "w0", zugang: zugangPaare, belegung },
  };
}

function hinweisGueltig(): string {
  return "Gültig relativ zu den Prämissen: Prämissen und die Negation der Folgerung sind gemeinsam unerfüllbar. Das ist kein Beweis, dass die Folgerung unabhängig von den Prämissen besteht.";
}

function hinweisUngueltig(): string {
  return "Nicht gültig. Z3 hat ein Gegenmodell gefunden: die Prämissen gelten darin, die Folgerung nicht.";
}

function hinweisUnbestaetigt(rechnung: Z3Rechnung): string {
  const rechnungText =
    rechnung === "gueltig-relativ-zu-praemissen"
      ? "Die Rechnung wäre gültig relativ zu den Prämissen."
      : rechnung === "nicht-gueltig"
        ? "Die Rechnung hat ein Gegenmodell."
        : "Z3 ist zu keinem Entscheid gekommen.";
  return `Lesart unbestätigt (lesart_bestaetigt_von ist null). ${rechnungText} Das ist kein bestätigter formaler Befund.`;
}

function hinweisOffen(): string {
  return "Z3 ist zu keinem Entscheid gekommen (unbekannt oder Zeitgrenze). Kein bestätigter formaler Befund.";
}

/**
 * `negiereLetzte`: die letzte Formel ist die Folgerung, geprüft wird
 * Prämissen ∧ ¬Folgerung. Sonst wird die ganze Liste auf Erfüllbarkeit geprüft.
 */
export async function rechne(
  notation: LogikNotation,
  formeln: Formel[],
  negiereLetzte: boolean
): Promise<{ rechnung: Z3Rechnung; gegenmodell?: Gegenmodell; hinweis: string }> {
  if (!formeln.length) {
    return { rechnung: "offen", hinweis: "Keine Formel." };
  }
  const modal = notation === "modallogik";
  const ergebnis = modal
    ? await pruefeModal(formeln, negiereLetzte)
    : await pruefeAussagen(formeln, negiereLetzte);
  if (ergebnis.status === "unknown") return { rechnung: "offen", hinweis: hinweisOffen() };
  if (!negiereLetzte) {
    if (ergebnis.status === "unsat") {
      return {
        rechnung: "nicht-gueltig",
        hinweis: "Die formalisierten Grundsätze sind gemeinsam unerfüllbar.",
      };
    }
    return {
      rechnung: "gueltig-relativ-zu-praemissen",
      hinweis:
        "Die formalisierten Grundsätze sind gemeinsam erfüllbar. Das zeigt nicht, dass sie unabhängig von dieser Formelmenge bestehen.",
    };
  }
  const praemissen = formeln.slice(0, -1);
  const folgerung = formeln[formeln.length - 1]!;
  if (ergebnis.status === "unsat") {
    return { rechnung: "gueltig-relativ-zu-praemissen", hinweis: hinweisGueltig() };
  }
  if (!modal && "belegung" in ergebnis && ergebnis.belegung && istGegenmodell(praemissen, folgerung, ergebnis.belegung)) {
    return {
      rechnung: "nicht-gueltig",
      gegenmodell: { art: "aussagenlogik", belegung: ergebnis.belegung },
      hinweis: hinweisUngueltig(),
    };
  }
  if (modal && "rahmen" in ergebnis && ergebnis.rahmen && istKripkeGegenmodell(praemissen, folgerung, ergebnis.rahmen)) {
    return {
      rechnung: "nicht-gueltig",
      gegenmodell: { art: "modallogik", ...ergebnis.rahmen },
      hinweis: hinweisUngueltig(),
    };
  }
  return {
    rechnung: "offen",
    hinweis: "Z3 meldet erfüllbar, das gelesene Modell bestätigt den Schlussfehler nicht. Kein bestätigter formaler Befund.",
  };
}

/** Lädt Z3 und prüft Modus Ponens. Wirft, wenn der Solver nicht der erwartete ist. */
export async function z3Selbsttest(): Promise<string> {
  const api = await modul();
  const version = api.getFullVersion();
  const p = parseFormel("P", "aussagenlogik");
  const impl = parseFormel("P → Q", "aussagenlogik");
  const q = parseFormel("Q", "aussagenlogik");
  if (!p.ok || !impl.ok || !q.ok) throw new Error("Selbsttest: Formel nicht lesbar");
  const r = await rechne("aussagenlogik", [p.formel, impl.formel, q.formel], true);
  if (r.rechnung !== "gueltig-relativ-zu-praemissen") {
    throw new Error(`Selbsttest: Modus Ponens ist ${r.rechnung}, erwartet gültig relativ zu den Prämissen`);
  }
  return version;
}

function anhang(
  notation: LogikNotation,
  lesart: "bestaetigt" | "unbestaetigt",
  rechnung: Z3Rechnung,
  praemissen: string[],
  folgerung: string,
  hinweis: string,
  extra: Partial<Z3Anhang> = {}
): Z3Anhang {
  const text = lesart === "unbestaetigt" ? hinweisUnbestaetigt(rechnung) : hinweis;
  return {
    lesart,
    rechnung,
    hinweis: text,
    notation,
    formeln: { praemissen, folgerung },
    ...extra,
  };
}

function baueBefund(opts: {
  id: string;
  pruefart: "formale-gueltigkeit" | "grundsatz-konsistenz";
  ziel: string;
  jetzt: string;
  prinzipienVersion: number;
  eingabeHash: string;
  werkzeugVersion: string;
  z3: Z3Anhang;
}): BefundRecord {
  const ergebnis = opts.z3.lesart === "bestaetigt" ? opts.z3.rechnung : "offen";
  const reproduzierbar = opts.z3.rechnung !== "offen";
  const kern = {
    pruefart: opts.pruefart,
    ergebnis,
    werkzeug: "z3",
    werkzeug_version: opts.werkzeugVersion,
    eingabe_hash: opts.eingabeHash,
    ziel: opts.ziel,
  };
  const content_hash = hashBefund(kern);
  return {
    kind: "befund",
    id: opts.id,
    ...kern,
    reproduzierbar,
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "meta-rekonstruktion",
    model: "keines",
    status: "raw",
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [
      {
        event: "created",
        ts: opts.jetzt,
        actor: EXTRAKTION_ACTOR,
        content_hash,
        notiz: "M3 Z3, gültig relativ zu Prämissen, keine bestätigte Wahrheit des Satzes",
      },
    ],
    z3: opts.z3,
  };
}

function idFuer(art: "gueltigkeit" | "konsistenz", ts: string, hash: string, ref: string): string {
  const stempel = ts.replace(/\D/g, "").slice(0, 14) || "0";
  const kurz = ref
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32)
    // Der Schnitt kann auf einem Bindestrich enden („arg-konstitution-ohne-symmetrie-“
    // ist genau 32 Zeichen). Ohne das Nachputzen trägt die ID „--“ und fällt durch
    // das ID-Format, das die Validierung verlangt.
    .replace(/-+$/, "");
  return `PRF-${art}-${kurz}-${stempel}-${hash.slice(0, 6)}`;
}

export interface PruefAuftrag {
  argumente: ArgumentRecord[];
  thesen: TheseRecord[];
  jetzt: string;
  prinzipienVersion: number;
}

function formelnDesArguments(
  arg: ArgumentRecord
): { ok: true; notation: LogikNotation; praemissen: Formel[]; folgerung: Formel; texte: string[] } | { ok: false; fehler: string } {
  const notation = arg.formalisierung?.notation;
  if (notation !== "aussagenlogik" && notation !== "modallogik") {
    return { ok: false, fehler: "keine Formallogik" };
  }
  const block = arg.formalisierung?.formeln;
  if (!block) return { ok: false, fehler: `${versionsRef(arg.id, arg.version)}: Formeln fehlen` };
  if (block.praemissen.length !== arg.praemissen.length) {
    return {
      ok: false,
      fehler: `${versionsRef(arg.id, arg.version)}: ${block.praemissen.length} Formeln, ${arg.praemissen.length} Prämissen`,
    };
  }
  const praemissen: Formel[] = [];
  for (const [i, text] of block.praemissen.entries()) {
    const geparst = parseFormel(text, notation);
    if (!geparst.ok) {
      return { ok: false, fehler: `${versionsRef(arg.id, arg.version)} Prämisse ${i + 1}: ${geparst.fehler}` };
    }
    praemissen.push(geparst.formel);
  }
  const folgerung = parseFormel(block.folgerung, notation);
  if (!folgerung.ok) {
    return { ok: false, fehler: `${versionsRef(arg.id, arg.version)} Folgerung: ${folgerung.fehler}` };
  }
  return { ok: true, notation, praemissen, folgerung: folgerung.formel, texte: block.praemissen };
}

/**
 * Prüft jedes formalisierte Argument und, wenn es formalisierte Grundsätze
 * gibt, deren gemeinsame Erfüllbarkeit. Schreibt nichts.
 */
export async function pruefeAuftrag(opts: PruefAuftrag): Promise<PruefErgebnis> {
  const werkzeugVersion = await z3Selbsttest();
  const fehler: string[] = [];
  const hinweise: string[] = [];
  const befunde: BefundRecord[] = [];
  // Nur die geltende Fassung rechnet: ein Grundsatz, dessen Lesart bestätigt
  // wurde, stünde sonst neben seiner unbestätigten Vorfassung.
  const stand = geltenderStand([...opts.thesen, ...opts.argumente]);
  const thesen = stand.flatMap(r => (r.kind === "these" ? [r] : []));
  const argumente = stand.flatMap(r => (r.kind === "argument" ? [r] : [])).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.version - b.version));

  for (const arg of argumente) {
    if (arg.status === "verworfen") continue;
    const notation = arg.formalisierung?.notation;
    if (notation !== "aussagenlogik" && notation !== "modallogik") continue;
    const ref = versionsRef(arg.id, arg.version);
    const gelesen = formelnDesArguments(arg);
    if (!gelesen.ok) {
      fehler.push(gelesen.fehler);
      continue;
    }
    const bestaetigt = lesartBestaetigt(arg.formalisierung?.lesart_bestaetigt_von);
    const kanon = kanonischeGueltigkeit({
      notation: gelesen.notation,
      lesartBestaetigt: bestaetigt,
      praemissen: gelesen.praemissen,
      folgerung: gelesen.folgerung,
    });
    const hash = eingabeHashHex(kanon);
    const rechnung = await rechne(
      gelesen.notation,
      [...gelesen.praemissen, gelesen.folgerung],
      true
    );
    const z3 = anhang(
      gelesen.notation,
      bestaetigt ? "bestaetigt" : "unbestaetigt",
      rechnung.rechnung,
      gelesen.texte,
      arg.formalisierung?.formeln?.folgerung ?? "",
      rechnung.hinweis,
      rechnung.gegenmodell ? { gegenmodell: rechnung.gegenmodell } : {}
    );
    const befund = baueBefund({
      id: idFuer("gueltigkeit", opts.jetzt, hash, ref),
      pruefart: "formale-gueltigkeit",
      ziel: ref,
      jetzt: opts.jetzt,
      prinzipienVersion: opts.prinzipienVersion,
      eingabeHash: hash,
      werkzeugVersion,
      z3,
    });
    befunde.push(befund);
    const zeile = `${ref}: ${befund.ergebnis}${z3.lesart === "unbestaetigt" ? ` (Rechnung ${z3.rechnung}, Lesart unbestätigt)` : ""}`;
    if (bestaetigt && (rechnung.rechnung === "nicht-gueltig" || rechnung.rechnung === "offen")) {
      fehler.push(zeile);
    } else if (!bestaetigt) {
      hinweise.push(zeile);
    } else {
      hinweise.push(zeile);
    }
  }

  const zeilen: KonsistenzZeile[] = [];
  for (const t of thesen) {
    if (t.art !== "grundsatz" || t.status === "verworfen" || !t.formel) continue;
    const ref = versionsRef(t.id, t.version);
    const notation = t.formel.notation;
    if (notation !== "aussagenlogik" && notation !== "modallogik") {
      fehler.push(`${ref}: formel.notation ist aussagenlogik oder modallogik`);
      continue;
    }
    const geparst = parseFormel(t.formel.ausdruck, notation);
    if (!geparst.ok) {
      fehler.push(`${ref}: ${geparst.fehler}`);
      continue;
    }
    zeilen.push({
      ref,
      notation,
      formel: geparst.formel,
      lesartBestaetigt: lesartBestaetigt(t.formel.lesart_bestaetigt_von),
    });
  }
  zeilen.sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  if (zeilen.length) {
    const bestaetigt = zeilen.every(z => z.lesartBestaetigt);
    const notation: LogikNotation = zeilen.some(z => z.notation === "modallogik") ? "modallogik" : "aussagenlogik";
    const kanon = kanonischeKonsistenz(zeilen);
    const hash = eingabeHashHex(kanon);
    const rechnung = await rechne(notation, zeilen.map(z => z.formel), false);
    const kanonTexte = zeilen.map(z => kanonisch(z.formel));
    const z3 = anhang(
      notation,
      bestaetigt ? "bestaetigt" : "unbestaetigt",
      rechnung.rechnung,
      kanonTexte,
      kanonTexte.length === 1 ? kanonTexte[0]! : kanonTexte.map(t => `(${t})`).join(" ∧ "),
      rechnung.hinweis,
      { beteiligte: zeilen.map(z => z.ref) }
    );
    const ziel = zeilen[0]!.ref;
    const befund = baueBefund({
      id: idFuer("konsistenz", opts.jetzt, hash, ziel),
      pruefart: "grundsatz-konsistenz",
      ziel,
      jetzt: opts.jetzt,
      prinzipienVersion: opts.prinzipienVersion,
      eingabeHash: hash,
      werkzeugVersion,
      z3,
    });
    befunde.push(befund);
    const zeile = `Grundsatzmenge (${zeilen.map(z => z.ref).join(", ")}): ${befund.ergebnis}${
      z3.lesart === "unbestaetigt" ? ` (Rechnung ${z3.rechnung}, Lesart unbestätigt)` : ""
    }`;
    if (bestaetigt && rechnung.rechnung === "nicht-gueltig") fehler.push(zeile);
    else if (bestaetigt && rechnung.rechnung === "offen") fehler.push(zeile);
    else hinweise.push(zeile);
  }

  return { werkzeugVersion, befunde, fehler, hinweise };
}
