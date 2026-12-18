/**
 * llm.ts — nutzt die vorhandenen Wrapper (server/lib/geminiText.ts,
 * server/lib/claudeClient.ts). Keine neue Infrastruktur, keine eigenen Keys.
 */
import { callGemini, getLastGeminiError } from "../../../server/lib/geminiText.js";
import { callClaude, getClaudeModel, getLastClaudeError, isClaudeAvailable } from "../../../server/lib/claudeClient.js";
import { getKeys, fetchEmbedding } from "../../../server/lib/embeddingClient.js";

export type Backend = "auto" | "gemini" | "claude";

export const METAWERK_MODEL = process.env.METAWERK_MODEL?.trim() || "gemini-2.5-pro";

export function availableBackends(): { gemini: boolean; claude: boolean } {
  return { gemini: getKeys().length > 0, claude: isClaudeAvailable() };
}

export interface CallModelOpts {
  maxTokens?: number;
  temperature?: number;
}

export async function callModel(
  system: string,
  user: string,
  backend: Backend,
  opts: CallModelOpts = {}
): Promise<{ text: string; model: string } | { error: string }> {
  const av = availableBackends();
  const maxTokens = opts.maxTokens ?? 3500;
  const temperature = opts.temperature ?? 0.85;
  const useGemini = backend === "gemini" || (backend === "auto" && av.gemini);
  if (useGemini) {
    const text = await callGemini({ system, user, maxTokens, temperature, model: METAWERK_MODEL, thinkingBudget: 1024 });
    if (text) return { text, model: METAWERK_MODEL };
    if (backend === "gemini" || !av.claude) return { error: `Gemini: ${getLastGeminiError() ?? "keine Antwort"}` };
  }
  if (backend === "claude" || av.claude) {
    const text = await callClaude({ system, user, maxTokens, temperature });
    if (text) return { text, model: getClaudeModel() };
    return { error: `Claude: ${getLastClaudeError() ?? "keine Antwort"}` };
  }
  return { error: "Kein Schlüssel gesetzt (GEMINI_API_KEY[S]/_FALLBACK oder ANTHROPIC_API_KEY). Mit --dry-run läuft die Pipeline ohne Modell." };
}

export async function embedQuery(text: string): Promise<number[] | null> {
  return getKeys().length ? fetchEmbedding(text, { maxRetries: 2 }) : null;
}
