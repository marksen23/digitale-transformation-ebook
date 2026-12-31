/**
 * echoDetector.ts — At-Ingest Near-Duplicate-Erkennung.
 *
 * Beim Logging einer neuen KI-Antwort prüft dieser Detektor, ob die
 * Aussage im Kern eine bestehende wiederholt (Cosine ≥0.88). Wenn ja,
 * werden die IDs ins Frontmatter geschrieben (echoes_of:).
 *
 * Pipeline:
 *   1. Cache von GitHub raw URLs (resonanzen-index.json + embeddings.json)
 *      laden — TTL 10 Min, in-flight-deduplizierung
 *   2. Embedding für den neuen prompt+response über fetchEmbedding
 *   3. Cosine über alle gecachten Embeddings, Top-5 mit Score ≥0.88
 *   4. Fail-soft: bei Cache-Fetch- oder Embedding-Fehler leeres Array
 *
 * Wird von server/lib/resonanzLog.ts vor _putToGithub aufgerufen.
 */
import { fetchEmbedding, cosineSim } from "./embeddingClient.js";
import { centroidOf, NEAR_DUP_THRESHOLD, noveltyThreshold, voiceScores, type VoiceReferences, type VoiceScores } from "../../shared/voiceScores.js";

const REPO_OWNER  = process.env.GITHUB_REPO_OWNER  ?? "marksen23";
const REPO_NAME   = process.env.GITHUB_REPO_NAME   ?? "digitale-transformation-ebook";
const REPO_BRANCH = process.env.GITHUB_REPO_BRANCH ?? "main";

