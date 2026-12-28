/**
 * graph.ts — Zyklen, unbegründete Prämissen, exportierbarer Ableitungsgraph.
 *
 * Reine Funktionen. Der Ableitungsgraph verbindet eine Prämisse mit der
 * Folgerung des Arguments, das sie benutzt. Der Definitionsgraph verbindet
 * ein Definiens mit den Termini, die es verwendet. Die Richtung ändert den
 * Zyklus nicht: A, das B voraussetzt, und B, das A voraussetzt, ist ein Kreis.
 *
 * `baueAbleitungsgraph` ist die interne Sicht: Knoten und Kanten in fester
 * Ordnung, Kreise, unbegründete Prämissen, Tiefe. Dieselbe Kantenrichtung
 * wie die Prüfung. Verworfene Argumente und Definitionen tragen keine Kante.
 * Die öffentliche Seite liest das nicht. Der Graph enthält auch `raw`.
 * M5 schreibt nur `aufgenommen` nach `client/public/metawerk-apparat.json`.
 */
import { geltenderStand } from "./fassungen.js";
import type {
  ApparatDatei,
  ArgumentRecord,
  DefinitionRecord,
  EinwandRecord,
  OffenRecord,
  QuelleRecord,
  TheseRecord,
} from "./schema.js";

/** Erster Zyklus als Knotenkette (Startknoten am Ende wiederholt), sonst null. */
export function findCycle(edges: Array<[string, string]>): string[] | null {
  const adj = new Map<string, string[]>();
  const ensure = (n: string) => {
    if (!adj.has(n)) adj.set(n, []);
  };
  for (const [from, to] of edges) {
    ensure(from);
    ensure(to);
    adj.get(from)!.push(to);
  }
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const dfs = (n: string): string[] | null => {
    color.set(n, 1);
    stack.push(n);
    for (const m of adj.get(n) ?? []) {
      const c = color.get(m) ?? 0;
      if (c === 1) {
        const i = stack.indexOf(m);
        return [...stack.slice(i), m];
      }
      if (c === 0) {
        const hit = dfs(m);
        if (hit) return hit;
      }
    }
    stack.pop();
    color.set(n, 2);
    return null;
  };
  for (const n of adj.keys()) {
    if ((color.get(n) ?? 0) === 0) {
      const hit = dfs(n);
      if (hit) return hit;
    }
  }
  return null;
}

export function cycleText(cycle: string[]): string {
  return cycle.join(" → ");
}

export interface Ableitung {
  /** ARG-…@vN */
  ref: string;
  status: string;
  praemissen: string[];
  folgerung: string;
}

export interface TheseKnoten {
  ref: string;
  art: string;
  status: string;
}

/** Kanten Prämisse → Folgerung. Verworfene Argumente tragen nicht. */
export function derivationEdges(args: Ableitung[]): Array<[string, string]> {
  const edges: Array<[string, string]> = [];
  for (const a of args) {
    if (a.status === "verworfen") continue;
    for (const p of a.praemissen) edges.push([p, a.folgerung]);
  }
  return edges;
}

export interface Definitionskante {
  ref: string;
  status: string;
  termini: string[];
}

/** Kanten Definiens → verwendeter Terminus. Verworfene Definitionen tragen nicht. */
export function definitionEdges(
  defs: Definitionskante[]
): Array<[string, string]> {
  const edges: Array<[string, string]> = [];
  for (const d of defs) {
    if (d.status === "verworfen") continue;
    for (const t of d.termini) edges.push([d.ref, t]);
  }
  return edges;
}

export interface UnbegruendetePraemisse {
  arg: string;
  praemisse: string;
  grund: "weder-grundsatz-noch-folgerung" | "verworfen";
}

/**
 * Eine Prämisse ist begründet, wenn ihre These ein Grundsatz ist oder die
 * Folgerung eines nicht verworfenen Arguments. Alles andere ist eine Warnung
 * (E5: Grundsätze setzt nur ein Mensch; ein Werkzitat ist noch keiner).
 * Fehlende Thesen meldet die Referenzprüfung, nicht diese Funktion.
 */
