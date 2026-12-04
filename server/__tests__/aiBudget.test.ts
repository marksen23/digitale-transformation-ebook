import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { aiBudgetDecision, aiBudgetSnapshot, estimateTokens, recordAiUse, resetAiBudgetForTests, tokensFromGemini } from "../lib/aiBudget.js";
import { aiCostGuard } from "../middleware/aiCostGuard.js";

const KEYS = ["AI_DAILY_BUDGET_REQUESTS", "AI_DAILY_TOKEN_BUDGET", "AI_KILL_SWITCH"] as const;
const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {};

afterEach(() => {
  resetAiBudgetForTests();
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function rememberEnv() {
  for (const key of KEYS) saved[key] = process.env[key];
  delete process.env.AI_DAILY_BUDGET_REQUESTS;
  delete process.env.AI_DAILY_TOKEN_BUDGET;
  delete process.env.AI_KILL_SWITCH;
}

describe("KI-Kostenwache", () => {
  it("lässt ohne Budget durch, stoppt bei Notausschalter und Kontingent", () => {
    rememberEnv();
    expect(aiBudgetDecision(new Date("2026-12-04T12:00:00Z")).allow).toBe(true);
    process.env.AI_KILL_SWITCH = "1";
    const stopped = aiBudgetDecision(new Date("2026-12-04T12:00:00Z"));
    expect(stopped.allow).toBe(false);
    if (!stopped.allow) expect(stopped.status).toBe(503);
    delete process.env.AI_KILL_SWITCH;
    process.env.AI_DAILY_BUDGET_REQUESTS = "1";
    recordAiUse("ask", 1, 10, new Date("2026-12-04T12:00:00Z"));
    const requests = aiBudgetDecision(new Date("2026-12-04T18:00:00Z"));
    expect(requests.allow).toBe(false);
    if (!requests.allow) {
      expect(requests.status).toBe(429);
      expect(requests.error).toContain("KI-Anfragen");
    }
    resetAiBudgetForTests();
    delete process.env.AI_DAILY_BUDGET_REQUESTS;
    process.env.AI_DAILY_TOKEN_BUDGET = "100";
    recordAiUse("enkidu", 1, 100, new Date("2026-12-04T12:00:00Z"));
    const tokens = aiBudgetDecision(new Date("2026-12-04T12:00:00Z"));
    expect(tokens.allow).toBe(false);
    const nextDay = aiBudgetDecision(new Date("2026-12-05T00:00:00Z"));
    expect(nextDay.allow).toBe(true);
  });

  it("nimmt Gemini-Tokens und schätzt sonst aus dem Text", () => {
    expect(tokensFromGemini({ usageMetadata: { totalTokenCount: 42 } }, "kurz")).toBe(42);
    expect(tokensFromGemini({}, "abcd")).toBe(1);
    expect(estimateTokens("")).toBe(0);
  });

  it("antwortet auf Deutsch, wenn der Notausschalter an ist", async () => {
    rememberEnv();
    process.env.AI_KILL_SWITCH = "1";
    const app = express();
    app.use(express.json());
    app.post("/api/ask", aiCostGuard("ask"), (_req, res) => res.json({ ok: true }));
    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as AddressInfo).port;
    try {
      const status = await new Promise<number>(resolve => {
        const req = http.request({ host: "127.0.0.1", port, path: "/api/ask", method: "POST" }, res => {
          res.resume();
          res.on("end", () => resolve(res.statusCode ?? 0));
        });
        req.end();
      });
      expect(status).toBe(503);
      const snap = aiBudgetSnapshot();
      expect(snap.killed).toBe(true);
      expect(snap.warning).toContain("Notausschalter");
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
