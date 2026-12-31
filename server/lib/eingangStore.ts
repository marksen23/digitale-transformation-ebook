/**
 * Lesen und Schreiben im Eingang (docs/eingang.md, Schritt 3).
 *
 * Der Eingang ist ein privates Repository. Alles hier geht über die
 * Contents-API mit Token; eine Raw-Adresse gäbe es für ein privates Repository
 * ohnehin nicht, und sie könnte veraltet sein (Fallstrick #14).
 */
import { extractFrageAntwort, parseFrontmatter } from "../../shared/frontmatter.js";
import { readIngestScores, resolveLogTarget, type LogTarget } from "./eingang.js";

export type EingangTarget = Extract<LogTarget, { kind: "eingang" }>;

/** Der Eingang, wenn er eingeschaltet und lesbar gesetzt ist; sonst null. */
export function eingangTarget(env: NodeJS.ProcessEnv = process.env): EingangTarget | null {
  const target = resolveLogTarget(env);
  return target.kind === "eingang" ? target : null;
}

export interface EingangFile { path: string; sha: string; content: string }

/** Ein Eintrag im Eingang, so wie ihn Gate und Betrieb brauchen. */
export interface EingangCandidate {
  id: string; ts: string; endpoint: string; anchor: string; nodeIds: string[];
  status: string; prompt: string; response: string;
  contextMeta: Record<string, unknown>;
  ai_score?: number; ai_score_model?: string;
  corpusVoiceScore?: number; werkVoiceScore?: number; conceptVoiceScore?: number;
  novelty?: boolean; nearDuplicates?: string[];
}

const api = (t: EingangTarget, rest: string) => `https://api.github.com/repos/${t.owner}/${t.repo}/${rest}`;
const headers = (token: string, json = false): Record<string, string> => ({
  Authorization: `Bearer ${token}`, "User-Agent": "dt-eingang", Accept: "application/vnd.github+json",
  ...(json ? { "Content-Type": "application/json" } : {}),
});
const isEntryPath = (p: string) => p.startsWith("content/resonanzen/raw/") && p.endsWith(".md");

export async function readEingangFile(t: EingangTarget, path: string): Promise<EingangFile | null> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;
  const res = await fetch(api(t, `contents/${path}?ref=${encodeURIComponent(t.branch)}`), { headers: headers(token) });
  if (!res.ok) return null;
  const data = await res.json() as { sha?: string; content?: string };
  if (!data.sha || typeof data.content !== "string") return null;
  return { path, sha: data.sha, content: Buffer.from(data.content, "base64").toString("utf-8") };
}

/** Alle Einträge im Eingang. `error` nennt, warum die Liste leer ist, wenn sie es nicht sein sollte. */
export async function listEingangFiles(t: EingangTarget): Promise<{ files: EingangFile[]; error?: string }> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { files: [], error: "GITHUB_TOKEN fehlt" };
  const res = await fetch(api(t, `git/trees/${encodeURIComponent(t.branch)}?recursive=1`), { headers: headers(token) });
  // 409 = leeres Repository ohne Commit, 404 = noch kein Zweig: beides ein leerer Eingang.
  if (res.status === 409 || res.status === 404) return { files: [] };
  if (!res.ok) return { files: [], error: `Eingang nicht lesbar: ${res.status} ${res.statusText}` };
  const tree = ((await res.json()) as { tree?: Array<{ type: string; path: string }> }).tree ?? [];
  const paths = tree.filter(e => e.type === "blob" && isEntryPath(e.path)).map(e => e.path);
  const files: EingangFile[] = [];
  const queue = [...paths];
  const worker = async (): Promise<void> => {
    for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
      const file = await readEingangFile(t, p);
      if (file) files.push(file);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, paths.length) }, () => worker()));
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files };
}

type WriteResult = { ok: true } | { ok: false; status: number; error: string };

async function send(t: EingangTarget, method: "PUT" | "DELETE", path: string, body: Record<string, unknown>): Promise<WriteResult> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { ok: false, status: 0, error: "GITHUB_TOKEN fehlt" };
  const res = await fetch(api(t, `contents/${path}`), {
    method, headers: headers(token, true), body: JSON.stringify({ ...body, branch: t.branch }),
  });
  if (res.ok) return { ok: true };
  return { ok: false, status: res.status, error: `${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` };
}

