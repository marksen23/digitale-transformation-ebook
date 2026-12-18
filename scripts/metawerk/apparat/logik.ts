/**
 * logik.ts — Formelsyntax für die Z3-Prüfung (M3).
 *
 * Reine Funktionen, kein Solver. Aussagenlogik und einfache Modallogik
 * (□, ◇). Die kanonische Zeichenkette ist die normalisierte Eingabe, deren
 * SHA-256 der Befund als `eingabe_hash` führt (erste 16 Hexzeichen, dieselbe
 * Breite wie die übrigen Apparat-Hashes).
 *
 * Kanonische Operatoren: ¬ ∧ ∨ → ↔ □ ◇. Eingabe akzeptiert auch ASCII
 * (`!`, `&`, `/\\`, `|`, `\\/`, `->`, `=>`, `<->`, `<=>`, `[]`, `<>`).
 * `→` ist rechtsassoziativ und bindet schwächer als `∨`, das schwächer als
 * `∧` bindet. `¬`, `□` und `◇` binden am stärksten.
 */
import crypto from "node:crypto";

export type LogikNotation = "aussagenlogik" | "modallogik";

export type Formel =
  | { art: "atom"; name: string }
  | { art: "nicht"; innen: Formel }
  | { art: "und"; links: Formel; rechts: Formel }
  | { art: "oder"; links: Formel; rechts: Formel }
  | { art: "impl"; links: Formel; rechts: Formel }
  | { art: "aequiv"; links: Formel; rechts: Formel }
  | { art: "box"; innen: Formel }
  | { art: "dia"; innen: Formel };

export type ParseFormel =
  | { ok: true; formel: Formel }
  | { ok: false; fehler: string };

const MAX_LAENGE = 2000;
const MAX_KNOTEN = 200;

type OpArt = "nicht" | "und" | "oder" | "impl" | "aequiv" | "box" | "dia" | "lpar" | "rpar";
type Tok = { art: "atom"; name: string } | { art: OpArt };

const ZEICHEN: Array<[string, OpArt]> = [
  ["<->", "aequiv"],
  ["<=>", "aequiv"],
  ["↔", "aequiv"],
  ["->", "impl"],
  ["=>", "impl"],
  ["→", "impl"],
  ["&&", "und"],
  ["/\\", "und"],
  ["∧", "und"],
  ["&", "und"],
  ["||", "oder"],
  ["\\/", "oder"],
  ["∨", "oder"],
  ["|", "oder"],
  ["[]", "box"],
  ["□", "box"],
  ["<>", "dia"],
  ["◇", "dia"],
  ["¬", "nicht"],
  ["~", "nicht"],
  ["!", "nicht"],
  ["(", "lpar"],
  [")", "rpar"],
];

function lex(text: string): { ok: true; toks: Tok[] } | { ok: false; fehler: string } {
  const toks: Tok[] = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (/^\s/u.test(rest)) {
      i += 1;
      continue;
    }
    const op = ZEICHEN.find(([z]) => rest.startsWith(z));
    if (op) {
      toks.push({ art: op[1] });
      i += op[0].length;
      continue;
    }
    const atom = /^[A-Za-z][A-Za-z0-9]*/.exec(rest);
    if (atom) {
      toks.push({ art: "atom", name: atom[0] });
      i += atom[0].length;
      continue;
    }
    const gezeigt = rest.slice(0, 12).replace(/\s+/g, " ");
    return { ok: false, fehler: `unerwartetes Zeichen bei „${gezeigt}“` };
  }
  return { ok: true, toks };
}

class Parser {
  private readonly toks: Tok[];
  private i = 0;
  fehler: string | null = null;

  constructor(toks: Tok[]) {
    this.toks = toks;
  }

  private peek(): Tok | undefined {
    return this.toks[this.i];
  }

  private eat(art: Tok["art"]): boolean {
    if (this.peek()?.art === art) {
      this.i += 1;
      return true;
    }
    return false;
  }

  parse(): Formel | null {
    if (this.toks.length === 0) {
      this.fehler = "Formel leer";
      return null;
    }
    const f = this.aequiv();
    if (this.fehler) return null;
    if (this.i < this.toks.length) {
      this.fehler = "Formel bricht nicht sauber ab";
      return null;
    }
    return f;
  }

  private aequiv(): Formel | null {
    let links = this.impl();
    if (!links) return null;
    while (this.eat("aequiv")) {
      const rechts = this.impl();
      if (!rechts) return null;
      links = { art: "aequiv", links, rechts };
    }
    return links;
  }

  private impl(): Formel | null {
    const links = this.oder();
    if (!links) return null;
    if (!this.eat("impl")) return links;
    const rechts = this.impl();
    if (!rechts) return null;
    return { art: "impl", links, rechts };
  }