const INDEX_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/client/public/resonanzen-index.json`;
const EMB_URL   = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/client/public/resonanzen-embeddings.json`;
const CONCEPTS_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/client/public/concepts-embeddings.json`;

const TOP_K = 5;
const TTL_MS = 10 * 60 * 1000; // 10 Minuten
const FETCH_TIMEOUT_MS = 15 * 1000;

interface CacheEntry {
  embeddings: Record<string, number[]>;
  anchors: Map<string, { anchor: string; endpoint: string }>;
  /** IDs, die für novelty nicht als Nachbar zählen (wie im Rebuild: rejected). */
  rejected: Set<string>;
  /** Referenzen der drei Nähe-Werte, einmal je Cache-Stand vorbereitet. */
  voice: VoiceReferences;
  curatedCount: number;
}

const EMPTY_VOICE: VoiceReferences = { centroid: null, chapterVecs: [], conceptIds: [], conceptVecs: [] };
const emptyCache = (): CacheEntry => ({ embeddings: {}, anchors: new Map(), rejected: new Set(), voice: EMPTY_VOICE, curatedCount: 0 });

/** Was der Server beim Eingang über einen Eintrag weiß (docs/eingang.md, Schritt 2). */
export interface IngestSignals {
  echoes: Array<{ id: string; score: number; anchor: string; endpoint: string }>;
  /** Fehlt, wenn kein Embedding oder kein Korpus-Stand zu haben war. */
  scores?: VoiceScores & { novelty: boolean; topNeighbour: number; curatedReference: number };
}

let cache: CacheEntry | null = null;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
let lastEchoCount = 0;

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Cache aktualisieren wenn null oder älter als TTL. Per inflight-Promise
 * deduplizieren, damit parallele Logging-Calls nicht doppelt fetchen.
 */
async function ensureCache(): Promise<void> {
  const now = Date.now();
  if (cache && now - fetchedAt < TTL_MS) return;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const [embRes, idxRes, conRes] = await Promise.all([
        fetchWithTimeout(EMB_URL, FETCH_TIMEOUT_MS),
        fetchWithTimeout(INDEX_URL, FETCH_TIMEOUT_MS),
        // Begriffs-Embeddings sind optional: fehlen sie, fehlt nur conceptVoice.
        fetchWithTimeout(CONCEPTS_URL, FETCH_TIMEOUT_MS).catch(() => null),
      ]);
      if (!embRes.ok || !idxRes.ok) {
        // 404 ist nicht-fatal: noch kein Index gebuildet — leerer Cache
        cache = emptyCache();
        fetchedAt = now;
        return;
      }
      const embData = await embRes.json();
      const idxData = await idxRes.json();

      // Nur Korpus-Embeddings (nicht chapter:*) — gegen die wird ein
      // neuer Eintrag verglichen. chapter:* sind Werkstreue-Anker,
      // keine Echo-Kandidaten.
      const allEmb = (embData?.embeddings ?? {}) as Record<string, number[]>;
      const corpusEmb: Record<string, number[]> = {};
      const chapterVecs: number[][] = [];
      for (const [id, vec] of Object.entries(allEmb)) {
        if (!Array.isArray(vec)) continue;
        if (id.startsWith("chapter:")) chapterVecs.push(vec);
        else corpusEmb[id] = vec;
      }

      const anchors = new Map<string, { anchor: string; endpoint: string }>();
      const rejected = new Set<string>();
      const curatedVecs: number[][] = [];
      for (const e of (idxData?.entries ?? [])) {
        if (!e || typeof e.id !== "string") continue;
        anchors.set(e.id, { anchor: String(e.anchor ?? ""), endpoint: String(e.endpoint ?? "") });
        if (e.status === "rejected") rejected.add(e.id);
        if ((e.status === "approved" || e.status === "published") && corpusEmb[e.id]) curatedVecs.push(corpusEmb[e.id]);
      }

      let conceptIds: string[] = [];
      let conceptVecs: number[][] = [];
      try {
        if (conRes?.ok) {
          const conEmb = ((await conRes.json())?.embeddings ?? {}) as Record<string, number[]>;
          conceptIds = Object.keys(conEmb).filter(id => Array.isArray(conEmb[id]));
          conceptVecs = conceptIds.map(id => conEmb[id]);
        }
      } catch { /* fail-soft: ohne Begriffs-Embeddings kein conceptVoice */ }

      cache = {
        embeddings: corpusEmb, anchors, rejected,
        voice: { centroid: centroidOf(curatedVecs), chapterVecs, conceptIds, conceptVecs },
        curatedCount: curatedVecs.length,
      };
      fetchedAt = now;
    } catch {
      // Netzwerk-Fehler: leerer Cache, beim nächsten Aufruf wieder versuchen
      cache = emptyCache();
      fetchedAt = now;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/**
 * Ein Embedding, zwei Auskünfte: welche bestehenden Einträge dieser im Kern
 * wiederholt (Cosine ≥0.88, bis zu TOP_K, absteigend), und die Werte, die das
 * Freigabe-Gate braucht. Der öffentliche Rebuild rechnet dieselben Werte für
 * jeden Index-Eintrag; ein Eintrag im Eingang steht in keinem Index und bekäme
 * sie sonst nie. Bei jedem Fehler: keine Echos, keine Werte.
 *
 * Unterschied zum Rebuild, gemessen am 31.12.2026: hier zählen nur Einträge,
 * die es schon gibt. Ein späteres Echo sieht der frühere Eintrag nicht.
 */
export async function ingestSignals(prompt: string, response: string): Promise<IngestSignals> {
  try {
    await ensureCache();
    if (!cache || Object.keys(cache.embeddings).length === 0) return { echoes: [] };

    const text = `${prompt}\n\n${response}`;
    const vec = await fetchEmbedding(text);
    if (!vec) return { echoes: [] };

    const scored: IngestSignals["echoes"] = [];
    let topNeighbour = 0;
    for (const [id, ov] of Object.entries(cache.embeddings)) {
      const s = cosineSim(vec, ov);
      if (s > topNeighbour && !cache.rejected.has(id)) topNeighbour = s;
      if (s >= NEAR_DUP_THRESHOLD) {
        const meta = cache.anchors.get(id);
        scored.push({ id, score: s, anchor: meta?.anchor ?? "", endpoint: meta?.endpoint ?? "" });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, TOP_K);
    lastEchoCount = top.length;
    return {
      echoes: top,
      scores: {
        ...voiceScores(vec, cache.voice),
        novelty: topNeighbour < noveltyThreshold(),
        topNeighbour,
        curatedReference: cache.curatedCount,
      },
    };
  } catch {
    return { echoes: [] };
  }
}

/** Nur die Echos, für Aufrufer, die die Gate-Werte nicht brauchen. */
export async function detectEchoes(prompt: string, response: string): Promise<IngestSignals["echoes"]> {
  return (await ingestSignals(prompt, response)).echoes;
}

/**
 * Health-Snapshot für /api/admin/resonanz-health.
 * Erlaubt zu prüfen, ob der Cache lebt und wie viele Einträge er trägt.
 */
export function getEchoDetectorHealth() {
  return {
    cacheAgeSec: cache ? Math.round((Date.now() - fetchedAt) / 1000) : null,
    cachedEntries: cache ? Object.keys(cache.embeddings).length : 0,
    lastEchoCount,
  };
}

export function _resetCacheForTest(): void {
  cache = null;
  fetchedAt = 0;
  inflight = null;
  lastEchoCount = 0;
}
