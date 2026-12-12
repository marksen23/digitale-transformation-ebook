/**
 * concept-gravitation-utils.ts — die Rechnung hinter dem Gravitations-Verlauf
 * (`client/public/concept-gravitation.json`, Roadmap „Das wachsende Werk",
 * Phase A).
 *
 * Warum überhaupt ein Verlauf? Die beiden Größen, auf die sich jede Reifung
 * stützt, existierten schon — aber nur als Momentaufnahme:
 *
 *   - `LandkartePage.tsx` rechnet Gravitation und werdende Verbindungen pro
 *     Render neu und vergisst sie mit dem Render.
 *   - Der Build schreibt sie nach `resonanzen-node-density.json` bzw.
 *     `resonanzen-link-predictions.json` — und **überschreibt** sie bei jedem
 *     Rebuild. Nach dem Commit ist der vorige Stand nur noch in der
 *     Git-Historie, also nicht als Datenreihe lesbar.
 *
 * Ohne Verlauf kann nichts „reifen", weil sich nichts sammelt: ob eine
 * werdende Verbindung seit Wochen trägt oder gestern einmal aufblitzte, ist
 * aus einer Momentaufnahme nicht zu unterscheiden. Diese Datei ist deshalb die
 * einzige im Korpus, die **nicht** neu berechnet werden kann: sie wird
 * fortgeschrieben.
 *
 * Zwei Entscheidungen, die hier festgelegt sind und begründet gehören:
 *
 *   1. **Basis ist der kuratierte Korpus** (`approved`/`published`), nicht alle
 *      Einträge. Reifung mündet in eine Erhebung in den Kanon, und für die
 *      gilt dieselbe Regel wie für den RAG-Rückkanal: nur geprüftes Material
 *      wirkt zurück. `resonanzen-node-density.json` zählt weiterhin alle
 *      Einträge — die Zahl hier ist bewusst eine andere.
 *   2. **Ein Datenpunkt pro Kalendertag.** Der Rebuild läuft mehrmals täglich;
 *      ein Snapshot pro Lauf wäre Rauschen und Dateiwachstum ohne Erkenntnis.
 *      Der heutige Punkt darf bis Tagesende präzisiert werden, jeder ältere
 *      ist eingefroren (`appendSnapshot` weigert sich, und ein Test hält das).
 */

/** Kuratiert = darf zurückwirken. Gleiche Menge wie im RAG und in den
 *  Begriffs-Kandidaten. */
export const CURATED_STATUSES: ReadonlySet<string> = new Set(["approved", "published"]);

/** Schema-Version der Datei. Steigt nur, wenn sich die Bedeutung der Felder
 *  ändert — ein neues Feld allein ist kein neues Schema. */
export const GRAVITATION_SCHEMA = 1;

export interface GravitationEntry {
  status: string;
  nodeIds?: string[];
}

export interface GravitationSnapshot {
  /** YYYY-MM-DD, UTC. Ein Punkt pro Tag. */
  date: string;
  /** Build-Basis, falls bekannt (CI). Fließt nicht in den Vergleich ein. */
  commit?: string;
  /** Zahl der kuratierten Einträge, die diesen Punkt tragen. */
  curated: number;
  /** Gesamtzahl der Einträge im Index — Kontext für die Quote. */
  total: number;
  /** Zahl der Begriffe, die das Netz zu diesem Zeitpunkt führte (statisch +
   *  erhoben). Macht „0 von 50" von „die Liste ist weggebrochen"
   *  unterscheidbar, ohne Nullen zu speichern. */
  knownNodes: number;
  /** Begriff → Zahl kuratierter Erkenntnisse, die ihn berühren. Sparse:
   *  unberührte Begriffe fehlen. */
  nodes: Record<string, number>;
  /** „a|b" → Zahl kuratierter Erkenntnisse, die beide gemeinsam berühren,
   *  ohne kanonische oder erhobene Kante. Erst ab `minCo`. */
  emerging: Record<string, number>;
}

export interface GravitationHistory {
  schema: number;
  /** Welche Einträge den Verlauf tragen. Heute immer "curated" — das Feld
   *  steht da, damit eine spätere Änderung nicht stillschweigend passiert. */
  basis: "curated";
  /** Mindest-Kookkurrenz, ab der ein Paar als werdende Verbindung zählt. */
  minCo: number;
  generatedAt: string;
  /** Aufsteigend nach `date`. Append-only ab dem Vortag. */
  snapshots: GravitationSnapshot[];
}