export function unbegruendetePraemissen(
  args: Ableitung[],
  thesen: Map<string, TheseKnoten>
): UnbegruendetePraemisse[] {
  const folgerungen = new Set<string>();
  for (const a of args) {
    if (a.status === "verworfen") continue;
    folgerungen.add(a.folgerung);
  }
  const out: UnbegruendetePraemisse[] = [];
  for (const a of args) {
    if (a.status === "verworfen") continue;
    for (const p of a.praemissen) {
      const t = thesen.get(p);
      if (!t) continue;
      if (t.status === "verworfen") {
        out.push({ arg: a.ref, praemisse: p, grund: "verworfen" });
        continue;
      }
      if (t.art === "grundsatz" || folgerungen.has(p)) continue;
      out.push({
        arg: a.ref,
        praemisse: p,
        grund: "weder-grundsatz-noch-folgerung",
      });
    }
  }
  return out;
}

// ─── Export für die Leseseite ───────────────────────────────────────────────

export const GRAPH_FASSUNG = 1;

export type GraphKnotenArt =
  | "these"
  | "definition"
  | "argument"
  | "quelle"
  | "einwand"
  | "offen";

export type GraphKantenArt =
  | "praemisse"
  | "folgerung"
  | "definitionsabhaengigkeit"
  | "quelle"
  | "einwand"
  | "offen";

export interface GraphKnoten {
  id: string;
  art: GraphKnotenArt;
  status: string;
  /** false, wenn der Knoten verworfen ist und keine Kante mehr trägt. */
  traegt: boolean;
  label: string;
  satzArt?: string;
  schlussform?: string;
}

export interface GraphKante {
  von: string;
  nach: string;
  art: GraphKantenArt;
}

export interface GraphZyklus {
  art: "ableitung" | "definition";
  /** Startknoten am Ende wiederholt. */
  kette: string[];
  /**
   * Bei einer Ableitung die Argumente, die jede Kante der Kette tragen,
   * in derselben Reihenfolge wie die Kanten (eins weniger als die Kette).
   */
  argumente?: string[];
}

export interface GraphTiefe {
  id: string;
  art: "these" | "definition" | "argument";
  /** null, wenn der Knoten in einem Kreis liegt oder von einem abhängt. */
  tiefe: number | null;
  /** Der Knoten selbst liegt in einem Kreis. */
  zyklus: boolean;
  /** Direkte Voraussetzungen, sortiert. */
  haengtAbVon: string[];
  /** Verschiedene Knoten, die transitiv vorausgesetzt werden, ohne ihn selbst. */
  reichweite: number;
}

export interface Ableitungsgraph {
  art: "ableitungsgraph";
  fassung: typeof GRAPH_FASSUNG;
  knoten: GraphKnoten[];
  kanten: GraphKante[];
  zyklen: GraphZyklus[];
  unbegruendetePraemissen: UnbegruendetePraemisse[];
  tiefen: GraphTiefe[];
}

export interface GraphThese {
  ref: string;
  art: string;
  status: string;
  label: string;
  quelle?: string;
}

export interface GraphDefinition {
  ref: string;
  status: string;
  label: string;
  termini: string[];
}

export interface GraphArgument {
  ref: string;
  status: string;
  label: string;
  schlussform: string;
  praemissen: string[];
  folgerung: string;
}

export interface GraphBlatt {
  id: string;
  status: string;
  label: string;
}

export interface GraphEinwand extends GraphBlatt {
  ziel: string;
}

export interface GraphOffen extends GraphBlatt {
  thesen: string[];
}

export interface GraphEingabe {
  thesen: GraphThese[];
  definitionen: GraphDefinition[];
  argumente: GraphArgument[];
  quellen: GraphBlatt[];
  einwaende: GraphEinwand[];
  offen: GraphOffen[];
}

const LABEL_MAX = 160;

export function graphLabel(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= LABEL_MAX) return t;
  return `${t.slice(0, LABEL_MAX - 1)}…`;
}

function traegt(status: string): boolean {
  return status !== "verworfen";
}

function knoten(k: GraphKnoten): GraphKnoten {
  const basis: GraphKnoten = {
    id: k.id,
    art: k.art,
    status: k.status,
    traegt: k.traegt,
    label: k.label,
  };
  if (k.satzArt) basis.satzArt = k.satzArt;
  if (k.schlussform) basis.schlussform = k.schlussform;
  return basis;
}

function kante(von: string, nach: string, art: GraphKantenArt): GraphKante {
  return { von, nach, art };
}

function sortKanten(xs: GraphKante[]): GraphKante[] {
  return [...xs].sort((a, b) =>
    a.art === b.art
      ? a.von === b.von
        ? a.nach < b.nach
          ? -1
          : a.nach > b.nach
            ? 1
            : 0
        : a.von < b.von
          ? -1
          : 1
      : a.art < b.art
        ? -1
        : 1
  );
}

