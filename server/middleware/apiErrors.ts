/**
 * apiErrors.ts — letzter Halt für Fehler aus /api-Routen.
 *
 * Express 5 reicht eine abgelehnte async-Route an den Error-Handler weiter.
 * Ohne eigenen Handler antwortet Express mit einer HTML-Seite; Aufrufer, die
 * JSON erwarten, sehen dann nur einen leeren 500er (Auto-Curate am
 * 19.12.2026: „HTTP 500: {}"). Hier wird daraus JSON plus eine Logzeile mit
 * Methode, Pfad und Stack.
 *
 * Den Fehlertext bekommt nur, wer das Admin-Token mitschickt. Alle anderen
 * sehen eine allgemeine Meldung. Beides läuft durch redactSecrets.
 */
import type { ErrorRequestHandler } from "express";
import { isAdminRequest } from "../lib/adminToken.js";
import { describeError } from "../lib/describeError.js";
import { redactSecrets } from "../lib/geminiHttp.js";

function clientStatus(err: unknown): number {
  const status = (err as { status?: unknown } | null | undefined)?.status;
  // Nur 4xx übernehmen (z. B. ungültiges JSON aus express.json → 400).
  return typeof status === "number" && status >= 400 && status < 500 ? status : 500;
}

export const apiErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // Läuft die Antwort schon (SSE), kann nur noch Express die Verbindung kappen.
  if (res.headersSent || !req.path.startsWith("/api/")) return next(err);

  const status = clientStatus(err);
  const detail = describeError(err);
  if (status >= 500) {
    const stack = err instanceof Error && err.stack ? `\n${redactSecrets(err.stack)}` : "";
    console.error(`[api] ${req.method} ${req.path} → ${status}: ${detail}${stack}`);
  }
  const generic = status >= 500 ? "Interner Serverfehler" : "Ungültige Anfrage";
  res.status(status).json({ error: isAdminRequest(req) ? `${generic}: ${detail}` : generic });
};
