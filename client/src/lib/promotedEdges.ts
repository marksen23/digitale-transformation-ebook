import { fetchCorpus } from "./corpusFetch";
/**
 * promotedEdges.ts — lädt die server-persistierte Wachstums-Schicht des
 * Begriffsnetzes (client/public/concept-edges.json).
 *
 * Diese Kanten wurden aus der Wissens-Landkarte in den Kanon erhoben
 * (Phase 5b). Komplementär zu den statischen EDGES in conceptGraph.ts und zu
 * den privaten UserEdges (localStorage). Fail-soft: fehlt/kaputt → leere Liste.
 *
 * Dieselbe Datei führt unter `removed`, was ein Mensch bewusst wieder
 * herausgenommen hat. Wer Kandidaten oder werdende Verbindungen zeigt, muss
 * beide Seiten abziehen (`decidedPairs`).
 */
export interface PromotedEdge {
  source: string;
  target: string;
  note?: string;
  evidence?: number;
  createdAt: string;
  actor: string;
}

/** Bewusst herausgenommen: die Kante, wie sie stand, plus die Entscheidung. */
export interface RemovedEdge extends PromotedEdge {
  reason: string;
  removedAt: string;
  removedBy: string;
}

export interface EdgeLayer {
  edges: PromotedEdge[];
  removed: RemovedEdge[];
}

export const EMPTY_EDGE_LAYER: EdgeLayer = { edges: [], removed: [] };

/** Richtungsloser Schlüssel, gleich dem in server/lib/conceptEdges.ts. */
export function edgePairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Alle Paare, über die schon entschieden wurde — erhoben ODER entfernt. */
export function decidedPairs(layer: EdgeLayer): Set<string> {
  return new Set([...layer.edges, ...layer.removed].map(e => edgePairKey(e.source, e.target)));
}

/** Ältere Dateien kennen `removed` nicht; das ist kein Fehler. */
export function parseEdgeLayer(data: unknown): EdgeLayer {
  const d = data as { edges?: unknown; removed?: unknown } | null | undefined;
  return {
    edges: Array.isArray(d?.edges) ? (d.edges as PromotedEdge[]) : [],
    removed: Array.isArray(d?.removed) ? (d.removed as RemovedEdge[]) : [],
  };
}

let _promise: Promise<EdgeLayer> | null = null;

export function loadEdgeLayer(): Promise<EdgeLayer> {
  _promise ??= fetchCorpus("/concept-edges.json")
    .then(r => (r.ok ? r.json() : null))
    .then(parseEdgeLayer)
    .catch(() => EMPTY_EDGE_LAYER);
  return _promise;
}

export function loadPromotedEdges(): Promise<PromotedEdge[]> {
  return loadEdgeLayer().then(l => l.edges);
}

/**
 * Übernimmt den Stand, den der Server gerade geschrieben hat. Neu laden genügt
 * nicht: /concept-edges.json kommt aus einem Cache von fünf Minuten, die eigene
 * Änderung wäre so lange unsichtbar.
 */
export function adoptEdgeLayer(data: unknown): EdgeLayer | null {
  const layer = (data as { layer?: unknown } | null | undefined)?.layer;
  if (!layer) return null;
  const parsed = parseEdgeLayer(layer);
  _promise = Promise.resolve(parsed);
  return parsed;
}

export function invalidatePromotedEdges(): void {
  _promise = null;
}
