/**
 * budget.ts — harter Deckel eines Extraktionslaufs.
 *
 * `server/lib/aiBudget.ts` ist das Tageskontingent der Leser-KI
 * (ask, enkidu, analyse, …). Es lebt im Server-Prozess, kennt den
 * Apparat nicht, und ohne Env ist es unbegrenzt. Ein Lauf hier braucht
 * einen eigenen Deckel: wenige Aufrufe, wenige Tokens, danach Schluss.
 * Die Schätzung kommt von dort (`estimateTokens`, Länge/4). Die Wrapper
 * in `scripts/metawerk/lib/llm.ts` geben keine getrennten Provider-Zahlen
 * zurück; das Protokoll sagt deshalb `tokens_quelle: schaetzung`.
 */
import { estimateTokens } from "../../../server/lib/aiBudget.js";

export const DEFAULT_MAX_AUFRUFE = 2;
export const DEFAULT_MAX_TOKENS = 8000;

export interface BudgetGrenzen {
  maxAufrufe: number;
  maxTokens: number;
}

export interface BudgetStand {
  aufrufe: number;
  tokens: number;
}

export function leseBudget(opts: {
  maxAufrufe?: number;
  maxTokens?: number;
  env?: NodeJS.ProcessEnv;
} = {}): BudgetGrenzen {
  const env = opts.env ?? process.env;
  return {
    maxAufrufe: opts.maxAufrufe ?? ganzeZahl(env.APPARAT_MAX_CALLS) ?? DEFAULT_MAX_AUFRUFE,
    maxTokens: opts.maxTokens ?? ganzeZahl(env.APPARAT_MAX_TOKENS) ?? DEFAULT_MAX_TOKENS,
  };
}

/** Ganze Zahl ≥ 0. Leer oder unleserlich: undefined, der Aufrufer nimmt den Default. */
export function ganzeZahl(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return undefined;
  return Number(text);
}

/**
 * null, wenn der nächste Aufruf noch unter beide Deckel passt.
 * Sonst der Grund, den das Protokoll und die Fehlermeldung nennen.
 * Gezählt wird die geschätzte Eingabe; die Ausgabe kommt erst nach dem Aufruf dazu.
 */
export function darfRufen(
  stand: BudgetStand,
  grenzen: BudgetGrenzen,
  eingabeTokens: number
): string | null {
  if (stand.aufrufe >= grenzen.maxAufrufe) {
    return `Aufruf-Deckel ${grenzen.maxAufrufe} ist erreicht`;
  }
  if (stand.tokens + eingabeTokens > grenzen.maxTokens) {
    return `Token-Deckel ${grenzen.maxTokens} würde überschritten (bisher ${stand.tokens}, nächste Eingabe ${eingabeTokens})`;
  }
  return null;
}

export function schaetzeTokens(text: string): number {
  return estimateTokens(text);
}
