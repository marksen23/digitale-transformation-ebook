/**
 * Hält die Leser-KI am Tagesbudget und am Notausschalter an.
 */
import type { NextFunction, Request, Response } from "express";
import {
  aiBudgetDecision,
  currentAiTokens,
  recordAiUse,
  runWithAiEndpoint,
  type AiEndpoint,
} from "../lib/aiBudget.js";

export function aiCostGuard(endpoint: AiEndpoint) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const decision = aiBudgetDecision();
    if (!decision.allow) {
      res.setHeader("Cache-Control", "no-store");
      res.status(decision.status).json({ error: decision.error });
      return;
    }
    runWithAiEndpoint(() => {
      res.on("finish", () => {
        const tokens = currentAiTokens();
        if (tokens > 0 || res.statusCode < 400) recordAiUse(endpoint, 1, tokens);
      });
      next();
    });
  };
}