/** Symmetrischer Schlüssel eines Begriffspaars, `"a|b"`. Gleiche Form wie in
 *  `LandkartePage.tsx` und `writeLinkPredictions` — und die Form, in der die
 *  Schlüssel in der Datei stehen.
 *
 *  NICHT zu verwechseln mit `pairKey` in `concept-graph-utils.ts`: das trennt
 *  mit `\u0000` und ist rein intern (Adjazenz-Rechnung), taucht in keiner
 *  Datei auf. Zwei Formen für dieselbe Sache sind eine Falle — wer hier
 *  importiert, muss die mit dem Strich haben. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function sortedRecord(m: Map<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of Array.from(m.keys()).sort()) out[k] = m.get(k)!;
  return out;
}

/** Zählt Gravitation und werdende Verbindungen über den kuratierten Korpus.
 *  Rein: keine Uhr, kein IO — `date` und `commit` kommen von außen. */
export function computeGravitationSnapshot(input: {
  entries: GravitationEntry[];
  knownNodeIds: Iterable<string>;
  /** Kanonische Kanten (conceptGraph.ts) als "a|b". */
  canonicalPairs: Iterable<string>;
  /** Erhobene Kanten (concept-edges.json) als "a|b". */
  promotedPairs: Iterable<string>;
  date: string;
  commit?: string;
  minCo: number;
}): GravitationSnapshot {
  const known = new Set(input.knownNodeIds);
  const skip = new Set<string>([...input.canonicalPairs, ...input.promotedPairs]);
  const curatedEntries = input.entries.filter(e => CURATED_STATUSES.has(e.status));

  const nodes = new Map<string, number>();
  const co = new Map<string, number>();
  for (const e of curatedEntries) {
    const ids = Array.from(new Set(e.nodeIds ?? [])).filter(id => known.has(id));
    for (const id of ids) nodes.set(id, (nodes.get(id) ?? 0) + 1);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const k = pairKey(ids[i], ids[j]);
        if (skip.has(k)) continue;
        co.set(k, (co.get(k) ?? 0) + 1);
      }
    }
  }
  for (const [k, n] of Array.from(co.entries())) if (n < input.minCo) co.delete(k);

  const snapshot: GravitationSnapshot = {
    date: input.date,
    curated: curatedEntries.length,
    total: input.entries.length,
    knownNodes: known.size,
    nodes: sortedRecord(nodes),
    emerging: sortedRecord(co),
  };
  if (input.commit) snapshot.commit = input.commit;
  return snapshot;
}

export function emptyHistory(minCo: number): GravitationHistory {
  return {
    schema: GRAVITATION_SCHEMA,
    basis: "curated",
    minCo,
    generatedAt: "",
    snapshots: [],
  };
}

/** Liest eine vorhandene Datei. `null` heißt **unlesbar**, nicht leer — der
 *  Aufrufer darf dann nicht schreiben, sonst wäre der Verlauf weg. Er ist die
 *  einzige Größe im Korpus, die kein Rebuild zurückholt. */
export function parseHistory(text: string): GravitationHistory | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const o = data as Partial<GravitationHistory>;
  if (!Array.isArray(o.snapshots)) return null;
  if (typeof o.minCo !== "number") return null;
  for (const s of o.snapshots) {
    if (!s || typeof s.date !== "string" || typeof s.nodes !== "object" || typeof s.emerging !== "object") return null;
  }
  return {
    schema: typeof o.schema === "number" ? o.schema : GRAVITATION_SCHEMA,
    basis: "curated",
    minCo: o.minCo,
    generatedAt: typeof o.generatedAt === "string" ? o.generatedAt : "",
    snapshots: o.snapshots,
  };
}

export type AppendAction = "appended" | "refined" | "unchanged" | "refused";

/** Vergleich ohne `commit` und ohne `date`: nur die gemessenen Größen
 *  entscheiden, ob sich der Tag geändert hat. */
function sameMeasurement(a: GravitationSnapshot, b: GravitationSnapshot): boolean {
  return a.curated === b.curated
    && a.total === b.total
    && a.knownNodes === b.knownNodes
    && JSON.stringify(a.nodes) === JSON.stringify(b.nodes)
    && JSON.stringify(a.emerging) === JSON.stringify(b.emerging);
}

/** Schreibt den Verlauf fort. Ältere Tage werden nie angefasst; der heutige
 *  Punkt wird präzisiert, solange der Tag läuft. Ein Snapshot, der älter ist
 *  als der jüngste Punkt, wird **abgelehnt** statt eingefügt — das wäre ein
 *  Umschreiben des Verlaufs (Uhr-Versatz, Lauf auf altem Checkout). */
