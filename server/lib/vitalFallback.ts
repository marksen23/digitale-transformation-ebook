/**
 * vitalFallback.ts — Claude als Notnagel für die lebensnotwendigen KI-Flächen.
 *
 * Zweck (Entscheidung Markus, 2026-11-30): Wenn das Gemini-Kontingent
 * erschöpft ist, soll die Seite nicht tot wirken. Claude springt dann ein —
 * aber **nur** für die Flächen, ohne die die Seite nicht benutzbar ist:
 * `ask`, `enkidu`, `analyse`, `dialog`. Bewusst NICHT für `passage`,
 * `translate` oder den internen `werkRetrieval`-Pfad: die dürfen ausfallen,
 * ohne dass die Seite unbrauchbar wird, und jeder zusätzliche Pfad kostet
 * Anthropic-Guthaben.
 *
 * Deshalb liegt der Notnagel NICHT in `generateFlashContent` selbst (daran
 * hängen auch die nicht-lebensnotwendigen Routen), sondern in einem Wrapper,
 * den die vier Routen ausdrücklich aufrufen. Wer den Notnagel hat, ist damit
 * greppbar: `generateVitalContent` bzw. `vital: true`.
 *
 * Auslöser ist ausschließlich **Erschöpfung** (`classifyError` → `billing`
 * oder `quota`), nicht jeder Fehler. Ein Netzwerkhänger oder ein 400 würde
 * sonst Anthropic-Kosten auslösen, ohne dass ein Engpass vorliegt.
 *
 * Grenzen, bewusst in Kauf genommen:
 *   - `temperature` geht verloren. Die Leser-Routen setzen hohe Werte für den
 *     Ton (Enkidu 0.9, Dialog 0.85); die Anthropic-Messages-API lehnt den
 *     Parameter seit API-Version 2026-10-21 ab. Notnagel-Antworten klingen
 *     also etwas nüchterner. Besser als eine tote Seite, aber kein stiller
 *     Ersatz.
 *   - Mehr-Runden-Verläufe werden zu einem Transkript verflacht (Claude
 *     bekommt system + einen user-Text). Für einen Notbetrieb ausreichend.
 */
import { classifyError } from "./embeddingClient.js";
import { generateFlashContent, USER_FLASH_MODEL, type FlashGenResult } from "./geminiText.js";

/** Abschaltbar, aber standardmäßig AN: ein Notnagel, den man erst einschalten
 *  muss, hilft im Ernstfall nicht. */
export function vitalFallbackEnabled(): boolean {
  return (process.env.VITAL_CLAUDE_FALLBACK ?? "1").trim() !== "0";
}

/**
 * Ist das Gemini-Kontingent erschöpft (und nicht bloß ein transienter Fehler)?
 * `generateFlashContent` hat zu diesem Zeitpunkt bereits ALLE Keys inklusive
 * `GEMINI_API_KEY_FALLBACK` durchrotiert — ein `billing`/`quota` hier heißt
 * also: kein Gemini-Key kann mehr liefern.
 */
export function isExhausted(status: number | null, errorDetail: string | null): boolean {
  if (status === null) return false;
  const cls = classifyError(status, errorDetail ?? "");
  return cls === "billing" || cls === "quota";
}

/** Gemini-`contents` zu einem lesbaren Transkript verflachen. */
export function contentsToPrompt(contents: unknown): string {
  if (typeof contents === "string") return contents;
  if (!Array.isArray(contents)) return "";
  const turns: string[] = [];
  for (const entry of contents) {
    const e = entry as { role?: string; parts?: Array<{ text?: string }> };
    const text = (e?.parts ?? [])
      .map(p => (typeof p?.text === "string" ? p.text : ""))
      .filter(Boolean)
      .join("\n");
    if (!text) continue;
    // Gemini kennt "user" und "model"; alles andere als Nutzerzug behandeln.
    turns.push(e?.role === "model" ? `[Bisherige Antwort]\n${text}` : `[Frage]\n${text}`);
  }
  return turns.join("\n\n");
}

export interface VitalResult extends FlashGenResult {
  /** Modell, das tatsächlich geantwortet hat — gehört so in den Korpus-Log.
   *  Eine Falschzuschreibung würde über RAG und die Voice-Scores ins Werk
   *  zurückwirken. */
  servedBy: string;
  /** true, wenn Claude eingesprungen ist (für Logs und /admin/health). */
  rescued: boolean;
}

let _rescueCount = 0;
let _lastRescueAt: string | null = null;

/** Für die Admin-Health-Kachel: wie oft musste der Notnagel greifen? */
export function getVitalFallbackStats(): { rescues: number; lastRescueAt: string | null; enabled: boolean } {
  return { rescues: _rescueCount, lastRescueAt: _lastRescueAt, enabled: vitalFallbackEnabled() };
}

/**
 * Ruft Claude als Notnagel. Gibt null zurück, wenn kein Key gesetzt ist oder
 * der Call scheitert — der Aufrufer meldet dann den ursprünglichen
 * Gemini-Fehler, nicht einen neuen.
 */
export async function claudeRescue(opts: {
  system?: string;
  user: string;
  maxTokens?: number;
}): Promise<{ text: string; model: string } | null> {
  const { callClaude, isClaudeAvailable, getClaudeModel } = await import("./claudeClient.js");
  if (!isClaudeAvailable()) return null;
  const text = await callClaude({
    // callClaude verlangt system als Pflichtfeld. Die vier Notnagel-Routen
    // setzen immer einen Prompt; "" ist nur die Typ-Absicherung.
    system: opts.system ?? "",
    user: opts.user,
    maxTokens: opts.maxTokens ?? 4096,
    // temperature bewusst nicht gesetzt — die API lehnt sie ab (siehe Kopf).
  });
  if (!text) return null;
  _rescueCount++;
  _lastRescueAt = new Date().toISOString();
  console.warn(`[vitalFallback] Gemini erschöpft — Claude (${getClaudeModel()}) ist eingesprungen (#${_rescueCount})`);
  return { text, model: getClaudeModel() };
}

/**
 * `generateFlashContent` für die lebensnotwendigen Flächen: bei erschöpftem
 * Gemini-Kontingent übernimmt Claude. Rückgabe ist formgleich zu
 * `FlashGenResult`, ergänzt um `servedBy` + `rescued`.
 */
export async function generateVitalContent(opts: {
  system?: string;
  contents: unknown;
  temperature?: number;
  maxTokens?: number;
  thinkingBudget?: number;
  model?: string;
}): Promise<VitalResult> {
  const r = await generateFlashContent(opts);
  const servedBy = opts.model?.trim() || USER_FLASH_MODEL;
  if (r.ok) return { ...r, servedBy, rescued: false };
  if (!vitalFallbackEnabled()) return { ...r, servedBy, rescued: false };
  if (!isExhausted(r.status, r.errorDetail)) return { ...r, servedBy, rescued: false };

  const rescue = await claudeRescue({
    system: opts.system,
    user: contentsToPrompt(opts.contents),
    maxTokens: opts.maxTokens,
  });
  if (!rescue) return { ...r, servedBy, rescued: false };

  return {
    ok: true,
    text: rescue.text,
    finishReason: "STOP",
    truncated: false,
    status: 200,
    errorDetail: null,
    servedBy: rescue.model,
    rescued: true,
  };
}
