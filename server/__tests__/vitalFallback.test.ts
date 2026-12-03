/**
 * Claude springt nur für die lebensnotwendigen Flächen ein, und nur bei
 * erschöpftem Gemini-Kontingent. Entscheidend sind drei Zusagen:
 *   1. Kein Claude-Call bei transienten Fehlern (sonst Kosten ohne Engpass).
 *   2. Antwortet Claude, steht das als `servedBy` im Ergebnis — die Routen
 *      schreiben es so in den Korpus, der über RAG zurückwirkt.
 *   3. Beim Streaming wird nur VOR dem ersten Token gewechselt.
 * Keine echten API-Calls: fetch ist gemockt, claudeClient ist gemockt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const callClaudeMock = vi.fn();
const isClaudeAvailableMock = vi.fn(() => true);

vi.mock("../lib/claudeClient.js", () => ({
  callClaude: (...args: unknown[]) => callClaudeMock(...args),
  isClaudeAvailable: () => isClaudeAvailableMock(),
  getClaudeModel: () => "claude-test-modell",
  getLastClaudeError: () => null,
}));

const { contentsToPrompt, generateVitalContent, isExhausted, vitalFallbackEnabled } =
  await import("../lib/vitalFallback.js");
const { streamGeminiSSE } = await import("../lib/geminiStream.js");

const BODY_402 = JSON.stringify({
  error: { code: 402, message: "Your prepayment credits are depleted.", status: "RESOURCE_EXHAUSTED" },
});
const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "Content-Type": "application/json" } });

const savedEnv = { ...process.env };
beforeEach(() => {
  callClaudeMock.mockReset().mockResolvedValue("Notnagel-Antwort.");
  isClaudeAvailableMock.mockReset().mockReturnValue(true);
  process.env.GEMINI_API_KEY = "primary-key-0000";
  delete process.env.VITAL_CLAUDE_FALLBACK;
});
afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
});

describe("vitalFallbackEnabled", () => {
  it("ist standardmäßig an — ein Notnagel zum Einschalten hilft im Ernstfall nicht", () => {
    expect(vitalFallbackEnabled()).toBe(true);
  });
  it("lässt sich abschalten", () => {
    process.env.VITAL_CLAUDE_FALLBACK = "0";
    expect(vitalFallbackEnabled()).toBe(false);
  });
});

describe("isExhausted", () => {
  it("erkennt 402 als Erschöpfung", () => {
    expect(isExhausted(402, BODY_402)).toBe(true);
  });
  it("erkennt 429 als Erschöpfung", () => {
    expect(isExhausted(429, "quota exceeded")).toBe(true);
  });
  it("wertet einen Serverfehler NICHT als Erschöpfung", () => {
    expect(isExhausted(500, "upstream kaputt")).toBe(false);
  });
  it("wertet einen Eingabefehler NICHT als Erschöpfung", () => {
    expect(isExhausted(400, "bad request")).toBe(false);
  });
  it("kommt mit fehlendem Status klar", () => {
    expect(isExhausted(null, null)).toBe(false);
  });
});

describe("contentsToPrompt", () => {
  it("verflacht einen Mehr-Runden-Verlauf lesbar", () => {
    const out = contentsToPrompt([
      { role: "user", parts: [{ text: "Erste Frage" }] },
      { role: "model", parts: [{ text: "Erste Antwort" }] },
      { role: "user", parts: [{ text: "Zweite Frage" }] },
    ]);
    expect(out).toContain("[Frage]\nErste Frage");
    expect(out).toContain("[Bisherige Antwort]\nErste Antwort");
    expect(out.indexOf("Zweite Frage")).toBeGreaterThan(out.indexOf("Erste Antwort"));
  });
  it("reicht einen String durch und verträgt Unsinn", () => {
    expect(contentsToPrompt("direkt")).toBe("direkt");
    expect(contentsToPrompt(null)).toBe("");
  });
});

describe("generateVitalContent", () => {
  it("ruft Claude gar nicht, wenn Gemini antwortet", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Gemini sagt etwas." }] } }],
    }))));
    const r = await generateVitalContent({ contents: [{ role: "user", parts: [{ text: "Hi" }] }] });
    expect(r.ok).toBe(true);
    expect(r.rescued).toBe(false);
    expect(r.servedBy).toBe("gemini-2.5-flash");
    expect(callClaudeMock).not.toHaveBeenCalled();
  });

  it("lässt Claude bei erschöpftem Kontingent einspringen und weist das Modell aus", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(402, BODY_402)));
    const r = await generateVitalContent({
      system: "SYSTEM",
      contents: [{ role: "user", parts: [{ text: "Was ist Resonanz?" }] }],
    });
    expect(r.ok).toBe(true);
    expect(r.rescued).toBe(true);
    expect(r.text).toBe("Notnagel-Antwort.");
    // Entscheidend: NICHT gemini-2.5-flash — sonst stünde Claude-Text als
    // Gemini-Text im Korpus und wirkte über RAG ins Werk zurück.
    expect(r.servedBy).toBe("claude-test-modell");
    expect(callClaudeMock).toHaveBeenCalledTimes(1);
    const arg = callClaudeMock.mock.calls[0][0] as { system: string; user: string; temperature?: number };
    expect(arg.system).toBe("SYSTEM");
    expect(arg.user).toContain("Was ist Resonanz?");
    // temperature darf nicht mitgehen — die API lehnt sie ab.
    expect(arg.temperature).toBeUndefined();
  });

  it("ruft Claude NICHT bei einem transienten Fehler", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(500, "upstream kaputt")));
    const r = await generateVitalContent({ contents: [{ role: "user", parts: [{ text: "Hi" }] }] });
    expect(r.ok).toBe(false);
    expect(r.rescued).toBe(false);
    expect(callClaudeMock).not.toHaveBeenCalled();
  });

  it("ruft Claude NICHT, wenn der Notnagel abgeschaltet ist", async () => {
    process.env.VITAL_CLAUDE_FALLBACK = "0";
    vi.stubGlobal("fetch", vi.fn(async () => json(402, BODY_402)));
    const r = await generateVitalContent({ contents: [{ role: "user", parts: [{ text: "Hi" }] }] });
    expect(r.rescued).toBe(false);
    expect(callClaudeMock).not.toHaveBeenCalled();
  });

  it("meldet den ursprünglichen Gemini-Fehler, wenn Claude keinen Key hat", async () => {
    isClaudeAvailableMock.mockReturnValue(false);
    vi.stubGlobal("fetch", vi.fn(async () => json(402, BODY_402)));
    const r = await generateVitalContent({ contents: [{ role: "user", parts: [{ text: "Hi" }] }] });
    expect(r.ok).toBe(false);
    expect(r.rescued).toBe(false);
    expect(r.status).toBe(402);
    expect(callClaudeMock).not.toHaveBeenCalled();
  });
});

describe("streamGeminiSSE — Notnagel vor dem ersten Token", () => {
  const makeRes = () => {
    const writes: string[] = [];
    return {
      writes,
      res: {
        setHeader: vi.fn(), flushHeaders: vi.fn(), end: vi.fn(),
        write: (c: string) => { writes.push(c); return true; },
      },
    };
  };

  it("liefert bei erschöpftem Kontingent eine Claude-Antwort statt eines Fehlers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(402, BODY_402)));
    const { res, writes } = makeRes();
    const out = await streamGeminiSSE(res as never, {
      apiKeys: ["primary-key-0000"],
      contents: [{ role: "user", parts: [{ text: "Frage" }] }],
      generationConfig: { maxOutputTokens: 2048 },
      vital: true,
    });
    expect(out).not.toBeNull();
    expect(out?.rescued).toBe(true);
    expect(out?.servedBy).toBe("claude-test-modell");
    expect(writes.join("")).toContain("Notnagel-Antwort.");
    expect(writes.join("")).not.toContain("Kontingent derzeit aufgebraucht");
  });

  it("zeigt ohne vital-Flag weiterhin den Fehler — passage/translate bleiben außen vor", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(402, BODY_402)));
    const { res, writes } = makeRes();
    const out = await streamGeminiSSE(res as never, {
      apiKeys: ["primary-key-0000"],
      contents: [],
      generationConfig: {},
    });
    expect(out).toBeNull();
    expect(writes.join("")).toContain("KI-Kontingent derzeit aufgebraucht");
    expect(callClaudeMock).not.toHaveBeenCalled();
  });
});