export function appendSnapshot(
  history: GravitationHistory,
  snapshot: GravitationSnapshot,
): { history: GravitationHistory; action: AppendAction; reason?: string } {
  const newest = history.snapshots[history.snapshots.length - 1];
  if (!newest) {
    return { history: { ...history, snapshots: [snapshot] }, action: "appended" };
  }
  if (snapshot.date < newest.date) {
    return {
      history,
      action: "refused",
      reason: `Snapshot ${snapshot.date} ist älter als der jüngste Punkt ${newest.date}`,
    };
  }
  if (snapshot.date === newest.date) {
    if (sameMeasurement(newest, snapshot)) return { history, action: "unchanged" };
    const snapshots = history.snapshots.slice(0, -1).concat(snapshot);
    return { history: { ...history, snapshots }, action: "refined" };
  }
  return { history: { ...history, snapshots: history.snapshots.concat(snapshot) }, action: "appended" };
}

/** Ein Snapshot pro Zeile. Ein neuer Tag ist damit genau eine hinzugefügte
 *  Zeile im Diff — bei einem durchformatierten JSON wären es hundert. */
export function serializeHistory(history: GravitationHistory): string {
  const head = [
    "{",
    `  "schema": ${history.schema},`,
    `  "basis": ${JSON.stringify(history.basis)},`,
    `  "minCo": ${history.minCo},`,
    `  "generatedAt": ${JSON.stringify(history.generatedAt)},`,
    `  "snapshots": [`,
  ];
  const body = history.snapshots.map(
    (s, i) => `    ${JSON.stringify(s)}${i === history.snapshots.length - 1 ? "" : ","}`,
  );
  return [...head, ...body, "  ]", "}", ""].join("\n");
}

// ───────────────────────────────────────────────────────────────────────────
// Die Entscheidung, was mit der Datei passiert. Bewusst hier und nicht im
// Build: es sind die Schutzregeln für die einzige Korpus-Datei, die kein
// Rebuild zurückholt — die gehören geprüft, nicht gehofft. Der Build macht
// danach nur noch IO (lesen, schreiben, loggen), wie `writeConceptCandidates`.
// ───────────────────────────────────────────────────────────────────────────

export interface AdvanceResult {
  /** Was zu tun ist. Nur bei `appended`/`refined` gibt es `text`. */
  action: AppendAction | "unreadable" | "no-curated";
  /** Der zu schreibende Dateiinhalt. Fehlt er, wird NICHT geschrieben. */
  text?: string;
  /** Sichtbar zu machender Grund (::warning::), wenn etwas nicht stimmt. */
  warning?: string;
  /** Eine Zeile fürs Log, immer gesetzt. */
  log: string;
  history?: GravitationHistory;
}

