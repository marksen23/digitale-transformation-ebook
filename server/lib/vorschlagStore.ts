/**
 * Leser-Vorschläge für Begriffe und Verbindungen.
 * Liegen nur auf dem Server, bis der Admin sie hebt oder zurückzieht.
 * Nie in den öffentlichen Korpus-Dateien.
 */
import { randomBytes } from "node:crypto";
import { defaultStorePath, getStorage, resolveStorePath } from "./storage.js";

export type ProposalKind = "concept" | "edge";
export type ProposalStatus = "pending" | "promoted" | "withdrawn";

export interface Proposal {
  id: string;
  kind: ProposalKind;
  status: ProposalStatus;
  createdAt: string;
  author: string;
  reason: string;
  source?: string;
  target?: string;
  conceptId?: string;
  fullLabel?: string;
  description?: string;
  anchorId?: string;
}

interface ProposalFile {
  proposals: Proposal[];
}

export function defaultVorschlagStorePath(): string {
  return defaultStorePath("vorschlaege");
}

export function vorschlagStorePath(): string {
  return resolveStorePath("vorschlaege");
}

async function readFile(): Promise<ProposalFile> {
  const text = await getStorage().open("vorschlaege").read();
  if (text === null) return { proposals: [] };
  const raw = JSON.parse(text) as { proposals?: Proposal[] };
  if (!raw || !Array.isArray(raw.proposals)) throw new Error("Vorschlags-Speicher unlesbar");
  return { proposals: raw.proposals.filter(item => item && item.id && item.kind && item.reason) };
}

async function writeFile(data: ProposalFile): Promise<void> {
  await getStorage().open("vorschlaege").write(JSON.stringify(data, null, 2));
}

let chain: Promise<unknown> = Promise.resolve();

export function withProposals<T>(fn: (data: ProposalFile) => T | Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const data = await readFile();
    const result = await fn(data);
    await writeFile(data);
    return result;
  });
  chain = run.then(() => undefined, () => undefined);
  return run;
}

export function newProposalId(): string {
  return randomBytes(6).toString("hex");
}

export function slugConceptId(label: string): string {
  return label
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
