/**
 * Kennzeichnung des automatischen Leser-Laufs.
 *
 * Der Lauf (scripts/leser-lauf.ts) spricht dieselben Routen an wie ein Mensch.
 * Ohne Kennzeichen ist eine erfundene Leserfrage im Korpus nicht von einer
 * echten zu unterscheiden. Er schickt deshalb die Kopfzeile mit, und
 * logResonanz schreibt sie als `context_meta.leser_lauf`.
 *
 * Der Wert ist kein Schutz: Wer ihn fälscht, macht nur die eigene Eingabe als
 * erfunden kenntlich und lässt sie bis zum nächsten Rebuild ohne Embedding.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

export const LESER_LAUF_HEADER = "x-leser-lauf";
const LAUF_ID = /^[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]{1,20})?$/;

const store = new AsyncLocalStorage<string>();

export function leserLaufContext(req: Request, _res: Response, next: NextFunction): void {
  const raw = req.headers[LESER_LAUF_HEADER];
  if (typeof raw === "string" && LAUF_ID.test(raw)) {
    store.run(raw, next);
    return;
  }
  next();
}

/** Kennung des laufenden Leser-Laufs, undefined bei jedem anderen Aufruf. */
export function currentLeserLauf(): string | undefined {
  return store.getStore();
}

export function mitLeserLauf<T extends { contextMeta?: Record<string, unknown> }>(entry: T): T {
  const lauf = currentLeserLauf();
  return lauf ? { ...entry, contextMeta: { ...entry.contextMeta, leser_lauf: lauf } } : entry;
}

/**
 * Ein Leser-Lauf schreibt etwa alle 15 Sekunden einen Eintrag. Startete jeder
 * davon einen Rebuild, überholten sie einander: am 27.12.2026 ein roter und
 * dreizehn abgebrochene Läufe. Seine Commits starten deshalb keinen; am Ende
 * löst `.github/workflows/leser-lauf.yml` einen einzigen für alle aus.
 */
export function mitRebuildVerzicht(message: string): string {
  return currentLeserLauf() ? `${message}\n\n[skip ci]` : message;
}
