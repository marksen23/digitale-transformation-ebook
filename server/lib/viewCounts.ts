/**
 * Aggregierte Aufrufe von Erkenntnissen. Nur id → Zahl.
 * Keine IP, kein Personenbezug. Datei gitignoriert.
 */
import { defaultStorePath, getStorage, resolveStorePath } from "./storage.js";

export function defaultViewCountPath(): string {
  return defaultStorePath("views");
}

export function viewCountPath(): string {
  return resolveStorePath("views");
}

async function readCounts(): Promise<Record<string, number>> {
  const text = await getStorage().open("views").read();
  if (text === null) return {};
  const raw = JSON.parse(text) as { counts?: Record<string, number> };
  if (!raw || typeof raw.counts !== "object" || !raw.counts) throw new Error("Aufruf-Zähler unlesbar");
  const counts: Record<string, number> = {};
  for (const [id, count] of Object.entries(raw.counts)) {
    if (typeof count === "number" && count > 0) counts[id] = count;
  }
  return counts;
}

async function writeCounts(counts: Record<string, number>): Promise<void> {
  await getStorage().open("views").write(JSON.stringify({ counts }, null, 2));
}

let chain: Promise<unknown> = Promise.resolve();

export function withViewCounts<T>(fn: (counts: Record<string, number>) => T | Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const counts = await readCounts();
    const result = await fn(counts);
    await writeCounts(counts);
    return result;
  });
  chain = run.then(() => undefined, () => undefined);
  return run;
}