/** Knoten, die selbst auf einem Kreis liegen. */
function kreisMenge(
  ids: string[],
  deps: Map<string, string[]>
): Set<string> {
  const farbe = new Map<string, 0 | 1 | 2>();
  const stapel: string[] = [];
  const imKreis = new Set<string>();
  const besuche = (n: string): void => {
    farbe.set(n, 1);
    stapel.push(n);
    for (const m of deps.get(n) ?? []) {
      const f = farbe.get(m) ?? 0;
      if (f === 1) {
        const i = stapel.indexOf(m);
        for (const x of stapel.slice(Math.max(i, 0))) imKreis.add(x);
      } else if (f === 0) besuche(m);
    }
    stapel.pop();
    farbe.set(n, 2);
  };
  for (const n of [...ids].sort()) {
    if ((farbe.get(n) ?? 0) === 0) besuche(n);
  }
  return imKreis;
}

function reichweiteVon(n: string, deps: Map<string, string[]>): number {
  const gesehen = new Set<string>();
  const lauf = (x: string): void => {
    for (const d of deps.get(x) ?? []) {
      if (gesehen.has(d)) continue;
      gesehen.add(d);
      lauf(d);
    }
  };
  lauf(n);
  gesehen.delete(n);
  return gesehen.size;
}

function tiefenFuer(
  ids: string[],
  art: GraphTiefe["art"],
  deps: Map<string, string[]>,
  kreis: Set<string>
): GraphTiefe[] {
  const memo = new Map<string, number | null>();
  const lauf = (n: string, stack: Set<string>): number | null => {
    if (memo.has(n)) return memo.get(n) ?? null;
    if (kreis.has(n) || stack.has(n)) return null;
    stack.add(n);
    const ds = deps.get(n) ?? [];
    let max = -1;
    let block = false;
    for (const d of ds) {
      const sub = lauf(d, stack);
      if (sub === null) block = true;
      else max = Math.max(max, sub);
    }
    stack.delete(n);
    const tiefe = block ? null : ds.length === 0 ? 0 : max + 1;
    memo.set(n, tiefe);
    return tiefe;
  };
  return ids.sort().map(id => {
    const haengtAbVon = [...(deps.get(id) ?? [])].sort();
    return {
      id,
      art,
      tiefe: lauf(id, new Set()),
      zyklus: kreis.has(id),
      haengtAbVon,
      reichweite: reichweiteVon(id, deps),
    };
  });
}

function argumenteDerKante(
  args: GraphArgument[],
  von: string,
  nach: string
): string[] {
  return args
    .filter(
      a =>
        traegt(a.status) &&
        a.folgerung === nach &&
        a.praemissen.includes(von)
    )
    .map(a => a.ref)
    .sort();
}

/**
 * Deterministischer Graph. Die Reihenfolge der Eingabe ändert die Ausgabe
 * nicht. Kreise sind dieselben wie in `findCycle` über die sortierten
 * Ableitungs- und Definitionskanten.
 */
