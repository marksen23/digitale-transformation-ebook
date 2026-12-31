/**
 * Resonanz-Logging — schreibt jede AI-Antwort als Markdown-File in
 * content/resonanzen/raw/ ins GitHub-Repo (Phase 2).
 *
 * Architektur:
 *   - Fire-and-forget: blockiert NIE den User-Response. Logging läuft async
 *     im Hintergrund nach dem res.json().
 *   - Single Source of Truth: GitHub-Repo. Keine separate DB, keine Render-Disk.
 *   - Audit-Trail: jeder Eintrag enthält Frontmatter mit content_hash + Audit-Events;
 *     parallel ist jeder Schreibvorgang ein Git-Commit (Hash-Chain durch Git selbst).
 *   - Fail-soft: wenn GITHUB_TOKEN fehlt oder API fehlschlägt → console.warn,
 *     keine Exception, User sieht nichts.
 */
import crypto from "crypto";
import { ingestScoreLines, resolveLogTarget } from "./eingang.js";
import { NODES } from "../../client/src/data/conceptGraph.js";
import { ingestSignals, type IngestSignals, getEchoDetectorHealth } from "./echoDetector.js";
import { appendToIndex, getIndexUpdaterHealth, loadIndex } from "./indexUpdater.js";
import { prepareCorpusAnchor } from "./dialogAnchor.js";
import { mitLeserLauf, mitRebuildVerzicht } from "./leserLauf.js";
import { buildPath, contentHash, isNonFastForwardConflict, resumeAfterConflict, yamlString } from "./resonanz-log-utils.js";

// Bei Server-Start: Set aller validen Konzept-IDs aus dem Begriffsnetz.
// Verwendet, um Tippfehler oder veraltete IDs in nodeIds beim Logging
// herauszufiltern (Vorbeugung gegen Korpus-Drift).
const VALID_NODE_IDS = new Set(NODES.map(n => n.id));

export type ResonanzEndpoint = "chapter" | "analyse" | "graph-chat" | "enkidu" | "translate" | "path-analyse" | "passage" | "dialog";

export interface ResonanzEntry {
  endpoint: ResonanzEndpoint;
  anchor: string;            // z.B. "chapter:band2-kap3" oder "analyse:resonanzvernunft+zwischen"
  nodeIds?: string[];        // für analyse + graph-chat: betroffene Konzept-IDs
  prompt: string;            // User-Anfrage (bei chat: letzte Nachricht)
  response: string;          // KI-Antwort
  model: string;             // z.B. "gemini-2.5-flash"
  contextMeta?: Record<string, unknown>;  // z.B. { chapterTitle, chapterId }
}

const GITHUB_API = "https://api.github.com";
const REPO_OWNER = process.env.GITHUB_REPO_OWNER ?? "marksen23";
const REPO_NAME  = process.env.GITHUB_REPO_NAME  ?? "digitale-transformation-ebook";
const REPO_BRANCH = process.env.GITHUB_REPO_BRANCH ?? "main";