  private oder(): Formel | null {
    let links = this.und();
    if (!links) return null;
    while (this.eat("oder")) {
      const rechts = this.und();
      if (!rechts) return null;
      links = { art: "oder", links, rechts };
    }
    return links;
  }

  private und(): Formel | null {
    let links = this.unary();
    if (!links) return null;
    while (this.eat("und")) {
      const rechts = this.unary();
      if (!rechts) return null;
      links = { art: "und", links, rechts };
    }
    return links;
  }

  private unary(): Formel | null {
    if (this.eat("nicht")) {
      const innen = this.unary();
      if (!innen) return null;
      return { art: "nicht", innen };
    }
    if (this.eat("box")) {
      const innen = this.unary();
      if (!innen) return null;
      return { art: "box", innen };
    }
    if (this.eat("dia")) {
      const innen = this.unary();
      if (!innen) return null;
      return { art: "dia", innen };
    }
    return this.primary();
  }

  private primary(): Formel | null {
    const t = this.peek();
    if (!t) {
      this.fehler = "Formel endet vorzeitig";
      return null;
    }
    if (t.art === "atom") {
      this.i += 1;
      return { art: "atom", name: t.name };
    }
    if (t.art === "lpar") {
      this.i += 1;
      const innen = this.aequiv();
      if (!innen) return null;
      if (!this.eat("rpar")) {
        this.fehler = "schließende Klammer fehlt";
        return null;
      }
      return innen;
    }
    this.fehler = "Formel erwartet ein Atom oder eine Klammer";
    return null;
  }
}

function knotenZahl(f: Formel): number {
  switch (f.art) {
    case "atom":
      return 1;
    case "nicht":
    case "box":
    case "dia":
      return 1 + knotenZahl(f.innen);
    default:
      return 1 + knotenZahl(f.links) + knotenZahl(f.rechts);
  }
}

function hatModal(f: Formel): boolean {
  switch (f.art) {
    case "atom":
      return false;
    case "box":
    case "dia":
      return true;
    case "nicht":
      return hatModal(f.innen);
    default:
      return hatModal(f.links) || hatModal(f.rechts);
  }
}

export function parseFormel(text: string, notation: LogikNotation): ParseFormel {
  const roh = text.trim();
  if (!roh) return { ok: false, fehler: "Formel leer" };
  if (roh.length > MAX_LAENGE) return { ok: false, fehler: `Formel länger als ${MAX_LAENGE} Zeichen` };
  const lexikalisch = lex(roh);
  if (!lexikalisch.ok) return lexikalisch;
  const parser = new Parser(lexikalisch.toks);
  const formel = parser.parse();
  if (!formel) return { ok: false, fehler: parser.fehler ?? "Formel nicht lesbar" };
  if (knotenZahl(formel) > MAX_KNOTEN) {
    return { ok: false, fehler: `Formel hat mehr als ${MAX_KNOTEN} Knoten` };
  }
  if (notation === "aussagenlogik" && hatModal(formel)) {
    return { ok: false, fehler: "Modaloperator in der Aussagenlogik (□ und ◇ nur bei modallogik)" };
  }
  return { ok: true, formel };
}

const PREC: Record<Formel["art"], number> = {
  aequiv: 1,
  impl: 2,
  oder: 3,
  und: 4,
  nicht: 5,
  box: 5,
  dia: 5,
  atom: 6,
};

const ZEICHEN_KANON: Record<Exclude<Formel["art"], "atom">, string> = {
  nicht: "¬",
  und: "∧",
  oder: "∨",
  impl: "→",
  aequiv: "↔",
  box: "□",
  dia: "◇",
};

function assoc(art: Formel["art"]): "links" | "rechts" | "keine" {
  if (art === "impl") return "rechts";
  if (art === "und" || art === "oder" || art === "aequiv") return "links";
  return "keine";
}

/** Kanonische Zeichenkette, Klammern nur wo die Bindung sie braucht. */
export function kanonisch(f: Formel): string {
  return schreibe(f);
}

function schreibe(f: Formel): string {
  if (f.art === "atom") return f.name;
  if (f.art === "nicht" || f.art === "box" || f.art === "dia") {
    const innen = schreibe(f.innen);
    const geklammert = PREC[f.innen.art] < PREC[f.art] ? `(${innen})` : innen;
    return `${ZEICHEN_KANON[f.art]}${geklammert}`;
  }
  const p = PREC[f.art];
  const a = assoc(f.art);
  const links = schreibe(f.links);
  const rechts = schreibe(f.rechts);
  const linksKl =
    PREC[f.links.art] < p || (PREC[f.links.art] === p && a === "rechts")
      ? `(${links})`
      : links;
  const rechtsKl =
    PREC[f.rechts.art] < p || (PREC[f.rechts.art] === p && a === "links")
      ? `(${rechts})`
      : rechts;
  return `${linksKl} ${ZEICHEN_KANON[f.art]} ${rechtsKl}`;
}

