/**
 * Stimmen der Begriffs-Duelle. Nur auf dem Server, gitignoriert.
 */
import { randomBytes } from "node:crypto";
import { defaultStorePath, getStorage, resolveStorePath } from "./storage.js";

export type DuelSideId = "a" | "b";

export interface DuelVote {
  id: string;
  duelId: string;
  side: DuelSideId;
  reason: string;
  author: string;
  createdAt: string;
}

interface DuelFile {
  votes: DuelVote[];
}

export function defaultDuellStorePath(): string {
  return defaultStorePath("duelle");
}

export function duellStorePath(): string {
  return resolveStorePath("duelle");
}

async function readFile(): Promise<DuelFile> {
  const text = await getStorage().open("duelle").read();
  if (text === null) return { votes: [] };
  const raw = JSON.parse(text) as { votes?: DuelVote[] };
  if (!raw || !Array.isArray(raw.votes)) throw new Error("Duell-Speicher unlesbar");
  return {
    votes: raw.votes.filter(vote => vote && vote.id && vote.duelId && (vote.side === "a" || vote.side === "b") && vote.reason),
  };
}

async function writeFile(data: DuelFile): Promise<void> {
  await getStorage().open("duelle").write(JSON.stringify(data, null, 2));
}

let chain: Promise<unknown> = Promise.resolve();

export function withVotes<T>(fn: (data: DuelFile) => T | Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const data = await readFile();
    const result = await fn(data);
    await writeFile(data);
    return result;
  });
  chain = run.then(() => undefined, () => undefined);
  return run;
}

export function newVoteId(): string {
  return randomBytes(6).toString("hex");
}

export function tally(votes: DuelVote[], duelId: string): { a: number; b: number; reasons: DuelVote[] } {
  const mine = votes.filter(vote => vote.duelId === duelId).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  return {
    a: mine.filter(vote => vote.side === "a").length,
    b: mine.filter(vote => vote.side === "b").length,
    reasons: mine,
  };
}