// Lizenz- und Copyright-Konstanten — entsprechen LICENSE im Repo-Root.
const COPYRIGHT_NOTICE = "© 2026 Markus Oehring. Alle Rechte vorbehalten.";
const LICENSE_ID = "personal-use-only";
const LICENSE_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/blob/main/LICENSE`;

/** Spam-Filter: minimale Mindestanforderungen, damit Müll/Fehler nicht
 *  ins Korpus gelangen. Bewusst niedrig gesetzt — Approval-Flow filtert
 *  später inhaltlich. Hier nur „nicht-leerer Tausch" sicherstellen. */
function passesSpamFilter(entry: ResonanzEntry): boolean {
  if (!entry.prompt || entry.prompt.trim().length < 2)   return false;
  if (!entry.response || entry.response.trim().length < 10) return false;
  if (entry.response.toLowerCase().includes("keine antwort erhalten")) return false;
  return true;
}

/** Normalisiert eine Frage für den Dedup-Vergleich. */
function normPrompt(s: string): string {
  return (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * In-Memory-Wächter gegen GLEICHZEITIGE identische Requests (selber Prozess).
 * Schließt das TOCTOU-Fenster des index-basierten Checks: parallele gleiche
 * Anfragen lesen den Live-Index alle, bevor einer schreibt — und entkämen so
 * der Dedup. Der erste Request markiert den Key SYNCHRON (vor jedem await), die
 * parallelen sehen ihn sofort. TTL überbrückt zusätzlich die Index-Propagation.
 */
const _recentDedupKeys = new Map<string, number>(); // key → expiry ms
const RECENT_DEDUP_TTL_MS = 5 * 60 * 1000;
function markAndCheckRecent(key: string): boolean {
  const now = Date.now();
  if (_recentDedupKeys.size > 1000) {
    for (const [k, exp] of Array.from(_recentDedupKeys.entries())) if (exp <= now) _recentDedupKeys.delete(k);
  }
  const exp = _recentDedupKeys.get(key);
  if (exp && exp > now) return true; // bereits in Bearbeitung/kürzlich gesehen
  _recentDedupKeys.set(key, now + RECENT_DEDUP_TTL_MS);
  return false;
}

/** Erzeugt eine Crockford-ähnliche kurze ID: <ts-base36>-<rand-hex>. */
function generateId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `${ts}-${rand}`;
}

function buildMarkdown(entry: ResonanzEntry, id: string, ts: string, hash: string, echoIds: string[] = [], ingestScores?: IngestSignals["scores"]): string {
  const frontmatter: string[] = [
    "---",
    `id: ${id}`,
    `ts: ${ts}`,
    `created_at: ${ts}`,
    `endpoint: ${entry.endpoint}`,
    `model: ${yamlString(entry.model)}`,
    `anchor: ${yamlString(entry.anchor)}`,
    `nodeIds: [${(entry.nodeIds ?? []).map(yamlString).join(", ")}]`,
    "status: raw",
    `content_hash: ${hash}`,
  ];
  // echoes_of: nur wenn at-ingest-Detektion Echos gefunden hat.
  // Build-Step setzt parallel nearDuplicates im Index — beide repräsentieren
  // denselben Zustand zu unterschiedlichen Zeitpunkten.
  if (echoIds.length > 0) {
    frontmatter.push(`echoes_of: [${echoIds.map(yamlString).join(", ")}]`);
  }
  if (ingestScores) frontmatter.push(...ingestScoreLines(ingestScores));
  frontmatter.push(
    `copyright: ${yamlString(COPYRIGHT_NOTICE)}`,
    `license: ${LICENSE_ID}`,
    `license_url: ${LICENSE_URL}`,
    "audit_trail:",
    "  - event: created",
    `    ts: ${ts}`,
    "    actor: system",
    `    content_hash: ${hash}`,
  );
  if (entry.contextMeta && Object.keys(entry.contextMeta).length > 0) {
    frontmatter.push("context_meta:");
    for (const [k, v] of Object.entries(entry.contextMeta)) {
      if (v === undefined || v === null) continue;
      if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(k)) continue;
      const value = typeof v === "string" ? yamlString(v) : JSON.stringify(v);
      frontmatter.push(`  ${k}: ${value}`);
    }
  }
  frontmatter.push("---");
  frontmatter.push("");
  frontmatter.push("## Frage");
  frontmatter.push("");
  frontmatter.push(entry.prompt.trim());
  frontmatter.push("");
  frontmatter.push("## Antwort");
  frontmatter.push("");
  frontmatter.push(entry.response.trim());
  frontmatter.push("");
  return frontmatter.join("\n");
}

/**
 * Pfadkonvention — kategorisiert + breadcrumb-fähig:
 *   chapter:<chapterId>           → raw/chapter/<chapterId>/<date>-<id>.md
 *   analyse:<idA>+<idB>           → raw/analyse/<idA>+<idB>/<date>-<id>.md
 *   path-analyse:<from>+<to>      → raw/path-analyse/<from>+<to>/<date>-<id>.md
 *   translate:<chapterId>+<lang>  → raw/translate/<chapterId>+<lang>/<date>-<id>.md
 *   graph                         → raw/graph-chat/<date>-<id>.md
 *   enkidu                        → raw/enkidu/<date>-<id>.md
 */
// Heartbeat-Counter: alle 100 erfolgreichen Logs einmal info-Output,
// damit man im Render-Log das System "leben sieht" ohne Spam.
let _resonanzLogSuccessCount = 0;
let _resonanzLogFailureCount = 0;
let _resonanzLogEingangCount = 0;
let _resonanzLogSkippedNoToken = 0;
let _resonanzLogSkippedSpam = 0;
let _resonanzLogSkippedDuplicate = 0;
let _resonanzLogSkippedInvalidAnchor = 0;
let _lastSuccess: { id: string; ts: string; endpoint: string; anchor: string } | null = null;
let _lastFailure: { ts: string; endpoint: string; reason: string } | null = null;

/**
 * Health-Snapshot — exposed über /api/admin/resonanz-health.
 * Erlaubt zu prüfen, ob der Auto-Ingest tatsächlich läuft.
 */
export function getResonanzLogHealth() {
  return {
    githubTokenPresent: !!process.env.GITHUB_TOKEN,
    repoOwner: REPO_OWNER,
    repoName: REPO_NAME,
    repoBranch: REPO_BRANCH,
    // Wohin neue Eingaben gehen. Nennt nur die Art, nie den Namen des privaten Repos.
    eingang: resolveLogTarget().kind,
    eingangCount: _resonanzLogEingangCount,
    successCount: _resonanzLogSuccessCount,
    failureCount: _resonanzLogFailureCount,
    skippedNoToken: _resonanzLogSkippedNoToken,
    skippedSpamFilter: _resonanzLogSkippedSpam,
    skippedDuplicate: _resonanzLogSkippedDuplicate,
    skippedInvalidAnchor: _resonanzLogSkippedInvalidAnchor,
    lastSuccess: _lastSuccess,
    lastFailure: _lastFailure,
    echoDetector: getEchoDetectorHealth(),
    indexUpdater: getIndexUpdaterHealth(),
  };
}

/** Single attempt — innere PUT-Logik. Returns true=success | false=fail. */
async function _putToGithub(
  token: string, url: string, body: unknown,
): Promise<{ ok: true } | { ok: false; status: number; reason: string; transient: boolean }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "PUT",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "dt-resonanz-log",
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, reason: `network: ${msg}`, transient: true };
  }
  if (res.ok) return { ok: true };
  const txt = await res.text().catch(() => "");
  // 429 + 5xx sind transient (Retry sinnvoll); 4xx sonst dauerhaft.
  const transient = res.status === 429 || (res.status >= 500 && res.status <= 599);
  return {
    ok: false, status: res.status, transient,
    reason: `${res.status} ${res.statusText}: ${txt.slice(0, 200)}`,
  };
}

const RETRY_DELAYS_MS = [0, 1000, 5000]; // transiente Fehler: sofort, 1s, 5s

async function readRemoteFile(token: string, url: string): Promise<{ sha: string; text: string } | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "Authorization": `Bearer ${token}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "dt-resonanz-log",
      },
    });
    if (!res.ok) return null;
    const data = await res.json() as { sha?: string; content?: string };
    if (!data.sha || typeof data.content !== "string") return null;
    const text = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
    return { sha: data.sha, text };
  } catch {
    return null;
  }
}

