import { redactSecrets } from "./geminiHttp.js";

/**
 * Fehlertext ohne Secrets, inklusive `cause`. `fetch` meldet jeden
 * Netzwerkfehler als „fetch failed"; der Grund (ECONNRESET, Timeout, DNS)
 * steht nur in `cause`.
 */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return redactSecrets(String(err)).slice(0, 300);
  const cause = err.cause as { code?: unknown; message?: unknown } | undefined;
  const parts = [cause?.code, cause?.message].filter((p): p is string => typeof p === "string" && p !== "");
  return redactSecrets(parts.length ? `${err.message} (${parts.join(": ")})` : err.message).slice(0, 300);
}