export function advanceGravitation(input: {
  /** Inhalt der vorhandenen Datei, oder null, wenn es keine gibt. */
  existing: string | null;
  snapshot: GravitationSnapshot;
  minCo: number;
  /** Wird als `generatedAt` eingetragen. */
  generatedAt: string;
}): AdvanceResult {
  const s = input.snapshot;
  const touched = Object.keys(s.nodes).length;
  const emerging = Object.keys(s.emerging).length;
  const masse = `${s.curated}/${s.total} kuratiert, ${touched}/${s.knownNodes} Begriffe berührt, ${emerging} werdende Verbindungen`;

  let history = emptyHistory(input.minCo);
  let minCoWarning: string | undefined;
  if (input.existing !== null) {
    const parsed = parseHistory(input.existing);
    if (!parsed) {
      const warning = "die Datei ist unlesbar — nichts geschrieben. Der Verlauf ist die einzige "
        + "Korpus-Datei, die kein Rebuild zurückholt; bitte ansehen statt überschreiben lassen.";
      return { action: "unreadable", warning, log: warning };
    }
    history = parsed;
    if (parsed.minCo !== input.minCo) {
      minCoWarning = `minCo wechselt von ${parsed.minCo} auf ${input.minCo} — ältere Punkte zählen `
        + `anders. Der Verlauf bleibt stehen, aber ein Vergleich über den Wechsel hinweg ist keiner.`;
      history = { ...history, minCo: input.minCo };
    }
  }

  if (s.curated === 0) {
    const warning = "null kuratierte Einträge — kein Punkt geschrieben. Ein Nullpunkt wäre nicht die "
      + "Messung ‚nichts kuratiert', sondern die Spur eines Laufs, dem der Index fehlte; im Verlauf "
      + "sieht beides gleich aus.";
    return { action: "no-curated", warning, log: warning };
  }

  const res = appendSnapshot(history, s);
  if (res.action === "refused") {
    const warning = `${res.reason} — nicht geschrieben.`;
    return { action: "refused", warning: minCoWarning ? `${minCoWarning} ${warning}` : warning, log: warning };
  }
  if (res.action === "unchanged") {
    return {
      action: "unchanged", warning: minCoWarning, history: res.history,
      log: `unverändert seit dem letzten Lauf heute (${masse}) — nicht geschrieben`,
    };
  }
  const next: GravitationHistory = { ...res.history, generatedAt: input.generatedAt };
  return {
    action: res.action,
    text: serializeHistory(next),
    warning: minCoWarning,
    history: next,
    log: `${res.action === "appended" ? "neuer Punkt" : "heutigen Punkt präzisiert"} ${s.date} — `
      + `${masse} (minCo=${input.minCo}); Verlauf: ${next.snapshots.length} Punkte`,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Kontext: welche Begriffe das Netz führt und welche Verbindungen es schon
// hat. Der einzige Teil dieser Datei, der eine Platte anfasst — und er fasst
// nur die beiden gewachsenen JSON-Schichten an; die statischen Begriffe und
// Kanten kommen als Argument herein, damit das hier prüfbar bleibt.
//
// Build UND `pnpm verify:concept-gravitation` rufen diese Funktion auf. Das
// ist Absicht: eine Messung, die den Mechanismus nachbaut, misst irgendwann
// etwas anderes als das, was läuft (siehe Fallstrick #19 in CLAUDE.md).
// ───────────────────────────────────────────────────────────────────────────

export interface GravitationContext {
  knownNodeIds: Set<string>;
  canonicalPairs: Set<string>;
  promotedPairs: Set<string>;
  /** Rohzahlen der Quellen. Die Summe kann über `knownNodeIds.size` liegen:
   *  eine Prinzip-Gruppe darf wie ein Knoten heißen (`raumfaltung` tut das). */
  sources: {
    staticNodes: number; prinzipGroups: number; dynamicNodes: number;
    canonicalEdges: number; promotedEdges: number;
  };
}

/** Liest eine der gewachsenen Schichten fail-soft. Fehlt oder bricht sie,
 *  bleibt der Kanon der statische — ein fehlendes concept-nodes.json darf
 *  keinen Rebuild aufhalten. */
function readLayer<T>(file: string, key: string, readFile: (p: string) => string | null): T[] {
  try {
    const txt = readFile(file);
    if (txt === null) return [];
    const data = JSON.parse(txt) as Record<string, unknown>;
    const arr = data?.[key];
    return Array.isArray(arr) ? (arr as T[]) : [];
  } catch {
    return [];
  }
}

export function loadGravitationContext(opts: {
  /** NODES aus conceptGraph.ts. */
  nodes: ReadonlyArray<{ id: string }>;
  /** PRINZIP_GROUPS — die Gruppe selbst ist ein Knoten, ihre Mitglieder
   *  gelten untereinander als verbunden (wie in loadExistingEdges). */
  prinzipGroups: ReadonlyArray<{ id: string; memberIds?: ReadonlyArray<string> }>;
  /** EDGES + LEITMOTIV_EDGES. */
  edges: ReadonlyArray<{ source: string; target: string }>;
  dynamicNodesFile: string;
  promotedEdgesFile: string;
  /** Liest eine Datei oder gibt null, wenn sie nicht existiert. */
  readFile: (p: string) => string | null;
}): GravitationContext {
  const knownNodeIds = new Set<string>();
  for (const n of opts.nodes) knownNodeIds.add(n.id);
  for (const g of opts.prinzipGroups) knownNodeIds.add(g.id);

  const canonicalPairs = new Set<string>();
  for (const e of opts.edges) canonicalPairs.add(pairKey(e.source, e.target));
  for (const g of opts.prinzipGroups) {
    const ids = Array.from(g.memberIds ?? []);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) canonicalPairs.add(pairKey(ids[i], ids[j]));
    }
  }

  const dynamic = readLayer<{ id?: string }>(opts.dynamicNodesFile, "nodes", opts.readFile);
  for (const n of dynamic) if (n?.id) knownNodeIds.add(n.id);

  const promoted = readLayer<{ source?: string; target?: string }>(opts.promotedEdgesFile, "edges", opts.readFile);
  const promotedPairs = new Set<string>();
  for (const e of promoted) if (e?.source && e?.target) promotedPairs.add(pairKey(e.source, e.target));

  return {
    knownNodeIds, canonicalPairs, promotedPairs,
    sources: {
      staticNodes: opts.nodes.length,
      prinzipGroups: opts.prinzipGroups.length,
      dynamicNodes: dynamic.length,
      canonicalEdges: canonicalPairs.size,
      promotedEdges: promotedPairs.size,
    },
  };
}