const retryable = (status: number) => status === 409 || status === 403 || status >= 500;
const pause = (attempt: number) => new Promise(r => setTimeout(r, 200 * (attempt + 1)));

/** Schreibt eine geänderte Fassung zurück; bei 409 mit frischem Stand neu angewandt. */
export async function updateEingangFile(
  t: EingangTarget, file: EingangFile, mutate: (content: string) => Promise<string>, message: string, attempts = 5,
): Promise<{ ok: true; file: EingangFile } | { ok: false; error: string }> {
  let current = file;
  let last = "unbekannt";
  for (let attempt = 0; attempt < attempts; attempt++) {
    let content: string;
    try { content = await mutate(current.content); }
    catch (err) { return { ok: false, error: `Frontmatter: ${err instanceof Error ? err.message : err}` }; }
    const res = await send(t, "PUT", current.path, { message, sha: current.sha, content: Buffer.from(content, "utf-8").toString("base64") });
    if (res.ok) {
      // Den neuen SHA braucht, wer danach noch einmal schreibt oder löscht.
      return { ok: true, file: (await readEingangFile(t, current.path)) ?? { ...current, content } };
    }
    last = res.error;
    if (!retryable(res.status) || attempt === attempts - 1) break;
    await pause(attempt);
    const fresh = await readEingangFile(t, current.path);
    if (!fresh) return { ok: false, error: `${last} (Eintrag nicht mehr lesbar)` };
    current = fresh;
  }
  return { ok: false, error: last };
}

/** Löscht einen Eintrag aus dem Eingang. Fehlt er schon, gilt das als erledigt. */
export async function deleteEingangFile(t: EingangTarget, file: EingangFile, message: string, attempts = 5): Promise<{ ok: boolean; error?: string }> {
  let sha = file.sha;
  let last = "unbekannt";
  for (let attempt = 0; attempt < attempts; attempt++) {
    const res = await send(t, "DELETE", file.path, { message, sha });
    if (res.ok || res.status === 404) return { ok: true };
    last = res.error;
    if (!retryable(res.status) || attempt === attempts - 1) break;
    await pause(attempt);
    const fresh = await readEingangFile(t, file.path);
    if (!fresh) return { ok: true };
    sha = fresh.sha;
  }
  return { ok: false, error: last };
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Liest einen Eintrag so, wie das Gate ihn erwartet. Null bei Markdown ohne ID. */
export function toCandidate(file: EingangFile): EingangCandidate | null {
  const { fm, body } = parseFrontmatter(file.content);
  if (!fm.id || !fm.endpoint) return null;
  const { prompt, response } = extractFrageAntwort(body);
  const scores = readIngestScores(fm.ingest_scores);
  const echoes = Array.isArray(fm.echoes_of) ? fm.echoes_of.map(String) : [];
  const aiScore = num(fm.ai_score);
  return {
    id: String(fm.id), ts: String(fm.ts ?? ""), endpoint: String(fm.endpoint), anchor: String(fm.anchor ?? ""),
    nodeIds: Array.isArray(fm.nodeIds) ? fm.nodeIds.map(String) : [],
    status: String(fm.status ?? "raw"), prompt, response,
    contextMeta: fm.context_meta && typeof fm.context_meta === "object" ? fm.context_meta as Record<string, unknown> : {},
    ...(aiScore !== undefined ? { ai_score: aiScore } : {}),
    ...(typeof fm.ai_score_model === "string" ? { ai_score_model: fm.ai_score_model } : {}),
    // Ohne lesbare ingest_scores fehlen die Werte: das Gate hält den Eintrag dann zurück.
    ...(scores?.corpusVoiceScore !== undefined ? { corpusVoiceScore: scores.corpusVoiceScore } : {}),
    ...(scores?.werkVoiceScore !== undefined ? { werkVoiceScore: scores.werkVoiceScore } : {}),
    ...(scores?.conceptVoiceScore !== undefined ? { conceptVoiceScore: scores.conceptVoiceScore } : {}),
    ...(scores ? { novelty: scores.novelty } : {}),
    nearDuplicates: echoes,
  };
}
