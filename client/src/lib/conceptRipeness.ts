/**
 * conceptRipeness.ts — die Reifegrade werdender Verbindungen (Phase B) für die
 * Oberfläche lesbar machen.
 *
 * Gerechnet werden sie im Rebuild (`scripts/lib/concept-ripeness-utils.ts`
 * → `client/public/concept-ripeness.json`): sechs Maße je Begriffspaar über dem
 * Gravitations-Verlauf aus Phase A. Sie beantworten die Frage, die eine
 * einzelne Kookkurrenz-Zahl nicht beantworten kann — trägt diese Verbindung,
 * oder treffen sich nur zwei häufige Begriffe?
 *
 * Bis zum 26.12.2026 kam die Datei im Frontend **nirgends** vor. Der Mensch, der
 * erhebt, sah an seinem Knopf nur `resonanzen-link-predictions.json`: die rohe
 * Kookkurrenz, deren Unzulänglichkeit der Anlass für Phase B war. Das Signal
 * existierte, wurde im Rebuild als `::notice::` gemeldet — und die Stelle, die
 * danach handeln soll, erfuhr davon nichts (dasselbe Muster wie CLAUDE.md
 * #14/#16/#18/#20).
 *
 * Fail-soft: fehlt die Datei oder ist sie kaputt, bleibt die Liste genau so
 * brauchbar wie vorher. Ein Reifegrad ist eine Zusatz-Auskunft, keine
 * Voraussetzung.
 */

/** Die sechs Bedingungen, in der Reihenfolge des Rechenwegs. */
export type RipenessCondition =
  | "evidence"
  | "degree"
  | "spread"
  | "endpointSpread"
  | "persistence"
  | "lift";

export interface EdgeRipeness {
  a: string;
  b: string;
  /** Gelegenheiten, bei denen beide Begriffe gewählt wurden (siehe `counting`). */
  evidence: number;
  /** Kuratierte Einträge, die beide berühren — die ältere, größere Zählung. */
  entries?: number;
  /** Verschiedene weitere Begriffe, die die tragenden Einträge berühren. */
  degree: number;
  spread: number;
  endpointSpread: number;
  /** Aufeinanderfolgende Tagespunkte am Ende des Gravitations-Verlaufs. */
  persistence: number;
  /** Punkte des Verlaufs insgesamt — `persistence` ist daran zu messen. */
  runs: number;
  firstSeen: string;
  lastSeen: string;
  /** beobachtet/erwartet. */
  lift: number;
  topNeighbours: Array<{ id: string; count: number }>;
  ripe: boolean;
  /**
   * Was fehlt, als fertige Aussage aus dem Rebuild: `"evidence 2 < 3"` — Maß,
   * Ist-Wert, Schwelle. KEINE nackten Schlüssel; zum Anzeigen `missingLabel`.
   * Leer bei `ripe`.
   */
  missing: string[];
}

export interface RipenessThresholds {
  degreeMin: number;
  spreadMin: number;
  endpointSpreadMin: number;
  persistenceMin: number;
  evidenceMin: number;
  liftMin: number;
}

export interface ConceptRipenessFile {
  generatedAt: string;
  basis?: string;
  /** Was `evidence` zählt. Fehlt das Feld, stammt die Datei aus einem Rebuild vor
   *  dem 26.12.2026 und zählt Einträge — dann ist „reif" dort zu großzügig. */
  counting?: "occasions";
  thresholds: RipenessThresholds;
  edges: EdgeRipeness[];
  stats: {
    curated: number;
    points: number;
    pairs: number;
    ripe: number;
    maxPersistence?: number;
    maxDegree?: number;
    medianDegree?: number;
    medianSpread?: number;
    medianLift?: number;
  };
}

/**
 * Schlüssel eines ungeordneten Paares. Die Reifegrade stehen unter `a`/`b`, die
 * Kandidatenliste unter `source`/`target`, und keine der beiden Seiten
 * garantiert eine Reihenfolge — ein Schlüssel, der die Richtung mitnimmt, würde
 * die Hälfte der Treffer verlieren.
 */
export function ripenessPairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

/** Nachschlagewerk Paar → Reifegrad. Leer, wenn die Datei fehlt. */
export function ripenessIndex(file: ConceptRipenessFile | null): Map<string, EdgeRipeness> {
  const map = new Map<string, EdgeRipeness>();
  for (const e of file?.edges ?? []) map.set(ripenessPairKey(e.a, e.b), e);
  return map;
}

/** Deutsche Namen der Bedingungen — für „es fehlt: …". */
export const CONDITION_LABEL: Record<RipenessCondition, string> = {
  evidence: "Belege",
  degree: "Umfeld",
  spread: "Streuung",
  endpointSpread: "Herkunft",
  persistence: "Dauer",
  lift: "Dichte",
};

/**
 * `"evidence 2 < 3"` → `"Belege 2 < 3"`. Ist- und Sollwert bleiben stehen: erst
 * sie sagen, ob ein Paar knapp oder weit davon entfernt ist. Ein unbekanntes Maß
 * wird unübersetzt gezeigt statt verschluckt.
 */
export function missingLabel(aussage: string): string {
  const [mass = "", ...rest] = aussage.split(" ");
  const label = (CONDITION_LABEL as Record<string, string | undefined>)[mass];
  return label ? [label, ...rest].join(" ") : aussage;
}

/**
 * `"1 Beleg aus 3 Einträgen"` — beide Zahlen nebeneinander, damit sichtbar
 * bleibt, was die Zählung nach Gelegenheiten weglässt. Ohne `entries` (ältere
 * Datei) nur, was dort steht: Einträge.
 */
export function belegText(e: Pick<EdgeRipeness, "evidence" | "entries">): string {
  const eintraege = (n: number, dativ: boolean) => `${n} ${n === 1 ? "Eintrag" : dativ ? "Einträgen" : "Einträge"}`;
  if (e.entries === undefined) return eintraege(e.evidence, false);
  return `${e.evidence} ${e.evidence === 1 ? "Beleg" : "Belege"} aus ${eintraege(e.entries, true)}`;
}

/**
 * Sortiert so, wie entschieden wird: reife zuerst, darunter die, denen am
 * wenigsten fehlt, und bei Gleichstand die länger tragenden. Paare ohne
 * Reifegrad (die Datei kennt nicht alle Kandidaten) kommen ans Ende — sie sind
 * nicht schlecht, nur ungemessen.
 */
export function compareByRipeness(
  x: EdgeRipeness | undefined,
  y: EdgeRipeness | undefined,
): number {
  if (!x && !y) return 0;
  if (!x) return 1;
  if (!y) return -1;
  if (x.ripe !== y.ripe) return x.ripe ? -1 : 1;
  if (x.missing.length !== y.missing.length) return x.missing.length - y.missing.length;
  if (x.persistence !== y.persistence) return y.persistence - x.persistence;
  return y.evidence - x.evidence;
}

/**
 * Lädt die Datei. Fail-soft wie `conceptCandidates.ts`: jedes Problem ergibt
 * `null`, und der Aufrufer zeigt die Liste dann ohne Reifegrade.
 */
export async function loadConceptRipeness(
  fetchJson: <T>(path: string) => Promise<T | null>,
): Promise<ConceptRipenessFile | null> {
  const raw = await fetchJson<ConceptRipenessFile>("/concept-ripeness.json");
  if (!raw || !Array.isArray(raw.edges) || !raw.thresholds) return null;
  return raw;
}