export function baueAbleitungsgraph(eingabe: GraphEingabe): Ableitungsgraph {
  const thesen = [...eingabe.thesen].sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  const definitionen = [...eingabe.definitionen].sort((a, b) =>
    a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0
  );
  const argumente = [...eingabe.argumente].sort((a, b) =>
    a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0
  );
  const quellen = [...eingabe.quellen].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const einwaende = [...eingabe.einwaende].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const offen = [...eingabe.offen].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const theseIds = new Set(thesen.map(t => t.ref));
  const argIds = new Set(argumente.map(a => a.ref));
  const quelleIds = new Set(quellen.map(q => q.id));

  const knotenListe: GraphKnoten[] = [
    ...thesen.map(t =>
      knoten({
        id: t.ref,
        art: "these",
        status: t.status,
        traegt: traegt(t.status),
        label: graphLabel(t.label),
        satzArt: t.art,
      })
    ),
    ...definitionen.map(d =>
      knoten({
        id: d.ref,
        art: "definition",
        status: d.status,
        traegt: traegt(d.status),
        label: graphLabel(d.label),
      })
    ),
    ...argumente.map(a =>
      knoten({
        id: a.ref,
        art: "argument",
        status: a.status,
        traegt: traegt(a.status),
        label: graphLabel(a.label),
        schlussform: a.schlussform,
      })
    ),
    ...quellen.map(q =>
      knoten({
        id: q.id,
        art: "quelle",
        status: q.status,
        traegt: traegt(q.status),
        label: graphLabel(q.label),
      })
    ),
    ...einwaende.map(e =>
      knoten({
        id: e.id,
        art: "einwand",
        status: e.status,
        traegt: traegt(e.status),
        label: graphLabel(e.label),
      })
    ),
    ...offen.map(o =>
      knoten({
        id: o.id,
        art: "offen",
        status: o.status,
        traegt: traegt(o.status),
        label: graphLabel(o.label),
      })
    ),
  ];

  const kantenListe: GraphKante[] = [];
  for (const a of argumente) {
    if (!traegt(a.status)) continue;
    for (const p of a.praemissen) kantenListe.push(kante(p, a.ref, "praemisse"));
    kantenListe.push(kante(a.ref, a.folgerung, "folgerung"));
  }
  for (const d of definitionen) {
    if (!traegt(d.status)) continue;
    for (const t of d.termini) kantenListe.push(kante(d.ref, t, "definitionsabhaengigkeit"));
  }
  for (const t of thesen) {
    if (t.quelle && quelleIds.has(t.quelle)) kantenListe.push(kante(t.ref, t.quelle, "quelle"));
  }
  for (const e of einwaende) {
    if (theseIds.has(e.ziel) || argIds.has(e.ziel)) kantenListe.push(kante(e.id, e.ziel, "einwand"));
  }
  for (const o of offen) {
    for (const t of o.thesen) {
      if (theseIds.has(t)) kantenListe.push(kante(o.id, t, "offen"));
    }
  }

  const ableitung: Array<[string, string]> = [];
  for (const a of argumente) {
    if (!traegt(a.status)) continue;
    for (const p of a.praemissen) ableitung.push([p, a.folgerung]);
  }
  ableitung.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  const definition: Array<[string, string]> = [];
  for (const d of definitionen) {
    if (!traegt(d.status)) continue;
    for (const t of d.termini) definition.push([d.ref, t]);
  }
  definition.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));

  const zyklen: GraphZyklus[] = [];
  const ableitungsKreis = findCycle(ableitung);
  if (ableitungsKreis) {
    const argumenteAmKreis: string[] = [];
    for (let i = 0; i < ableitungsKreis.length - 1; i++) {
      const von = ableitungsKreis[i] ?? "";
      const nach = ableitungsKreis[i + 1] ?? "";
      argumenteAmKreis.push(argumenteDerKante(argumente, von, nach).join(","));
    }
    zyklen.push({
      art: "ableitung",
      kette: ableitungsKreis,
      argumente: argumenteAmKreis,
    });
  }
  const definitionsKreis = findCycle(definition);
  if (definitionsKreis) {
    zyklen.push({ art: "definition", kette: definitionsKreis });
  }

  const theseDeps = new Map<string, string[]>();
  for (const t of thesen) theseDeps.set(t.ref, []);
  for (const a of argumente) {
    if (!traegt(a.status)) continue;
    if (!theseDeps.has(a.folgerung)) continue;
    const bisher = theseDeps.get(a.folgerung) ?? [];
    for (const p of a.praemissen) {
      if (!bisher.includes(p)) bisher.push(p);
    }
    theseDeps.set(a.folgerung, bisher);
  }
  const theseKreis = kreisMenge([...theseDeps.keys()], theseDeps);

  const defDeps = new Map<string, string[]>();
  for (const d of definitionen) {
    defDeps.set(d.ref, traegt(d.status) ? [...d.termini] : []);
  }
  const defKreis = kreisMenge([...defDeps.keys()], defDeps);

  const argDeps = new Map<string, string[]>();
  for (const a of argumente) {
    argDeps.set(a.ref, traegt(a.status) ? [...a.praemissen] : []);
  }
  const argKreis = new Set<string>();
  for (const a of argumente) {
    if (!traegt(a.status)) continue;
    if (theseKreis.has(a.folgerung) && a.praemissen.some(p => theseKreis.has(p))) {
      argKreis.add(a.ref);
    }
  }

  const theseTiefen = tiefenFuer([...theseDeps.keys()], "these", theseDeps, theseKreis);
  const defTiefen = tiefenFuer([...defDeps.keys()], "definition", defDeps, defKreis);
  const theseTiefe = new Map(theseTiefen.map(t => [t.id, t.tiefe]));
  const argTiefen: GraphTiefe[] = argumente.map(a => {
    const haengtAbVon = traegt(a.status) ? [...a.praemissen].sort() : [];
    const tiefenDerPraemissen = haengtAbVon.map(p => theseTiefe.get(p));
    const block = tiefenDerPraemissen.some(t => t === undefined || t === null);
    const max = tiefenDerPraemissen.reduce<number>(
      (m, t) => (typeof t === "number" ? Math.max(m, t) : m),
      -1
    );
    return {
      id: a.ref,
      art: "argument" as const,
      tiefe: !traegt(a.status) ? 0 : block ? null : max + 1,
      zyklus: argKreis.has(a.ref),
      haengtAbVon,
      reichweite: reichweiteVon(a.ref, argDeps),
    };
  });

  const theseMap = new Map(thesen.map(t => [t.ref, { ref: t.ref, art: t.art, status: t.status }]));
  const unbegruendete = unbegruendetePraemissen(
    argumente.map(a => ({
      ref: a.ref,
      status: a.status,
      praemissen: a.praemissen,
      folgerung: a.folgerung,
    })),
    theseMap
  ).sort((a, b) =>
    a.arg === b.arg ? (a.praemisse < b.praemisse ? -1 : a.praemisse > b.praemisse ? 1 : 0) : a.arg < b.arg ? -1 : 1
  );

  const tiefen = [...theseTiefen, ...defTiefen, ...argTiefen].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );

  return {
    art: "ableitungsgraph",
    fassung: GRAPH_FASSUNG,
    knoten: knotenListe,
    kanten: sortKanten(kantenListe),
    zyklen,
    unbegruendetePraemissen: unbegruendete,
    tiefen,
  };
}

