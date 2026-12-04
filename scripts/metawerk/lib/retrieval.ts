/**
 * retrieval.ts — deterministische Rückbindung eines Impulses an Grundwerk,
 * Begriffsnetz und geprüften Korpus. Lexikalisch (BM25) ohne Netz-Zugriff,
 * optional mit den vorhandenen Gemini-Embeddings gemischt (gleicher
 * Vektorraum wie werk-chunks.json / resonanzen-embeddings.json).
 *
 * Deterministisch: gleiche Eingabe → gleiche Reihenfolge (Score, dann id).
 */

export interface Doc { id: string; text: string; weight?: number; embedding?: number[] }
export interface Hit { id: string; score: number; text: string }

const STOP = new Set(("aber alle allem allen aller alles als also am an ander andere anderen auch auf aus bei bin bis bist da damit dann das dass dein deine dem den denn der des dessen die dies diese diesem diesen dieser dieses doch dort du durch ein eine einem einen einer eines er es etwas euch für gegen hat hatte hier hin hinter ich ihm ihn ihnen ihr ihre im in indem ins ist ja jede jedem jeden jeder jedes jene jenem jenen jener jenes kann kein keine können könnte machen man mehr mein mit muss nach nicht nichts noch nun nur ob oder ohne sehr sein seine sich sie sind so solche soll sondern um und uns unser unter vom von vor war waren was weil weiter welche wenn wer werden wie wieder will wir wird wo zu zum zur zwar zwischen über").split(" "));

export function tokenize(s: string): string[] {
  return s.toLowerCase()
    .replace(/[^a-zäöüß0-9]+/g, " ")
    .split(" ")
    .filter(w => w.length >= 3 && !STOP.has(w))
    .map(stem);
}

/** Leichtes Stemming: häufige Flexionsendungen ab, nie unter 4 Zeichen. */
export function stem(w: string): string {
  for (const suf of ["ungen", "heiten", "keiten", "ung", "heit", "keit", "en", "er", "es", "em", "e", "n", "s"]) {
    if (w.endsWith(suf) && w.length - suf.length >= 4) return w.slice(0, -suf.length);
  }
  return w;
}

export class Bm25 {
  private docs: Array<{ id: string; text: string; tf: Map<string, number>; len: number; weight: number }>;
  private df = new Map<string, number>();
  private avgLen: number;
  constructor(docs: Doc[], private k1 = 1.4, private b = 0.75) {
    this.docs = docs.map(d => {
      const toks = tokenize(d.text);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      return { id: d.id, text: d.text, tf, len: toks.length, weight: d.weight ?? 1 };
    });
    for (const d of this.docs) for (const t of d.tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    this.avgLen = this.docs.reduce((a, d) => a + d.len, 0) / Math.max(1, this.docs.length);
  }
  scores(query: string): Map<string, number> {
    const q = [...new Set(tokenize(query))];
    const N = this.docs.length;
    const out = new Map<string, number>();
    for (const d of this.docs) {
      let s = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        s += idf * (f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + this.b * d.len / this.avgLen));
      }
      if (s > 0) out.set(d.id, s * d.weight);
    }
    return out;
  }
  search(query: string, k: number): Hit[] {
    const sc = this.scores(query);
    const byId = new Map(this.docs.map(d => [d.id, d.text]));
    return [...sc.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, k)
      .map(([id, score]) => ({ id, score, text: byId.get(id) ?? "" }));
  }
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length && i < b.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * Mischt BM25 (auf [0,1] normiert) mit Cosine, falls ein Query-Embedding
 * vorliegt. Ohne Embedding: reines BM25.
 */
export function hybridSearch(docs: Doc[], query: string, k: number, queryEmbedding?: number[] | null, alpha = 0.5): Hit[] {
  const bm = new Bm25(docs).scores(query);
  const max = Math.max(0, ...bm.values());
  const out: Hit[] = [];
  for (const d of docs) {
    const lex = max > 0 ? (bm.get(d.id) ?? 0) / max : 0;
    const sem = queryEmbedding && d.embedding ? Math.max(0, cosine(queryEmbedding, d.embedding)) : null;
    const score = sem === null ? lex : alpha * lex + (1 - alpha) * sem;
    if (score > 0) out.push({ id: d.id, score, text: d.text });
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, k);
}

/** Entfernt Treffer, deren Text sich stark mit einem besseren überschneidet (überlappende Chunks). */
export function dedupeOverlapping(hits: Hit[], k: number): Hit[] {
  const kept: Hit[] = [];
  for (const h of hits) {
    const head = h.text.replace(/\s+/g, " ").slice(40, 160);
    if (kept.some(x => head.length > 40 && x.text.replace(/\s+/g, " ").includes(head))) continue;
    kept.push(h);
    if (kept.length >= k) break;
  }
  return kept;
}