/**
 * Schreibt einen Resonanz-Eintrag ins Repo.
 * Wirft NIE — Fehler werden geloggt, aber nicht propagiert (fire-and-forget).
 *
 * Retry-Verhalten:
 *   - Transiente Fehler (429, 5xx, network): bis zu 5 Versuche mit Backoff
 *   - Non-fast-forward / 409 (paralleler Snapshot-Commit): erneut, mit frischem
 *     SHA falls die Datei inzwischen existiert
 *   - Dauerhafte Fehler (401, 403, 422 ohne Fast-Forward-Hinweis): sofort aufgeben
 */
export async function logResonanz(entry: ResonanzEntry): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    // Lokale Dev-Umgebung ohne Token: stiller Skip, kein Spam.
    _resonanzLogSkippedNoToken++;
    return;
  }
  if (!passesSpamFilter(entry)) {
    _resonanzLogSkippedSpam++;
    return;
  }
  // Ziel je Aufruf bestimmen. Ein falsch gesetzter Eingang schreibt nirgends
  // hin, auch nicht ersatzweise öffentlich (server/lib/eingang.ts).
  const target = resolveLogTarget();
  if (target.kind === "invalid") {
    _resonanzLogFailureCount++;
    _lastFailure = { ts: new Date().toISOString(), endpoint: entry.endpoint, reason: target.reason };
    console.error(`[resonanzLog] FAILED ${entry.endpoint}: ${target.reason}`);
    return;
  }

  const prepared = prepareCorpusAnchor(entry.endpoint, entry.anchor, entry.nodeIds);
  if (!prepared) {
    _resonanzLogSkippedInvalidAnchor++;
    console.warn(`[resonanzLog] skip invalid anchor ${entry.endpoint} ${entry.anchor}`);
    return;
  }
  entry = mitLeserLauf({ ...entry, anchor: prepared.anchor, nodeIds: prepared.nodeIds });

  // ─── Ingest-Dedup (Ursache der Dubletten-Anlagerung) ─────────────────────
  // Deterministische Wiederholungen (gleicher Endpoint + Anker + Frage) fluten
  // sonst den Korpus: wiederholte Übersetzungen desselben Kapitels, mehrfach
  // gestellte Fragen, Keep-Alive-/Bot-Pings landen jeweils als neuer Eintrag.
  const dedupKey = `${entry.endpoint}|${entry.anchor}|${normPrompt(entry.prompt)}`;

  // Stufe 1 — synchron, gegen GLEICHZEITIGE identische Requests (selber Prozess).
  if (markAndCheckRecent(dedupKey)) {
    _resonanzLogSkippedDuplicate++;
    console.info(`[resonanzLog] skip duplicate (in-flight) ${entry.endpoint} ${entry.anchor}`);
    return;
  }

  // Stufe 2 — gegen den LIVE-Index (überlebt Prozess-Neustarts; deckt
  // Wiederholungen ab, die älter als der In-Memory-TTL sind). Die embedding-
  // basierte Echo-Erkennung greift hier NICHT zuverlässig, weil frische Einträge
  // erst nach dem CI-Rebuild ein Embedding haben — sie sehen ihre eigenen
  // jüngsten Klone nicht. Fail-open: bei Lade-/Netzwerkfehler lieber loggen.
  try {
    const existing = await loadIndex();
    if (existing) {
      const p = normPrompt(entry.prompt);
      const dup = existing.find(e =>
        e.endpoint === entry.endpoint && e.anchor === entry.anchor && normPrompt(e.prompt ?? "") === p
      );
      if (dup) {
        _resonanzLogSkippedDuplicate++;
        console.info(`[resonanzLog] skip duplicate ${entry.endpoint} ${entry.anchor} — already ${dup.id}`);
        return;
      }
    }
  } catch { /* fail-open */ }

  // Defensive: nur valide nodeIds aus dem Begriffsnetz weiterreichen.
  // Verhindert, dass falsche IDs (Tippfehler, veraltete Schemata) im
  // Korpus landen — der Konsistenz-Wächter würde sie sonst als orphan flaggen.
  if (entry.nodeIds && entry.nodeIds.length > 0) {
    const validIds = entry.nodeIds.filter(id => VALID_NODE_IDS.has(id));
    const dropped = entry.nodeIds.filter(id => !VALID_NODE_IDS.has(id));
    if (dropped.length > 0) {
      console.warn(`[resonanzLog] dropped invalid nodeIds: ${dropped.join(", ")} (endpoint=${entry.endpoint}, anchor=${entry.anchor})`);
    }
    entry = { ...entry, nodeIds: validIds };
  }

  const id = generateId();
  const ts = new Date().toISOString();
  const hash = contentHash(entry.prompt, entry.response);

  // At-Ingest-Echo-Detection: synchron mit Logging, aber fail-soft.
  // Findet bestehende Einträge mit Cosine ≥0.88 zu prompt+response.
  // Bei jedem Fehler (kein GitHub-Token, kein Index, Netzwerk) → [].
  // Dasselbe Embedding liefert die Werte fürs Freigabe-Gate. Geschrieben werden
  // sie nur im Eingang: für öffentliche Einträge rechnet sie der Rebuild.
  const signals = await ingestSignals(entry.prompt, entry.response).catch((): IngestSignals => ({ echoes: [] }));
  const echoIds = signals.echoes.map(e => e.id);
  if (echoIds.length > 0) {
    console.info(`[resonanzLog] ${id} echoes ${echoIds.length}: ${echoIds.slice(0, 3).join(", ")}${echoIds.length > 3 ? "…" : ""}`);
  }

  const md = buildMarkdown(entry, id, ts, hash, echoIds, target.kind === "eingang" ? signals.scores : undefined);
  const repoPath = buildPath(id, entry.endpoint, entry.anchor, ts);

  const url = `${GITHUB_API}/repos/${target.owner}/${target.repo}/contents/${repoPath}`;
  const body = {
    message: mitRebuildVerzicht(`log(resonanz): ${entry.endpoint} ${entry.anchor} ${id}`),
    content: Buffer.from(md, "utf-8").toString("base64"),
    branch: target.branch,
  };

  const committed = () => {
    _resonanzLogSuccessCount++;
    _lastSuccess = { id, ts, endpoint: entry.endpoint, anchor: entry.anchor };
    if (_resonanzLogSuccessCount % 100 === 0) {
      console.info(`[resonanzLog] ${_resonanzLogSuccessCount} entries logged total`);
    }
    // Im Eingang liegt der Eintrag privat: kein Eintrag im öffentlichen Index.
    if (target.kind === "eingang") { _resonanzLogEingangCount++; return; }
    // Inkrementelles Index-Update: damit der neue Eintrag sofort in
    // /resonanzen sichtbar ist, ohne auf den CI-Workflow zu warten.
    // Fire-and-forget — Fehler werden in indexUpdater intern getrackt.
    void appendToIndex({
      id, ts,
      endpoint: entry.endpoint,
      anchor: entry.anchor,
      nodeIds: entry.nodeIds ?? [],
      status: "raw",
      prompt: entry.prompt,
      response: entry.response,
      contextMeta: entry.contextMeta ?? {},
      ...(echoIds.length > 0 ? { echoes_of: echoIds } : {}),
    });
  };

  let sha: string | undefined;
  let lastReason = "no attempt";
  const MAX_PUTS = 5;
  for (let attempt = 0; attempt < MAX_PUTS; attempt++) {
    const result = await _putToGithub(token, url, { ...body, ...(sha ? { sha } : {}) });
    if (result.ok) {
      committed();
      return;
    }
    lastReason = result.reason;
    if (isNonFastForwardConflict(result.status, result.reason)) {
      const remote = await readRemoteFile(token, url);
      const resume = resumeAfterConflict(remote, md);
      if (resume.kind === "landed") {
        console.info(`[resonanzLog] ${repoPath} already on branch after conflict`);
        committed();
        return;
      }
      sha = resume.kind === "retry-update" ? resume.sha : undefined;
      if (attempt === MAX_PUTS - 1) break;
      await new Promise(r => setTimeout(r, 200 * (attempt + 1)));
      continue;
    }
    if (!result.transient || attempt === MAX_PUTS - 1) break;
    await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[Math.min(attempt + 1, RETRY_DELAYS_MS.length - 1)]));
  }
  // Alle Versuche fehlgeschlagen oder dauerhafter Fehler — als error sichtbar machen.
  // In-Memory-Dedup-Key freigeben, damit ein späterer Retry nicht fälschlich als
  // Dublette geblockt wird (der Eintrag wurde ja nie geschrieben).
  _recentDedupKeys.delete(dedupKey);
  _resonanzLogFailureCount++;
  _lastFailure = { ts: new Date().toISOString(), endpoint: entry.endpoint, reason: lastReason };
  console.error(`[resonanzLog] FAILED ${repoPath}: ${lastReason}`);
}

/** Helfer: kanonischer alphabetisch-sortierter Anker für analyse-pair. */
export function analyseAnchor(idA: string, idB: string): string {
  const sorted = [idA, idB].sort();
  return `analyse:${sorted[0]}+${sorted[1]}`;
}
