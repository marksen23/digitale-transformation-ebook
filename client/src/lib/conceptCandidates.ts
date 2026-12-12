import { fetchCorpus } from "./corpusFetch";
/**
 * conceptCandidates.ts — lädt die build-präkomputierten Begriffs-Kandidaten
 * (client/public/resonanzen-concept-candidates.json, Phase 5c-Erweiterung).
 *
 * Knoten-Analog zu den Kanten-Vorschlägen (resonanzen-link-predictions.json):
 * Cluster kuratierter Resonanzen, die distinkt zu allen bestehenden Begriffen
 * sind und genug Evidenz tragen — emergente Themen, die das Begriffsnetz noch
 * nicht abbildet. Advisory: dient als Vorbefüllung für /api/admin/propose-concept,
 * die Annahme/Autorisierung bleibt menschlich. Fail-soft: fehlt/kaputt → leer.
 */
export interface ConceptCandidate {
  /** Vorschlag für das Label (häufigstes nomenartiges Keyword) — der Mensch
   *  finalisiert ihn. */
  suggestedLabel: string;
  /** Gesetzt, wenn das Label einen BESTEHENDEN Begriff nennt: dann ist das
   *  Cluster Gravitation zu ihm und kein neuer Begriff. Nur in `gravitation`. */
  belongsTo?: string | null;
  /** Warum kein Label trug (nur bei Clustern, die es nicht in die Listen
   *  schaffen — sie stehen gezählt in `stats`, nicht hier). */
  labelReason?: "kein-nomen" | "keine-keywords" | null;
  /** Anteil kuratierter Einträge, die das Label enthalten. Hoch = sagt wenig. */
  docFrequency?: number;
  /** Anteil der Vorkommen, die in Satzmitte großgeschrieben sind → Nomen. */
  nounShare?: number;
  keywords: Array<{ word: string; count: number }>;
  /** Clustergröße = Zahl tragender kuratierter Resonanzen. */
  evidence: number;
  /** 1 − maxCosine(Centroid, bestehende Begriffe). Hoch = neuartig. */
  distinctness: number;
  /** Nächstliegender bestehender Begriff → Anker-Vorschlag fürs Formular. */
  nearestConcept: string | null;
  nearestSim: number;
  /** Bis 5 Beispiel-Resonanzen aus dem Cluster (Permalink-fähig). */
  sampleEntryIds: string[];
  /** Weitere Cluster mit demselben Label, die zusammengefasst wurden. */
  siblingClusters?: number;
}

export interface ConceptCandidatesFile {
  generatedAt: string;
  /** Konfigurierte Schwellen; `DISTINCT_Q`-Werte können Text sein
   *  („übergangen"), darum nicht nur `number`. */
  thresholds: Record<string, number | string>;
  /** Tatsächlich angewandte Schwellen inkl. der aus dem Quantil abgeleiteten
   *  Distinktheit. Fehlt in Dateien aus Builds vor dem 12.12.2026. */
  applied?: { distinctMinApplied: number; distinctFromQuantile: boolean; distinctQ: number };
  candidates: ConceptCandidate[];
  /** Cluster, deren Label ein bestehender Begriff ist: Material, das sich um
   *  ihn sammelt — kein Vorschlag. Fehlt in älteren Dateien. */
  gravitation?: ConceptCandidate[];
  stats: Record<string, unknown>;
}

let _cache: ConceptCandidatesFile | null = null;
let _promise: Promise<ConceptCandidatesFile | null> | null = null;

export function loadConceptCandidates(): Promise<ConceptCandidatesFile | null> {
  if (_cache) return Promise.resolve(_cache);
  if (_promise) return _promise;
  _promise = fetchCorpus("/resonanzen-concept-candidates.json")
    .then(r => (r.ok ? r.json() : null))
    .then((data: ConceptCandidatesFile | null) => {
      if (data && Array.isArray(data.candidates)) {
        _cache = data;
        return data;
      }
      return null;
    })
    .catch(() => null);
  return _promise;
}

export function invalidateConceptCandidates(): void {
  _cache = null;
  _promise = null;
}