export function atome(f: Formel): string[] {
  const menge = new Set<string>();
  const lauf = (x: Formel): void => {
    if (x.art === "atom") {
      menge.add(x.name);
      return;
    }
    if (x.art === "nicht" || x.art === "box" || x.art === "dia") {
      lauf(x.innen);
      return;
    }
    lauf(x.links);
    lauf(x.rechts);
  };
  lauf(f);
  return [...menge].sort();
}

/** Erste 16 Hexzeichen von SHA-256 über den kanonischen Text, UTF-8. */
export function eingabeHashHex(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

export interface GueltigkeitsEingabe {
  notation: LogikNotation;
  lesartBestaetigt: boolean;
  praemissen: Formel[];
  folgerung: Formel;
}

/**
 * Normalisierte Eingabe einer Gültigkeitsprüfung. Die Lesart-Bestätigung
 * gehört dazu: dieselbe Formel mit und ohne Bestätigung ist ein anderer
 * Befund, weil nur die bestätigte Lesart zählt.
 */
export function kanonischeGueltigkeit(eingabe: GueltigkeitsEingabe): string {
  return [
    "formale-gueltigkeit",
    eingabe.notation,
    `lesart-bestaetigt:${eingabe.lesartBestaetigt ? "ja" : "nein"}`,
    "praemissen:",
    ...eingabe.praemissen.map(kanonisch),
    "folgerung:",
    kanonisch(eingabe.folgerung),
  ].join("\n");
}

export interface KonsistenzZeile {
  ref: string;
  notation: LogikNotation;
  formel: Formel;
  lesartBestaetigt: boolean;
}

/** Zeilen nach Referenz sortiert. Die Funktion sortiert selbst noch einmal. */
export function kanonischeKonsistenz(zeilen: KonsistenzZeile[]): string {
  const sortiert = [...zeilen].sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  return [
    "grundsatz-konsistenz",
    ...sortiert.map(
      z =>
        `${z.ref} ${z.notation} ${z.lesartBestaetigt ? "bestaetigt" : "unbestaetigt"} ${kanonisch(z.formel)}`
    ),
  ].join("\n");
}

export function auswerten(f: Formel, bel: Readonly<Record<string, boolean>>): boolean {
  switch (f.art) {
    case "atom":
      return bel[f.name] === true;
    case "nicht":
      return !auswerten(f.innen, bel);
    case "und":
      return auswerten(f.links, bel) && auswerten(f.rechts, bel);
    case "oder":
      return auswerten(f.links, bel) || auswerten(f.rechts, bel);
    case "impl":
      return !auswerten(f.links, bel) || auswerten(f.rechts, bel);
    case "aequiv":
      return auswerten(f.links, bel) === auswerten(f.rechts, bel);
    case "box":
    case "dia":
      throw new Error("Modalformel hat keine aussagenlogische Belegung");
  }
}

export interface KripkeRahmen {
  welten: string[];
  auswertungswelt: string;
  zugang: Array<[string, string]>;
  belegung: Record<string, Record<string, boolean>>;
}

export function auswertenKripke(f: Formel, rahmen: KripkeRahmen, welt = rahmen.auswertungswelt): boolean {
  const nachbarn = rahmen.zugang.filter(([von]) => von === welt).map(([, nach]) => nach);
  switch (f.art) {
    case "atom":
      return rahmen.belegung[f.name]?.[welt] === true;
    case "nicht":
      return !auswertenKripke(f.innen, rahmen, welt);
    case "und":
      return auswertenKripke(f.links, rahmen, welt) && auswertenKripke(f.rechts, rahmen, welt);
    case "oder":
      return auswertenKripke(f.links, rahmen, welt) || auswertenKripke(f.rechts, rahmen, welt);
    case "impl":
      return !auswertenKripke(f.links, rahmen, welt) || auswertenKripke(f.rechts, rahmen, welt);
    case "aequiv":
      return auswertenKripke(f.links, rahmen, welt) === auswertenKripke(f.rechts, rahmen, welt);
    case "box":
      return nachbarn.every(n => auswertenKripke(f.innen, rahmen, n));
    case "dia":
      return nachbarn.some(n => auswertenKripke(f.innen, rahmen, n));
  }
}

/** Prämissen wahr und Folgerung falsch. Sonst ist das kein Gegenmodell. */
export function istGegenmodell(
  praemissen: Formel[],
  folgerung: Formel,
  bel: Readonly<Record<string, boolean>>
): boolean {
  return praemissen.every(p => auswerten(p, bel)) && !auswerten(folgerung, bel);
}

export function istKripkeGegenmodell(
  praemissen: Formel[],
  folgerung: Formel,
  rahmen: KripkeRahmen
): boolean {
  return (
    praemissen.every(p => auswertenKripke(p, rahmen)) && !auswertenKripke(folgerung, rahmen)
  );
}
