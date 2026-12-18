/**
 * indexUpdater.ts — inkrementelles Append des neuen Eintrags in den
 * gepublishten resonanzen-index.json, direkt vom Server.
 *
 * Hintergrund: der CI-Workflow validate-corpus.yml SOLLTE nach jedem
 * AI-Log den Index neu bauen. Tut er aus unbekannten Gründen
 * unzuverlässig. Statt darauf zu warten, schreiben wir hier server-seitig
 * direkt ein minimales Update: neuen Eintrag an entries[] anhängen,
 * commit zurück nach client/public/resonanzen-index.json.
 *
 * Bewusst minimal:
 *   - Keine Embedding-Berechnung (passiert beim nächsten Full-Build)
 *   - Keine related/nearDuplicates (build-time)
 *   - Nur die Pflichtfelder, damit der Eintrag in /resonanzen sichtbar wird
 *
 * Fail-soft wie der Rest des Logging-Pipelines: jeder Fehler → console.warn,
 * keine Exception, User merkt nichts.
 */
import {
  INDEX_TOKEN_MISSING,
  contentsGetFailure,
  decodeGithubBlob,
  httpStatusDetail,
  interpretContentsJson,
  isContentsTooLarge,
  isIndexDocument,
  largeIndexReadFailure,
  type ContentsMeta,
} from "./githubContents.js";
import { redactSecrets } from "./geminiHttp.js";
import { isNonFastForwardConflict } from "./resonanz-log-utils.js";

/** Fehlertext für Logs und Status-Felder, ohne Tokens/Keys. */
function errorReason(err: unknown): string {
  return redactSecrets(err instanceof Error ? err.message : String(err));
}

const GITHUB_API = "https://api.github.com";
const REPO_OWNER = process.env.GITHUB_REPO_OWNER ?? "marksen23";
const REPO_NAME  = process.env.GITHUB_REPO_NAME  ?? "digitale-transformation-ebook";
const REPO_BRANCH = process.env.GITHUB_REPO_BRANCH ?? "main";

const INDEX_PATH = "client/public/resonanzen-index.json";

// Korpus-Politik (Spiegel von build-resonanzen-index.ts): Endpoints, die NICHT
// in den Korpus-Index gehören. `translate` ist ein Leser-Übersetzungs-Service,
// kein denkerischer Beitrag — die MD bleibt als Archiv erhalten, landet aber
// nicht im Index/Embeddings/RAG. Default reicht; ENV muss in CI + Server gleich.
const CORPUS_EXCLUDED_ENDPOINTS = new Set(
  (process.env.CORPUS_EXCLUDED_ENDPOINTS ?? "translate").split(",").map(s => s.trim()).filter(Boolean),
);

export interface IndexEntry {
  id: string;
  ts: string;
  endpoint: string;
  anchor: string;
  nodeIds: string[];
  status: string;
  prompt: string;
  response: string;
  contextMeta: Record<string, unknown>;
  // Optional Felder, die at-ingest auch schon kennen
  echoes_of?: string[];
}

interface IndexFile {
  generatedAt: string;
  count: number;
  entries: IndexEntry[];
}

let _appendSuccessCount = 0;
let _appendFailureCount = 0;
let _lastAppend: { id: string; ts: string } | null = null;
let _lastAppendError: { ts: string; reason: string } | null = null;
// S1: separate Counter für remove + update — Live-Sync-Operations
let _mutateSuccessCount = 0;
let _mutateFailureCount = 0;
let _lastMutate: { op: "remove" | "update"; id: string; ts: string } | null = null;
let _lastMutateError: { ts: string; reason: string; op: string } | null = null;

export function getIndexUpdaterHealth() {
  return {
    appendSuccessCount: _appendSuccessCount,
    appendFailureCount: _appendFailureCount,
    lastAppend: _lastAppend,
    lastAppendError: _lastAppendError,
    mutateSuccessCount: _mutateSuccessCount,
    mutateFailureCount: _mutateFailureCount,
    lastMutate: _lastMutate,
    lastMutateError: _lastMutateError,
  };
}

