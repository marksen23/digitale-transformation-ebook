/**
 * graph.ts — Zyklen und unbegründete Prämissen.
 *
 * Reine Funktionen. Der Ableitungsgraph verbindet eine Prämisse mit der
 * Folgerung des Arguments, das sie benutzt. Der Definitionsgraph verbindet
 * ein Definiens mit den Termini, die es verwendet. Die Richtung ändert den
 * Zyklus nicht: A, das B voraussetzt, und B, das A voraussetzt, ist ein Kreis.
 */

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
