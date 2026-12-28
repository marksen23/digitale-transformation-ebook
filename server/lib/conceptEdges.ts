/**
 * conceptEdges.ts — server-persistierte Wachstums-Schicht des Begriffsnetzes
 * (Roadmap „Das wachsende Werk", Phase 5b).
 *
 * Die kanonischen Kanten des Netzes leben statisch in
 * client/src/data/conceptGraph.ts. Diese Datei verwaltet die DAZUWACHSENDEN
 * Kanten: werdende Verbindungen, die ein Mensch aus der Wissens-Landkarte in
 * den Kanon erhebt. Persistiert als client/public/concept-edges.json auf
 * GitHub (gleiche IO-Semantik wie indexUpdater.ts) → von Netlify ausgeliefert,
 * von allen Lesern gesehen. Das Netz wächst also geteilt, nicht nur lokal
 * (UserEdge in localStorage bleibt die private Variante).
 *
 * Schutzwall-konform: nur Admin-gegated promotebar; jede Kante trägt
 * Provenienz (createdAt, actor, optionale Begründung + Evidenz-Zähler).
 *
 * Seit 26.12.2026 kennt die Datei auch die Gegenrichtung: `removed` hält fest,
 * welche Kante ein Mensch bewusst wieder herausgenommen hat und warum. Ohne
 * dieses Gedächtnis stand das Paar beim nächsten Rebuild wieder als Kandidat
 * da, und niemand sah, dass es schon entschieden war. Die Sperre sitzt hier und
 * nicht an einem Knopf, weil vier Wege erheben: Admin-Health, Landkarte,
 * Leser-Vorschläge und die Anker-Kante neuer Begriffe.
 */
const GITHUB_API = "https://api.github.com";
const REPO_OWNER = process.env.GITHUB_REPO_OWNER ?? "marksen23";
const REPO_NAME = process.env.GITHUB_REPO_NAME ?? "digitale-transformation-ebook";
const REPO_BRANCH = process.env.GITHUB_REPO_BRANCH ?? "main";
const EDGES_PATH = "client/public/concept-edges.json";

export interface PromotedEdge {
  source: string;
  target: string;
  note?: string;
  /** Anzahl gesicherter Erkenntnisse, die beide Begriffe gemeinsam berührten
   *  (Evidenz zum Promotion-Zeitpunkt). */
  evidence?: number;
  createdAt: string;
  actor: string;
}

/** Eine herausgenommene Kante: die Kante, wie sie stand, plus die Entscheidung. */
export interface RemovedEdge extends PromotedEdge {
  reason: string;
  removedAt: string;
  removedBy: string;
}

/** Beide Seiten der Wachstums-Schicht, wie die Oberfläche sie braucht. */
export interface EdgeLayer {
  edges: PromotedEdge[];
  removed: RemovedEdge[];
}

interface EdgesFile {
  generatedAt: string;
  edges: PromotedEdge[];
  removed?: RemovedEdge[];
}

const layerOf = (f: EdgesFile): EdgeLayer => ({ edges: f.edges, removed: f.removed ?? [] });

type Failure = { ok: false; error: string; status?: number };
type Success = { ok: true; already?: boolean; canonical?: boolean; layer?: EdgeLayer };
export type EdgeResult = Success | Failure;

