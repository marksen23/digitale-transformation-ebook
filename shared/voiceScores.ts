/**
 * Die drei Nähe-Werte des Freigabe-Gates, an EINER Stelle gerechnet.
 *
 * Aufgerufen vom Rebuild (`scripts/build-resonanzen-index.ts:computeCrossLinks`)
 * und vom Server beim Eingang (`server/lib/echoDetector.ts:ingestSignals`).
 * Zwei Rechnungen an zwei Orten wären der Bruch, vor dem Fallstrick #19 warnt:
 * das Gate würde für private Einträge etwas anderes messen als für öffentliche.
 *
 * Rein, ohne IO. Gemessen am 31.12.2026 gegen den Index von korpus-live:
 * corpusVoice und conceptVoice 763 von 763 ohne Abweichung, werkVoice beim
 * Eingang höchstens 0,02 daneben (die Referenz wächst weiter).
 */
export function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/** Ab diesem Cosine wiederholt ein Eintrag einen anderen im Kern (Echo). */
export const NEAR_DUP_THRESHOLD = 0.88;

/** Liegt der nächste Nachbar darunter, gilt ein Eintrag als peripher (novelty). */
export function noveltyThreshold(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = parseFloat(env.NOVELTY_THRESHOLD ?? "0.70");
  return Number.isFinite(parsed) ? parsed : 0.70;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Ab so vielen kuratierten Einträgen trägt die Werk-Stimme als Referenz. */
export const WERK_VOICE_MIN_CURATED = 10;

/** Mittelwert der Vektoren, oder null bei zu wenigen. */
export function centroidOf(vecs: ReadonlyArray<readonly number[]>, minCount = WERK_VOICE_MIN_CURATED): number[] | null {
  if (vecs.length < minCount || vecs.length === 0) return null;
  const centroid = new Array<number>(vecs[0].length).fill(0);
  for (const v of vecs) for (let i = 0; i < v.length; i++) centroid[i] += v[i];
  for (let i = 0; i < centroid.length; i++) centroid[i] /= vecs.length;
  return centroid;
}

export interface VoiceReferences {
  /** Centroid der kuratierten Einträge, null bei zu wenigen. */
  centroid: readonly number[] | null;
  /** Kapitel-Embeddings des Buchs. */
  chapterVecs: ReadonlyArray<readonly number[]>;
  /** Begriffs-Embeddings, gleiche Reihenfolge wie conceptIds. */
  conceptIds: readonly string[];
  conceptVecs: ReadonlyArray<readonly number[]>;
}

export interface VoiceScores {
  werkVoiceScore?: number;
  corpusVoiceScore?: number;
  conceptVoiceScore?: number;
  conceptAnchor?: string;
}

/** Fehlt eine Referenz, fehlt der Wert: das Gate behandelt Abwesenheit selbst. */
export function voiceScores(v: readonly number[], refs: VoiceReferences): VoiceScores {
  const out: VoiceScores = {};
  if (refs.centroid) out.werkVoiceScore = clamp01(cosine(v, refs.centroid));
  if (refs.chapterVecs.length > 0) {
    let max = 0;
    for (const cv of refs.chapterVecs) { const c = cosine(v, cv); if (c > max) max = c; }
    out.corpusVoiceScore = clamp01(max);
  }
  if (refs.conceptVecs.length > 0) {
    let max = 0; let best: string | undefined;
    for (let i = 0; i < refs.conceptVecs.length; i++) {
      const c = cosine(v, refs.conceptVecs[i]);
      if (c > max) { max = c; best = refs.conceptIds[i]; }
    }
    out.conceptVoiceScore = clamp01(max);
    if (best) out.conceptAnchor = best;
  }
  return out;
}
