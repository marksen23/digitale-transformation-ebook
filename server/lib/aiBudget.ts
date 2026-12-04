/**
 * Tagesbudget der Leser-KI. Zähler leben im Prozess und beginnen
 * jeden UTC-Tag bei null. Kein Limit, solange die Env-Variablen leer sind.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export const AI_ENDPOINTS = [
  "ask",
  "analyse-cluster",
  "analyse-pair",
  "analyse-path",
  "passage-resonanz",
  "graph-chat",
  "weiterdenken",
  "enkidu",
  "translate",
] as const;

export type AiEndpoint = (typeof AI_ENDPOINTS)[number];

export interface AiBudgetLimits {
  requests: number | null;
  tokens: number | null;
  killed: boolean;
}

export interface AiEndpointCount {
  endpoint: AiEndpoint;
  requests: number;
  tokens: number;
}

export interface AiBudgetSnapshot {
  day: string;
  killed: boolean;
  requests: number;
  tokens: number;
  requestBudget: number | null;
  tokenBudget: number | null;
  warning: string | null;
  endpoints: AiEndpointCount[];
}

const store = new AsyncLocalStorage<{ tokens: number }>();
const counts = new Map<string, Map<AiEndpoint, { requests: number; tokens: number }>>();

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function positiveInt(raw: string | undefined): number | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.floor(value);
}

export function readAiBudgetLimits(env: NodeJS.ProcessEnv = process.env): AiBudgetLimits {
  return {
    requests: positiveInt(env.AI_DAILY_BUDGET_REQUESTS),
    tokens: positiveInt(env.AI_DAILY_TOKEN_BUDGET),
    killed: (env.AI_KILL_SWITCH ?? "").trim() === "1",
  };
}

export function estimateTokens(text: string): number {
  const length = text.trim().length;
  if (length === 0) return 0;
  return Math.ceil(length / 4);
}

/** Gemini-usageMetadata, sonst eine Schätzung aus dem Text. */
export function tokensFromGemini(payload: unknown, fallbackText: string): number {
  const usage = (payload as { usageMetadata?: { totalTokenCount?: unknown } } | null)?.usageMetadata;
  const reported = usage?.totalTokenCount;
  if (typeof reported === "number" && reported > 0) return Math.floor(reported);
  return estimateTokens(fallbackText);
}

export function noteAiTokens(amount: number): void {
  const current = store.getStore();
  if (!current || !Number.isFinite(amount) || amount <= 0) return;
  current.tokens += Math.floor(amount);
}

export function runWithAiEndpoint<T>(fn: () => T): T {
  return store.run({ tokens: 0 }, fn);
}

export function currentAiTokens(): number {
  return store.getStore()?.tokens ?? 0;
}

function dayMap(day: string): Map<AiEndpoint, { requests: number; tokens: number }> {
  let map = counts.get(day);
  if (!map) {
    map = new Map();
    counts.set(day, map);
  }
  return map;
}

export function recordAiUse(endpoint: AiEndpoint, requests: number, tokens: number, now = new Date()): void {
  const cell = dayMap(utcDay(now)).get(endpoint) ?? { requests: 0, tokens: 0 };
  cell.requests += requests;
  cell.tokens += tokens;
  dayMap(utcDay(now)).set(endpoint, cell);
}

export function aiBudgetSnapshot(now = new Date(), env: NodeJS.ProcessEnv = process.env): AiBudgetSnapshot {
  const limits = readAiBudgetLimits(env);
  const day = utcDay(now);
  const map = counts.get(day) ?? new Map();
  const endpoints = AI_ENDPOINTS.map(endpoint => ({
    endpoint,
    requests: map.get(endpoint)?.requests ?? 0,
    tokens: map.get(endpoint)?.tokens ?? 0,
  }));
  const requests = endpoints.reduce((sum, item) => sum + item.requests, 0);
  const tokens = endpoints.reduce((sum, item) => sum + item.tokens, 0);
  return {
    day,
    killed: limits.killed,
    requests,
    tokens,
    requestBudget: limits.requests,
    tokenBudget: limits.tokens,
    warning: budgetWarning(requests, tokens, limits),
    endpoints,
  };
}

function budgetWarning(requests: number, tokens: number, limits: AiBudgetLimits): string | null {
  if (limits.killed) return "Notausschalter ist an. Die Leser-KI antwortet nicht.";
  const requestRatio = limits.requests ? requests / limits.requests : 0;
  const tokenRatio = limits.tokens ? tokens / limits.tokens : 0;
  if (requestRatio >= 1 || tokenRatio >= 1) return "Das Tageskontingent ist erreicht.";
  if (requestRatio >= 0.8 || tokenRatio >= 0.8) return "Das Tageskontingent ist zu achtzig Prozent ausgeschöpft.";
  return null;
}

export function aiBudgetDecision(now = new Date(), env: NodeJS.ProcessEnv = process.env):
  | { allow: true }
  | { allow: false; status: 429 | 503; error: string } {
  const limits = readAiBudgetLimits(env);
  if (limits.killed) {
    return { allow: false, status: 503, error: "Die KI-Antworten sind vorübergehend abgeschaltet. Bitte später wieder versuchen." };
  }
  const snap = aiBudgetSnapshot(now, env);
  if (limits.requests !== null && snap.requests >= limits.requests) {
    return { allow: false, status: 429, error: "Das Tageskontingent für KI-Anfragen ist erreicht. Bitte morgen wieder versuchen." };
  }
  if (limits.tokens !== null && snap.tokens >= limits.tokens) {
    return { allow: false, status: 429, error: "Das Tageskontingent für KI-Antworten ist aufgebraucht. Bitte morgen wieder versuchen." };
  }
  return { allow: true };
}

export function resetAiBudgetForTests(): void {
  counts.clear();
}