/** Sortierter Paar-Schlüssel — Grundlage der richtungslosen Kanten-Dedup.
 *  pairKey(a,b) === pairKey(b,a), sonst würde dieselbe Verbindung doppelt
 *  promotebar (exportiert für Unit-Tests). */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function authHeaders(token: string) {
  return {
    "Authorization": `Bearer ${token}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "dt-concept-edges",
  };
}

async function fetchEdges(token: string): Promise<{ file: EdgesFile; sha: string | null }> {
  const url = `${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${EDGES_PATH}?ref=${REPO_BRANCH}`;
  const res = await fetch(url, { headers: authHeaders(token) });
  if (res.status === 404) {
    return { file: { generatedAt: new Date().toISOString(), edges: [] }, sha: null };
  }
  if (!res.ok) throw new Error(`GET concept-edges: ${res.status} ${res.statusText}`);
  const data = await res.json();
  const content = Buffer.from(data.content, "base64").toString("utf-8");
  return { file: JSON.parse(content), sha: data.sha };
}

/**
 * Der Stand der Schicht, wie ihn der nächste Schreibvorgang sähe: über die
 * Contents-API, nicht über Raw (das hinkt Minuten nach).
 */
export async function readEdgeLayer(): Promise<EdgeLayer> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN fehlt — erhobene Kanten nicht lesbar");
  return layerOf((await fetchEdges(token)).file);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const MAX_ATTEMPTS = 8;

/**
 * Liest die Datei, lässt `change` entscheiden und schreibt. Bei 409
 * (gleichzeitiger Schreiber — CI, anderer Admin) wird der frische Stand geholt
 * und `change` NEU gefragt, statt dem Aufrufer „erneut versuchen" zurückzugeben.
 *
 * `change` bekommt die ganze Datei und gibt die ganze Datei zurück: wer nur
 * `edges` neu zusammensetzt, löscht `removed` still mit.
 */
async function mutateEdges(
  token: string,
  message: string,
  change: (file: EdgesFile) => { next: Omit<EdgesFile, "generatedAt"> } | { done: EdgeResult },
): Promise<EdgeResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const { file, sha } = await fetchEdges(token);
      const c = change(file);
      if ("done" in c) return c.done;
      const updated: EdgesFile = { ...c.next, generatedAt: new Date().toISOString() };
      const putRes = await fetch(`${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${EDGES_PATH}`, {
        method: "PUT",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          content: Buffer.from(JSON.stringify(updated, null, 2), "utf-8").toString("base64"),
          branch: REPO_BRANCH,
          ...(sha ? { sha } : {}),
        }),
      });
      if (putRes.ok) return { ok: true, layer: layerOf(updated) };
      if (putRes.status === 409) {
        // SHA-Konflikt → frisch holen + neu entscheiden + erneut PUT
        await sleep(150 * (attempt + 1) + Math.floor(Math.random() * 150));
        continue;
      }
      const txt = await putRes.text().catch(() => "");
      return { ok: false, error: `PUT concept-edges: ${putRes.status} — ${txt.slice(0, 120)}` };
    } catch (err) {
      if (attempt === MAX_ATTEMPTS - 1) return { ok: false, error: err instanceof Error ? err.message : String(err) };
      await sleep(150 * (attempt + 1));
    }
  }
  return { ok: false, error: `Schreibkonflikt nach ${MAX_ATTEMPTS} Versuchen — bitte erneut versuchen` };
}

const samePair = (key: string) => (e: { source: string; target: string }) => pairKey(e.source, e.target) === key;
const datum = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

/**
 * Erhebt eine werdende Verbindung in den Kanon. Dedupt gegen bestehende
 * (sortiertes Paar) — doppeltes Promoten ist ein No-op-Erfolg.
 *
 * `validIds` (optional): wenn gesetzt, müssen source UND target darin liegen
 * (statische NODES ∪ dynamische Begriffe) — verhindert Kanten auf Unsinn-IDs.
 *
 * `canonicalKeys` (optional): pairKeys der statischen Kanten aus
 * conceptGraph.ts (graphContext.canonicalEdgeKeys). Steht die Verbindung dort
 * schon, wird NICHTS geschrieben — sonst entsteht eine tote Dublette, die zur
 * Laufzeit nichts bewirkt (das ADJACENCY-Set im Client dedupt ohnehin) und nur
 * die Wachstums-Schicht verrauscht. Das ist kein Fehler: die Verbindung, die
 * der Admin erheben will, existiert ja bereits — daher `already: true` plus
 * `canonical: true`, damit die Oberfläche beide Fälle unterscheiden kann.
 *
 * Wurde das Paar bewusst entfernt, scheitert die Erhebung mit dem Grund von
 * damals. Nur `restore: true` hebt die Entscheidung auf; Notiz und Evidenz
 * kommen dann aus der alten Kante, sofern der Aufruf keine eigenen nennt.
 */
export async function promoteEdge(input: {
  source: string; target: string; note?: string; evidence?: number; actor: string;
  validIds?: Set<string>;
  canonicalKeys?: Set<string>;
  restore?: boolean;
}): Promise<EdgeResult> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { ok: false, error: "GITHUB_TOKEN fehlt — Kante nicht persistierbar" };

  const source = String(input.source ?? "").trim();
  const target = String(input.target ?? "").trim();
  if (!source || !target) return { ok: false, error: "source/target fehlt" };
  if (source === target) return { ok: false, error: "source und target identisch" };
  if (input.validIds) {
    if (!input.validIds.has(source)) return { ok: false, error: `unbekannter Begriff: ${source}` };
    if (!input.validIds.has(target)) return { ok: false, error: `unbekannter Begriff: ${target}` };
  }

  const key = pairKey(source, target);

  // Steht die Kante bereits statisch im Kanon? Dann ist nichts zu tun — kein
  // Netzwerk-Call, kein Schreiben.
  if (input.canonicalKeys?.has(key)) return { ok: true, already: true, canonical: true };

  return mutateEdges(token, `concept-edges: ${input.restore ? "restore" : "promote"} ${source}—${target} [${input.actor}]`, file => {
    if (file.edges.some(samePair(key))) return { done: { ok: true, already: true, layer: layerOf(file) } };
    const gone = file.removed?.find(samePair(key));
    if (gone && !input.restore) {
      return { done: {
        ok: false, status: 409,
        error: `Diese Kante wurde am ${datum(gone.removedAt)} bewusst entfernt: ${gone.reason} — wieder erheben unter /admin/health → „Erhobene Kanten".`,
      } };
    }
    const note = input.note ?? gone?.note;
    const evidence = typeof input.evidence === "number" ? input.evidence : gone?.evidence;
    const edge: PromotedEdge = {
      source, target,
      ...(note ? { note: note.slice(0, 280) } : {}),
      ...(typeof evidence === "number" ? { evidence } : {}),
      createdAt: new Date().toISOString(),
      actor: input.actor,
    };
    return { next: {
      ...file,
      edges: [...file.edges, edge],
      ...(gone ? { removed: file.removed!.filter(e => e !== gone) } : {}),
    } };
  });
}

