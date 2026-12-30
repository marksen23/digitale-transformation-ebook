/**
 * autoPromoteEdges.ts — welche reifen Verbindungen ein Automat erheben darf
 * (Phase D, `docs/begriffs-reifung.md` → 11).
 *
 * Rein, ohne IO: die Route liefert die Dateien, hier steht nur die Regel.
 * Bewusst KEINE eigene Reife-Definition. Reif ist, was der Rebuild reif nennt
 * (`computeEdgeRipeness` → `concept-ripeness.json`); eine zweite Schwelle hier
 * wären zwei Schreibweisen an zwei Orten (CLAUDE.md #25).
 *
 * Was der Automat zusätzlich verlangt, betrifft nicht das Paar, sondern die
 * Datei, aus der er liest: sie muss nach Gelegenheiten zählen und darf nicht
 * alt sein. Ein Mensch am Knopf sieht beides, ein Automat nicht.
 */
import { pairKey, type EdgeLayer } from "./conceptEdges.js";

/** Älter heißt: der Rebuild läuft nicht. Der Leser-Lauf allein stößt alle zwei Tage einen an. */
export const RIPENESS_MAX_AGE_DAYS = 7;

export interface RipeCandidate {
  a: string;
  b: string;
  /** Gelegenheiten (siehe `counting`). */
  evidence: number;
  entries?: number;
  lift: number;
  persistence: number;
}

export interface AutoPromotePlan {
  /** Gesetzt, wenn aus dieser Datei gar nicht erhoben werden darf. */
  blocked: string | null;
  generatedAt: string | null;
  /** Reife Paare in der Datei, vor jedem Abzug. */
  ripe: number;
  /** Reif, noch nicht entschieden, beide Begriffe bekannt. In der Reihenfolge, in der erhoben würde. */
  candidates: RipeCandidate[];
  /** Die ersten `max` davon. Leer bei `max` 0 oder `blocked`. */
  selected: RipeCandidate[];
  skipped: Array<{ a: string; b: string; reason: string }>;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function planAutoPromotions(input: {
  ripeness: unknown;
  layer: EdgeLayer;
  canonicalKeys: Set<string>;
  validIds: Set<string>;
  max: number;
  now: Date;
}): AutoPromotePlan {
  const plan: AutoPromotePlan = { blocked: null, generatedAt: null, ripe: 0, candidates: [], selected: [], skipped: [] };
  const file = input.ripeness as { generatedAt?: unknown; counting?: unknown; edges?: unknown } | null;
  if (!file || !Array.isArray(file.edges)) {
    plan.blocked = "concept-ripeness.json ist nicht lesbar";
    return plan;
  }
  plan.generatedAt = typeof file.generatedAt === "string" ? file.generatedAt : null;
  const stand = plan.generatedAt ? Date.parse(plan.generatedAt) : NaN;

  const promoted = new Set(input.layer.edges.map(e => pairKey(e.source, e.target)));
  const removed = new Map(input.layer.removed.map(e => [pairKey(e.source, e.target), e.reason]));

  for (const raw of file.edges as Array<Record<string, unknown>>) {
    if (raw?.ripe !== true) continue;
    plan.ripe++;
    const a = String(raw.a ?? ""), b = String(raw.b ?? "");
    const evidence = num(raw.evidence), lift = num(raw.lift), persistence = num(raw.persistence);
    const skip = (reason: string) => plan.skipped.push({ a, b, reason });
    if (!a || !b || evidence === null || lift === null || persistence === null) { skip("Eintrag unvollständig"); continue; }
    const key = pairKey(a, b);
    if (input.canonicalKeys.has(key)) { skip("steht schon im handgesetzten Netz"); continue; }
    if (promoted.has(key)) { skip("ist schon erhoben"); continue; }
    if (removed.has(key)) { skip(`bewusst entfernt: ${removed.get(key)}`); continue; }
    const fremd = [a, b].find(id => !input.validIds.has(id));
    if (fremd) { skip(`unbekannter Begriff: ${fremd}`); continue; }
    const entries = num(raw.entries);
    plan.candidates.push({ a, b, evidence, lift, persistence, ...(entries !== null ? { entries } : {}) });
  }

  // Die tragfähigste zuerst; der Schlüssel am Ende hält die Reihenfolge stabil.
  plan.candidates.sort((x, y) =>
    y.evidence - x.evidence || y.lift - x.lift || pairKey(x.a, x.b).localeCompare(pairKey(y.a, y.b)));

  if (file.counting !== "occasions") {
    plan.blocked = "die Datei zählt noch Einträge statt Gelegenheiten";
  } else if (!Number.isFinite(stand)) {
    plan.blocked = "die Datei nennt nicht, von wann sie ist";
  } else if (input.now.getTime() - stand > RIPENESS_MAX_AGE_DAYS * 86_400_000) {
    plan.blocked = `die Datei ist älter als ${RIPENESS_MAX_AGE_DAYS} Tage (Stand ${plan.generatedAt!.slice(0, 10)})`;
  }
  if (!plan.blocked) plan.selected = plan.candidates.slice(0, Math.max(0, Math.floor(input.max)));
  return plan;
}

const de = (n: number) => String(n).replace(".", ",");

/** Die Notiz an der Kante: woran der Automat sie erkannt hat. Ein Mensch liest sie beim Zurücknehmen. */
export function autoPromoteNote(c: RipeCandidate): string {
  const aus = c.entries !== undefined && c.entries !== c.evidence ? ` aus ${c.entries} Einträgen` : "";
  return `Automatisch erhoben: ${c.evidence} Gelegenheiten${aus}, ${de(c.lift)}-mal häufiger als erwartet, ${c.persistence} Tagespunkte in Folge.`;
}