export function graphJson(g: Ableitungsgraph): string {
  return `${JSON.stringify(g, null, 2)}\n`;
}

function versionsRefVon(id: string, version: number): string {
  return `${id}@v${version}`;
}

/**
 * Liest den geltenden Stand in die Eingabe des Graphen: eine abgelöste Fassung
 * ist kein eigener Knoten. Erwiderungen sind keine Knoten.
 */
export function graphEingabeAusDateien(dateien: readonly ApparatDatei[]): GraphEingabe {
  const thesen: GraphThese[] = [];
  const definitionen: GraphDefinition[] = [];
  const argumente: GraphArgument[] = [];
  const quellen: GraphBlatt[] = [];
  const einwaende: GraphEinwand[] = [];
  const offen: GraphOffen[] = [];
  for (const r of geltenderStand(dateien.map(d => d.rec))) {
    if (r.kind === "these") {
      const t = r as TheseRecord;
      thesen.push({
        ref: versionsRefVon(t.id, t.version),
        art: t.art,
        status: t.status,
        label: t.satz,
        ...(t.quelle ? { quelle: t.quelle } : {}),
      });
    } else if (r.kind === "definition") {
      const def = r as DefinitionRecord;
      definitionen.push({
        ref: versionsRefVon(def.id, def.version),
        status: def.status,
        label: def.definiens,
        termini: def.verwendete_termini,
      });
    } else if (r.kind === "argument") {
      const a = r as ArgumentRecord;
      argumente.push({
        ref: versionsRefVon(a.id, a.version),
        status: a.status,
        label: a.karte,
        schlussform: a.schlussform,
        praemissen: a.praemissen,
        folgerung: a.folgerung,
      });
    } else if (r.kind === "quelle") {
      const q = r as QuelleRecord;
      quellen.push({
        id: q.id,
        status: q.status,
        label: q.titel ? `${q.titel}${q.jahr ? ` (${q.jahr})` : ""}` : q.nachweis,
      });
    } else if (r.kind === "einwand") {
      const e = r as EinwandRecord;
      einwaende.push({ id: e.id, status: e.status, label: e.steelman, ziel: e.ziel });
    } else if (r.kind === "offen") {
      const o = r as OffenRecord;
      offen.push({ id: o.id, status: o.status, label: o.frage, thesen: o.thesen });
    }
  }
  return { thesen, definitionen, argumente, quellen, einwaende, offen };
}

export function graphAusDateien(dateien: readonly ApparatDatei[]): Ableitungsgraph {
  return baueAbleitungsgraph(graphEingabeAusDateien(dateien));
}