// ─── Shared GitHub-IO-Helpers (S1) ───────────────────────────────────────
// Vorher: append-Logik inline. Jetzt: gemeinsame Lese/Schreib-Pfade,
// damit remove + update dieselbe SHA-Behandlung + Retry-Semantik haben.

interface FetchedIndex {
  index: IndexFile;
  sha: string | null;
  missing: boolean;
  /** Gesetzt, wenn die Datei da ist, aber keine SHA für den bedingten PUT. */
  shaError: string | null;
}

function githubHeaders(token: string, accept: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "dt-index-updater",
  };
}

function emptyIndex(): IndexFile {
  return { generatedAt: new Date().toISOString(), count: 0, entries: [] };
}

function contentsUrl(): string {
  return `${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${INDEX_PATH}?ref=${REPO_BRANCH}`;
}

function blobUrl(sha: string): string {
  return `${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/git/blobs/${sha}`;
}

function parseIndexDocument(text: string, via: string): IndexFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Index nicht ladbar (${via}): JSON ungültig — ${detail}`);
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { entries?: unknown }).entries)) {
    throw new Error(`Index nicht ladbar (${via}): JSON ohne entries[]`);
  }
  return parsed as IndexFile;
}

let _loggedOmittedBody = false;
function noteOmittedBody(size: number | null): void {
  if (_loggedOmittedBody) return;
  _loggedOmittedBody = true;
  const bytes = size == null ? "" : ` (${size} Bytes)`;
  console.info(`[indexUpdater] Contents-API lässt den Index-Body weg${bytes} — lese über Roh-Media-Type oder Blob-API`);
}

/** SHA über Commit → Trees, wenn die Contents-Antwort keine mitliefert (403 too_large). */
async function resolveBlobSha(token: string): Promise<{ sha: string | null; detail: string }> {
  const headers = githubHeaders(token, "application/vnd.github+json");
  const base = `${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}`;
  const commitRes = await fetch(`${base}/commits/${REPO_BRANCH}`, { headers });
  if (!commitRes.ok) {
    return { sha: null, detail: httpStatusDetail(commitRes.status, commitRes.statusText, await commitRes.text().catch(() => "")) };
  }
  const commit = await commitRes.json() as { commit?: { tree?: { sha?: string } } };
  let treeSha = commit.commit?.tree?.sha;
  if (!treeSha) return { sha: null, detail: "Commit ohne Tree-SHA" };
  const parts = INDEX_PATH.split("/");
  for (let i = 0; i < parts.length; i++) {
    const treeRes = await fetch(`${base}/git/trees/${treeSha}`, { headers });
    if (!treeRes.ok) {
      return { sha: null, detail: httpStatusDetail(treeRes.status, treeRes.statusText, await treeRes.text().catch(() => "")) };
    }
    const tree = await treeRes.json() as { tree?: Array<{ path?: string; sha?: string; type?: string }> };
    const node = tree.tree?.find(entry => entry.path === parts[i]);
    if (!node?.sha) return { sha: null, detail: `Pfad ${parts.slice(0, i + 1).join("/")} nicht im Tree` };
    if (i === parts.length - 1) {
      if (node.type && node.type !== "blob") return { sha: null, detail: `Pfad ${INDEX_PATH} ist kein Blob` };
      return { sha: node.sha, detail: "tree" };
    }
    treeSha = node.sha;
  }
  return { sha: null, detail: "Pfad leer" };
}

/**
 * Roh-Media-Type, sonst Blob-API. `meta.sha` bleibt leer, wenn nur der
 * 403-too_large-Body kam — dann löst der Aufrufer die SHA über den Tree auf.
 */
async function readOmittedBody(token: string, url: string, meta: ContentsMeta): Promise<{ text: string; sha: string | null }> {
  noteOmittedBody(meta.size);
  const rawRes = await fetch(url, { headers: githubHeaders(token, "application/vnd.github.raw") });
  let rawDetail: string;
  if (rawRes.ok) {
    const text = await rawRes.text();
    if (isIndexDocument(text)) return { text, sha: meta.sha };
    rawDetail = "HTTP 200, aber kein Index-JSON";
  } else {
    rawDetail = httpStatusDetail(rawRes.status, rawRes.statusText, await rawRes.text().catch(() => ""));
  }

  let sha = meta.sha;
  let shaDetail = "keine Blob-SHA in der Contents-Antwort";
  if (!sha) {
    const resolved = await resolveBlobSha(token);
    sha = resolved.sha;
    shaDetail = resolved.detail;
  }
  if (!sha) throw new Error(largeIndexReadFailure(meta.size, rawDetail, shaDetail));

  const blobRes = await fetch(blobUrl(sha), { headers: githubHeaders(token, "application/vnd.github+json") });
  if (!blobRes.ok) {
    const blobDetail = httpStatusDetail(blobRes.status, blobRes.statusText, await blobRes.text().catch(() => ""));
    throw new Error(largeIndexReadFailure(meta.size, rawDetail, blobDetail));
  }
  try {
    return { text: decodeGithubBlob(await blobRes.text()), sha };
  } catch (err) {
    const blobDetail = err instanceof Error ? err.message : String(err);
    throw new Error(largeIndexReadFailure(meta.size, rawDetail, blobDetail));
  }
}

async function attachSha(token: string, sha: string | null): Promise<{ sha: string | null; shaError: string | null }> {
  if (sha) return { sha, shaError: null };
  const resolved = await resolveBlobSha(token);
  return resolved.sha
    ? { sha: resolved.sha, shaError: null }
    : { sha: null, shaError: resolved.detail };
}

async function fetchIndex(token: string): Promise<FetchedIndex> {
  const url = contentsUrl();
  const res = await fetch(url, { headers: githubHeaders(token, "application/vnd.github+json") });
  if (res.status === 404) {
    return { index: emptyIndex(), sha: null, missing: true, shaError: null };
  }
  const bodyText = await res.text();
  if (!res.ok && !isContentsTooLarge(res.status, bodyText)) {
    throw new Error(contentsGetFailure(res.status, res.statusText, bodyText));
  }

  if (res.ok) {
    const decision = interpretContentsJson(bodyText);
    if (decision.kind === "inline") {
      const attached = await attachSha(token, decision.meta.sha);
      return {
        index: parseIndexDocument(decision.text, "Contents-API"),
        sha: attached.sha,
        missing: false,
        shaError: attached.shaError,
      };
    }
    const omitted = await readOmittedBody(token, url, decision.meta);
    const attached = await attachSha(token, omitted.sha);
    return {
      index: parseIndexDocument(omitted.text, "Roh-Abruf"),
      sha: attached.sha,
      missing: false,
      shaError: attached.shaError,
    };
  }

  // 403/422 too_large: kein SHA im Fehler-Body. Roh-Abruf, SHA danach über den Tree.
  const omitted = await readOmittedBody(token, url, { sha: null, size: null, encoding: "none" });
  const attached = await attachSha(token, omitted.sha);
  return {
    index: parseIndexDocument(omitted.text, "Roh-Abruf"),
    sha: attached.sha,
    missing: false,
    shaError: attached.shaError,
  };
}

async function putIndex(token: string, index: IndexFile, sha: string | null, message: string): Promise<"ok" | "conflict" | "error"> {
  const newContent = JSON.stringify(index, null, 2);
  const putRes = await fetch(`${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${INDEX_PATH}`, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "dt-index-updater",
    },
    body: JSON.stringify({
      message,
      content: Buffer.from(newContent, "utf-8").toString("base64"),
      branch: REPO_BRANCH,
      ...(sha ? { sha } : {}),
    }),
  });
  if (putRes.ok) return "ok";
  if (putRes.status === 409) return "conflict";
  const txt = await putRes.text().catch(() => "");
  throw new Error(redactSecrets(`PUT index: ${httpStatusDetail(putRes.status, putRes.statusText, txt)}`));
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Generischer Read-Modify-Write mit Retry-on-conflict für den live-Index.
 *
 * Holt den Index FRISCH (inkl. SHA), wendet `apply` an, schreibt zurück. Bei
 * 409 (SHA-Konflikt — ein paralleler Schreiber wie CI, Live-Append oder ein
 * anderer Bulk-Call kam zuvor) wird mit frischem SHA + neu angewandter Mutation
 * erneut versucht (mit jitter-Backoff). Das GARANTIERT, dass die Mutation
 * landet, statt sie wie vorher bei 409 still zu verwerfen — die Ursache der
 * ~50%-Ausfälle bei Bulk-Operationen (mehrere parallele PUTs holten denselben
 * SHA, nur einer gewann).
 *
 * `apply` gibt `null` zurück, wenn es nichts zu tun gibt (no-op) — dann wird
 * nicht geschrieben.
 */
async function mutateIndexWithRetry(
  token: string,
  message: string,
  apply: (index: IndexFile) => IndexFile | null,
  maxAttempts = 10,
): Promise<"ok" | "noop" | "failed"> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const read = await fetchIndex(token);
    const updated = apply(read.index);
    if (updated === null) return "noop";
    if (!read.missing && !read.sha) {
      throw new Error(`Index nicht schreibbar: keine Blob-SHA für den bedingten PUT.${read.shaError ? ` ${read.shaError}` : ""}`);
    }
    const result = await putIndex(token, updated, read.sha, message);
    if (result === "ok") return "ok";
    // conflict → frischen SHA holen + Mutation neu anwenden, nach Backoff
    await sleep(150 * (attempt + 1) + Math.floor(Math.random() * 150));
  }
  return "failed";
}

/**
 * Entfernt einen Eintrag aus dem live-Index. Wird von /api/admin/delete
 * aufgerufen, damit gelöschte Einträge SOFORT vom Frontend verschwinden
 * (nicht erst nach dem nächsten CI-Build).
 */
export async function removeFromIndex(id: string): Promise<boolean> {
  return removeManyFromIndex([id]);
}

/**
 * Entfernt mehrere Einträge in EINEM Index-Schreibvorgang (statt N parallele
 * PUTs, die um den SHA rennen). Für Bulk-Delete. Retry-on-conflict garantiert,
 * dass der Schreibvorgang landet, auch wenn parallel CI/Live-Append schreibt.
 */
export async function removeManyFromIndex(ids: string[]): Promise<boolean> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return false;
  if (ids.length === 0) return true;
  const idSet = new Set(ids);
  try {
    const res = await mutateIndexWithRetry(
      token,
      ids.length === 1 ? `index: remove ${ids[0]}` : `index: bulk remove ${ids.length} entries`,
      (index) => {
        const filtered = index.entries.filter(e => !idSet.has(e.id));
        if (filtered.length === index.entries.length) return null; // keiner drin — no-op
        return { ...index, entries: filtered, count: filtered.length };
      },
    );
    if (res === "failed") {
      _mutateFailureCount++;
      _lastMutateError = { ts: new Date().toISOString(), reason: `remove ${ids.length}: Konflikt nach Retries`, op: "remove" };
      console.error(`[indexUpdater] removeManyFromIndex EXHAUSTED retries for ${ids.length} ids`);
      return false;
    }
    _mutateSuccessCount++;
    _lastMutate = { op: "remove", id: ids.length === 1 ? ids[0] : `bulk(${ids.length})`, ts: new Date().toISOString() };
    return true;
  } catch (err) {
    _mutateFailureCount++;
    const reason = errorReason(err);
    _lastMutateError = { ts: new Date().toISOString(), reason, op: "remove" };
    console.error(`[indexUpdater] removeManyFromIndex FAILED: ${reason}`);
    return false;
  }
}

/**
 * Lädt den live-Index von GitHub (read-only). Für Auto-Kuratierung & Co.,
 * die die vom Build berechneten Scores (corpusVoiceScore, werkVoiceScore,
 * nearDuplicates, novelty, ai_score) pro Eintrag brauchen. Die Felder sind
 * im IndexEntry-Typ nicht deklariert (build-time), aber im JSON vorhanden —
 * der Aufrufer liest sie über eine eigene, reichere Sicht.
 *
 * Dateien über 1 MB liefert die Contents-API ohne Body (`encoding: "none"`).
 * fetchIndex liest sie dann über den Roh-Media-Type. Schlägt das fehl, steht
 * der konkrete Grund in lastIndexLoadError() — nicht die Vermutung, das
 * Token fehle.
 */
let _lastLoadError: string | null = null;

/** Letzter Grund, warum loadIndex() null geliefert hat. null nach einem erfolgreichen Lesen. */
export function lastIndexLoadError(): string | null {
  return _lastLoadError;
}

export async function loadIndex(): Promise<IndexEntry[] | null> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    _lastLoadError = INDEX_TOKEN_MISSING;
    return null;
  }
  try {
    const read = await fetchIndex(token);
    if (read.missing) {
      _lastLoadError = redactSecrets(
        `Index nicht ladbar: ${INDEX_PATH} liegt auf Branch ${REPO_BRANCH} nicht (HTTP 404).`,
      );
      return null;
    }
    _lastLoadError = null;
    return read.index.entries;
  } catch (err) {
    _lastLoadError = errorReason(err);
    console.error(`[indexUpdater] loadIndex FAILED: ${_lastLoadError}`);
    return null;
  }
}

/**
 * Aktualisiert einen Eintrag im live-Index mit partial-Patch. Wird von
 * /api/admin/curate (status-Wechsel) + /api/admin/pre-score (ai_score)
 * aufgerufen.
 */
export async function updateInIndex(id: string, patch: Partial<IndexEntry> & Record<string, unknown>): Promise<boolean> {
  return updateManyInIndex([{ id, patch }]);
}

/**
 * Wendet mehrere Patches in EINEM Index-Schreibvorgang an (statt N parallele
 * PUTs, die um den SHA rennen → vorher gingen ~50% verloren). Für Bulk-Curate.
 * Retry-on-conflict garantiert, dass der Schreibvorgang landet.
 *
 * IDs, die (noch) nicht im Index stehen, werden still übersprungen (z.B.
 * brandneue Einträge vor dem Append) — kein Fehler.
 */
export async function updateManyInIndex(
  updates: { id: string; patch: Partial<IndexEntry> & Record<string, unknown> }[],
): Promise<boolean> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    _mutateFailureCount++;
    _lastMutateError = { ts: new Date().toISOString(), reason: INDEX_TOKEN_MISSING, op: "update" };
    return false;
  }
  if (updates.length === 0) return true;
  const patchById = new Map(updates.map(u => [u.id, u.patch]));
  try {
    let applied = 0;
    const res = await mutateIndexWithRetry(
      token,
      updates.length === 1 ? `index: update ${updates[0].id}` : `index: bulk update ${updates.length} entries`,
      (index) => {
        applied = 0;
        const newEntries = index.entries.map(e => {
          const patch = patchById.get(e.id);
          if (!patch) return e;
          applied++;
          return { ...e, ...patch } as IndexEntry;
        });
        if (applied === 0) return null; // keine ID im Index — no-op
        return { ...index, entries: newEntries };
      },
    );
    if (res === "failed") {
      _mutateFailureCount++;
      _lastMutateError = { ts: new Date().toISOString(), reason: `update ${updates.length}: Konflikt nach Retries`, op: "update" };
      console.error(`[indexUpdater] updateManyInIndex EXHAUSTED retries for ${updates.length} ids`);
      return false;
    }
    _mutateSuccessCount++;
    _lastMutate = { op: "update", id: updates.length === 1 ? updates[0].id : `bulk(${applied})`, ts: new Date().toISOString() };
    return true;
  } catch (err) {
    _mutateFailureCount++;
    const reason = errorReason(err);
    _lastMutateError = { ts: new Date().toISOString(), reason, op: "update" };
    console.error(`[indexUpdater] updateManyInIndex FAILED: ${reason}`);
    return false;
  }
}

/**
 * Hängt einen neuen Eintrag an den live resonanzen-index.json an.
 * Holt das aktuelle File (inkl. SHA für conditional PUT), parsed, fügt
 * den neuen Eintrag VORNE an (entries sind nach ts absteigend sortiert),
 * schreibt zurück.
 *
 * Returnt nichts — Erfolg/Fehler werden in den Health-Stats getrackt.
 */
export async function appendToIndex(entry: IndexEntry): Promise<void> {
  // Korpus-Politik: Leser-Service-Endpoints (translate) NICHT in den Index.
  // Das MD wurde von resonanzLog bereits geschrieben (Archiv) — wir hängen es
  // nur nicht an den live-Index an, damit es nicht in Korpus/Embeddings/RAG geht.
  if (CORPUS_EXCLUDED_ENDPOINTS.has(entry.endpoint)) return;

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    // Lokale Dev-Umgebung: nichts zu tun
    return;
  }

  const APPEND_ATTEMPTS = 5;
  try {
    for (let attempt = 0; attempt < APPEND_ATTEMPTS; attempt++) {
      if (attempt > 0) await sleep(200 * attempt);
      const read = await fetchIndex(token);
      if (read.missing) {
        // Keinen 1-Eintrag-Index anlegen — CI baut den vollen Index.
        console.warn("[indexUpdater] no index on GitHub yet — skipping append (waiting for CI to seed)");
        _appendFailureCount++;
        _lastAppendError = { ts: new Date().toISOString(), reason: "no index on GitHub yet (gitignore fix pending?)" };
        return;
      }
      if (!read.sha) {
        throw new Error(`Index nicht schreibbar: keine Blob-SHA für den bedingten PUT.${read.shaError ? ` ${read.shaError}` : ""}`);
      }
      const currentIndex = read.index;
      const sha: string | undefined = read.sha;

      // Dedup: wenn der Eintrag schon im Index ist (etwa weil der CI-Workflow
      // gleichzeitig läuft), skip — kein Duplikat erzeugen.
      if (currentIndex.entries.some(e => e.id === entry.id)) {
        _appendSuccessCount++;
        _lastAppend = { id: entry.id, ts: new Date().toISOString() };
        return;
      }

      const updated: IndexFile = {
        ...currentIndex,
        count: currentIndex.entries.length + 1,
        entries: [entry, ...currentIndex.entries],
      };

      const newContent = JSON.stringify(updated, null, 2);
      const putRes = await fetch(`${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${INDEX_PATH}`, {
        method: "PUT",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Accept": "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          "User-Agent": "dt-index-updater",
        },
        body: JSON.stringify({
          message: `index: append ${entry.id} (${entry.endpoint})`,
          content: Buffer.from(newContent, "utf-8").toString("base64"),
          branch: REPO_BRANCH,
          ...(sha ? { sha } : {}),
        }),
      });

      if (putRes.ok) {
        _appendSuccessCount++;
        _lastAppend = { id: entry.id, ts: new Date().toISOString() };
        if (_appendSuccessCount % 25 === 0) {
          console.info(`[indexUpdater] ${_appendSuccessCount} entries appended total`);
        }
        return;
      }

      const txt = await putRes.text().catch(() => "");
      // 409 / non-fast-forward: paralleler Snapshot hat den Branch bewegt.
      // Frischen SHA holen und denselben Eintrag erneut anwenden — nicht verwerfen.
      if (isNonFastForwardConflict(putRes.status, txt) && attempt < APPEND_ATTEMPTS - 1) {
        console.info(`[indexUpdater] non-fast-forward for ${entry.id} — retry ${attempt + 1}/${APPEND_ATTEMPTS}`);
        continue;
      }
      throw new Error(redactSecrets(`PUT index: ${httpStatusDetail(putRes.status, putRes.statusText, txt)}`));
    }
  } catch (err) {
    _appendFailureCount++;
    const reason = errorReason(err);
    _lastAppendError = { ts: new Date().toISOString(), reason };
    console.error(`[indexUpdater] FAILED for ${entry.id}: ${reason}`);
  }
}