/**
 * Nimmt eine erhobene Kante wieder heraus und hält fest, warum. Der Grund ist
 * Pflicht: ohne ihn stünde später nur da, DASS entschieden wurde.
 *
 * Nur die gewachsene Schicht — Kanten aus conceptGraph.ts ändert man dort.
 *
 * `grownIds`: erhobene Begriffe (concept-nodes.json). Sie hängen allein an
 * erhobenen Kanten; ihre letzte zu nehmen ließe den Begriff unerreichbar zurück
 * und der Topologie-Wächter schlüge im nächsten Rebuild Alarm
 * (`isolated-promoted-node`).
 */
export async function demoteEdge(input: {
  source: string; target: string; reason: string; actor: string; grownIds?: Set<string>;
}): Promise<EdgeResult> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { ok: false, error: "GITHUB_TOKEN fehlt — Entfernung nicht persistierbar" };
  const source = String(input.source ?? "").trim();
  const target = String(input.target ?? "").trim();
  const reason = String(input.reason ?? "").trim().slice(0, 280);
  if (!source || !target) return { ok: false, status: 400, error: "source/target fehlt" };
  if (!reason) return { ok: false, status: 400, error: "Grund fehlt — ohne ihn ist die Entscheidung später nicht nachvollziehbar" };

  const key = pairKey(source, target);
  return mutateEdges(token, `concept-edges: remove ${source}—${target} [${input.actor}]`, file => {
    const edge = file.edges.find(samePair(key));
    if (!edge) {
      return { done: file.removed?.some(samePair(key))
        ? { ok: true, already: true, layer: layerOf(file) }
        : { ok: false, status: 404, error: "Diese Kante steht nicht unter den erhobenen" } };
    }
    const edges = file.edges.filter(e => e !== edge);
    for (const id of [edge.source, edge.target]) {
      if (input.grownIds?.has(id) && !edges.some(e => e.source === id || e.target === id)) {
        return { done: { ok: false, status: 409, error: `Das ist die letzte Kante des erhobenen Begriffs „${id}" — er wäre im Netz nicht mehr erreichbar` } };
      }
    }
    const entry: RemovedEdge = { ...edge, reason, removedAt: new Date().toISOString(), removedBy: input.actor };
    return { next: { ...file, edges, removed: [...(file.removed ?? []), entry] } };
  });
}
