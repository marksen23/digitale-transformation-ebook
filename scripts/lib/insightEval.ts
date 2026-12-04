/**
 * Eval vor der automatischen Veröffentlichung: Leerformeln, Dubletten,
 * Quelltreue, Stimme. Unter der Schwelle wird der ganze Schwung zurückgehalten.
 */
import { voiceViolations } from "./insightRegen.js";

/** Anteil bestandener Sätze, ab dem veröffentlicht werden darf. */
export const PUBLISH_SCORE_MIN = 0.8;

const EMPTY_PHRASE = [
  /es ist wichtig/i,
  /in der heutigen zeit/i,
  /es bleibt festzuhalten/i,
  /nicht zu untersch[aä]tzen/i,
  /im grunde genommen/i,
  /gewisserma[sß]en/i,
];

export type EvalCheck = "leerformel" | "dublette" | "quelle" | "stimme";

export interface EvalItem {
  id: string;
  text: string;
  /** Antwort, aus der der Satz kommen soll. Fehlt sie, entfällt die Quelltreue. */
  sourceText?: string;
}

export interface EvalFailure {
  id: string;
  checks: EvalCheck[];
}

export interface EvalResult {
  score: number;
  pass: boolean;
  failures: EvalFailure[];
}

function contentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(word => word.length >= 4);
}

export function isEmptyPhrase(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.split(/\s+/).filter(Boolean).length < 4) return true;
  return EMPTY_PHRASE.some(re => re.test(trimmed));
}

/** Dieselben Inhaltswörter zu mindestens 80 Prozent: eine Dublette. */
export function isNearDuplicate(text: string, others: string[]): boolean {
  const mine = new Set(contentWords(text));
  if (mine.size === 0) return false;
  for (const other of others) {
    const theirs = new Set(contentWords(other));
    if (theirs.size === 0) continue;
    let shared = 0;
    for (const word of mine) if (theirs.has(word)) shared += 1;
    const union = mine.size + theirs.size - shared;
    if (union > 0 && shared / union >= 0.8) return true;
  }
  return false;
}

/**
 * Mindestens die Hälfte der längeren Wörter des Satzes steht in der Quelle.
 * Ohne Quelle gilt der Satz hier als nicht prüfbar und besteht.
 */
export function isSourceFaithful(text: string, source: string | undefined): boolean {
  if (!source?.trim()) return true;
  const mine = contentWords(text).filter(word => word.length >= 5);
  if (mine.length === 0) return false;
  const hay = source.toLowerCase();
  const hits = mine.filter(word => hay.includes(word)).length;
  return hits / mine.length >= 0.5;
}

export function evalPublishBatch(items: EvalItem[], min = PUBLISH_SCORE_MIN): EvalResult {
  if (items.length === 0) return { score: 1, pass: true, failures: [] };
  const failures: EvalFailure[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const checks: EvalCheck[] = [];
    if (isEmptyPhrase(item.text)) checks.push("leerformel");
    const others = items.filter((_, j) => j !== i).map(entry => entry.text);
    if (isNearDuplicate(item.text, others)) checks.push("dublette");
    if (!isSourceFaithful(item.text, item.sourceText)) checks.push("quelle");
    if (voiceViolations(item.text).length > 0) checks.push("stimme");
    if (checks.length > 0) failures.push({ id: item.id, checks });
  }
  const score = (items.length - failures.length) / items.length;
  return { score, pass: score + 1e-9 >= min, failures };
}
