/**
 * concept-candidates-utils.ts — die Rechnung hinter den Begriffs-Kandidaten
 * (`build-resonanzen-index.ts:writeConceptCandidates`). Rein, ohne IO, damit
 * sie ohne Embeddings und ohne Dateien testbar bleibt.
 *
 * Drei Befunde aus der Kalibrierung (`pnpm verify:concept-candidates`,
 * Messung vom 12.12.2026 über 353 kuratierte Einträge) haben diese Funktionen
 * nötig gemacht:
 *
 * 1. **Eine absolute Distinktheits-Schwelle kann hier nicht greifen.** Die
 *    gemessene Verteilung von `1−maxCosine` zu den Begriffs-Embeddings liegt
 *    zwischen 0.119 und 0.386 — die Schwelle 0.10 ließ 100 % durch. Grund ist
 *    ein Domänen-Bruch (kurze Begriffstexte gegen lange Q&A-Prosa), kein
 *    Tippfehler. Darum schneidet jetzt ein **Quantil** der Verteilung: das
 *    kann konstruktionsbedingt nicht wieder stillschweigend zum No-Op werden.
 * 2. **Das Top-Token ist oft kein Nomen.** `bedeutet`, `scheint`, `soll` (je
 *    0 % großgeschrieben in Satzmitte) und `deine` (3 %) standen als
 *    Begriffs-Vorschläge in der Liste. Deutsch liefert das Signal gratis, und
 *    `toLowerCase()` wirft es weg. Eine Dokumentfrequenz-Schwelle fängt die
 *    drei **nicht** (df 25 %, 7 %, 6 %) — die Messung hat diese naheliegende
 *    Annahme widerlegt. Der Nomen-Anteil trennt sauber, mit einer Lücke in den
 *    Daten zwischen 32 % (`selbst`) und 49 % (`prinzip`).
 * 3. **Ein Label, das ein bestehender Begriff ist, ist kein neuer Begriff —
 *    aber auch kein Müll.** 6 der 21 Vorschläge nannten Kanon-Begriffe
 *    (`freiheit`, `erkenntnis`, `vernunft`, `denken`, `selbst`, `echo`). So
 *    ein Cluster belegt **Gravitation** zu diesem Begriff: Material, das sich
 *    um ihn sammelt. Es wird deshalb als `belongsTo` ausgewiesen, nicht
 *    verworfen.
 */

/** Tokens, die als Begriffswort überhaupt in Frage kommen: ≥4 Buchstaben. */
const WORD_RE = /[A-Za-zÄÖÜäöüß]{4,}/g;
/** Zeichen, nach denen ein Großbuchstabe nichts über die Wortart sagt. */
const SENTENCE_START = /(^|[.!?:;„“"»«(\[\n*#\-–—]\s*)$/;

/** ASCII-Faltung. Die Stoppwortliste ist ASCII geschrieben, die Tokens nicht —
 *  ohne Faltung filtert „über" nicht gegen „uber" und rutscht durch. */
export function foldUmlauts(w: string): string {
  return w.replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");
}

export interface WordStats {
  /** Vorkommen insgesamt (über alle Texte). */
  count: number;
  /** Anteil der Texte, die das Wort enthalten. */
  docFrequency: number;
  /** Anteil der Vorkommen, die in Satzmitte großgeschrieben sind → Nomen. */
  nounShare: number;
}

/**
 * Wortstatistik über die kuratierten Texte. Ein Durchgang, Original-Groß-
 * schreibung erhalten (sie ist das Nomen-Signal).
 */
export function wordStats(texts: readonly string[]): Map<string, WordStats> {
  const count = new Map<string, number>();
  const midCap = new Map<string, number>();
  const docs = new Map<string, number>();
  for (const text of texts) {
    const seen = new Set<string>();
    for (const m of (text ?? "").matchAll(WORD_RE)) {
      const w = m[0].toLowerCase();
      count.set(w, (count.get(w) ?? 0) + 1);
      seen.add(w);
      if (!/^[A-ZÄÖÜ]/.test(m[0])) continue;
      const before = (text ?? "").slice(Math.max(0, (m.index ?? 0) - 3), m.index ?? 0);
      if (!SENTENCE_START.test(before)) midCap.set(w, (midCap.get(w) ?? 0) + 1);
    }
    for (const w of seen) docs.set(w, (docs.get(w) ?? 0) + 1);
  }
  const n = texts.length || 1;
  const out = new Map<string, WordStats>();
  for (const [w, c] of count) {
    out.set(w, { count: c, docFrequency: (docs.get(w) ?? 0) / n, nounShare: c ? (midCap.get(w) ?? 0) / c : 0 });
  }
  return out;
}

/**
 * Wort → Begriffs-ID für alles, was der Kanon schon führt: IDs, Labels und
 * deren Wortteile. Dynamische (erhobene) Knoten gehören dazu — sonst schlägt
 * ein erhobener Begriff gleich wieder als „neu" vor.
 */
export function canonWordMap(
  concepts: ReadonlyArray<{ id: string; label?: string; fullLabel?: string }>,
): Map<string, string> {
  const out = new Map<string, string>();
  const put = (w: string, id: string) => { const k = w.toLowerCase().trim(); if (k.length >= 4 && !out.has(k)) out.set(k, id); };
  for (const c of concepts) {
    // Jeweils die zusammengezogene Form UND die Wortteile: „Echo-\nKammer"
    // trägt `echokammer`, `echo` und `kammer` bei, die ID `echo-kammer`
    // zusätzlich sich selbst. Ohne die Teile schlug „Kammer" als neuer
    // Begriff vor, obwohl das Netz ihn längst führt.
    for (const raw of [c.id, c.label, c.fullLabel]) {
      if (!raw) continue;
      const lower = raw.toLowerCase();
      put(lower.replace(/-?\n/g, ""), c.id);
      for (const part of lower.split(/[^a-zäöüß]+/)) put(part, c.id);
    }
  }
  return out;
}

export interface Keyword { word: string; count: number }

export interface LabelChoice {
  /** Gewähltes Label, "" wenn keines trägt. */
  label: string;
  /** Gesetzt, wenn das Label ein bestehender Begriff ist: Gravitation dorthin. */
  belongsTo: string | null;
  /** Warum kein Label gefunden wurde (für die Statistik, nicht fürs Schweigen). */
  reason?: "kein-nomen" | "keine-keywords";
  /** Dokumentfrequenz des Labels — hoher Wert heißt „sagt wenig", kein Ausschluss. */
  docFrequency: number;
  nounShare: number;
}

/**
 * Wählt das Label eines Clusters: das häufigste Keyword, das in diesem Korpus
 * **nomenartig** ist. Nennt es einen bestehenden Begriff, ist das Cluster
 * Gravitation zu ihm (`belongsTo`) und kein neuer Begriff.
 *
 * Bewusst entscheidet das **erste** nomenartige Keyword, nicht das erste
 * nicht-kanonische: ein Cluster, dessen stärkstes Wort `freiheit` ist, handelt
 * von Freiheit. Weiterzusuchen, bis etwas Unbekanntes kommt, würde Neuheit
 * erfinden.
 */
export function pickLabel(
  keywords: readonly Keyword[],
  stats: ReadonlyMap<string, WordStats>,
  canon: ReadonlyMap<string, string>,
  nounShareMin: number,
): LabelChoice {
  if (!keywords.length) return { label: "", belongsTo: null, reason: "keine-keywords", docFrequency: 0, nounShare: 0 };
  for (const k of keywords) {
    const s = stats.get(k.word);
    if (!s || s.nounShare < nounShareMin) continue;
    return {
      label: k.word,
      belongsTo: canon.get(k.word) ?? null,
      docFrequency: Number(s.docFrequency.toFixed(3)),
      nounShare: Number(s.nounShare.toFixed(3)),
    };
  }
  return { label: "", belongsTo: null, reason: "kein-nomen", docFrequency: 0, nounShare: 0 };
}

/** Quantil einer unsortierten Zahlenreihe (q zwischen 0 und 1). */
export function quantile(values: readonly number[], q: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
}

/**
 * Zwei Cluster mit demselben Label sind zwei Sichten auf dasselbe Thema (in
 * der Messung: `triade` zweimal). Es bleibt das distinkteste; dass es weitere
 * gab, bleibt als `siblingClusters` sichtbar statt verschwiegen.
 */
export function dedupeByLabel<T extends { suggestedLabel: string; distinctness: number; evidence: number }>(
  candidates: readonly T[],
): Array<T & { siblingClusters: number }> {
  const groups = new Map<string, T[]>();
  for (const c of candidates) {
    const key = c.suggestedLabel;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const out: Array<T & { siblingClusters: number }> = [];
  for (const [, group] of groups) {
    const sorted = [...group].sort((a, b) => (b.distinctness - a.distinctness) || (b.evidence - a.evidence));
    out.push({ ...sorted[0], siblingClusters: group.length - 1 });
  }
  return out.sort((a, b) => (b.distinctness - a.distinctness) || (b.evidence - a.evidence));
}

// ───────────────────────────────────────────────────────────────────────────
// Die Kandidaten-Rechnung selbst
//
// Sie liegt hier und nicht im Build, damit zwei Dinge dieselbe Rechnung
// benutzen: `build-resonanzen-index.ts:writeConceptCandidates` (schreibt) und
// `verify-concept-candidates.ts` (misst). Eine Messung, die den Mechanismus
// nachbaut, misst irgendwann etwas anderes als das, was läuft — dasselbe
// Muster, das in diesem Repo schon mehrfach stillschweigend zugeschlagen hat.
// ───────────────────────────────────────────────────────────────────────────

/** Deutsche Stoppwörter für die Keyword-/Label-Extraktion.
 *  Bewusst klein gehalten — der Mensch finalisiert das Label ohnehin. Die
 *  Liste ist ASCII geschrieben, die Tokens sind es nicht: der Abgleich faltet
 *  darum (`foldUmlauts`). Ohne Faltung filterte „über" nie gegen „uber". */
export const CAND_STOPWORDS: ReadonlySet<string> = new Set(
  ("der die das und oder aber wie was wenn dann ist sind war ware ein eine einen einem einer " +
   "den dem des im in an auf zu zur zum fur von mit nach bei aus uber unter durch gegen ohne um " +
   "als auch nur noch schon sich es er sie wir ihr ich du man dass weil dieser diese dieses welche " +
   "welcher mehr sehr kann konnte wurde sein seine ihre unser nicht kein keine doch dabei damit " +
   "zwischen werden wird haben hat sondern beim ihrem ihren etwas mehr immer schon hier dort").split(/\s+/),
);

/** Häufigste inhaltstragende Tokens über eine Menge von Texten. */
export function candidateKeywords(texts: readonly string[], topN: number): Keyword[] {
  const freq = new Map<string, number>();
  for (const t of texts) {
    for (const tok of (t ?? "").toLowerCase().match(/[a-zäöüß]{4,}/g) ?? []) {
      if (CAND_STOPWORDS.has(foldUmlauts(tok))) continue;
      freq.set(tok, (freq.get(tok) ?? 0) + 1);
    }
  }
  return [...freq.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => (b.count - a.count) || a.word.localeCompare(b.word))
    .slice(0, topN);
}

function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export interface CandidateThresholds {
  /** Quantil der gemessenen Distinktheits-Verteilung, das schneidet. */
  distinctQ: number;
  /** Absoluter Notausgang; `null` = aus `distinctQ` ableiten. */
  distinctMin: number | null;
  /** Minimale Clustergröße (Korpus-Evidenz). */
  evidenceMin: number;
  /** Greedy-Cosine-Schwelle der Clusterbildung. */
  clusterSim: number;
  /** Cluster, die einen größeren Bruchteil des Korpus spannen, sind
   *  Prompt-Template-Moden, kein Begriff. */
  maxFraction: number;
  /** Mindest-Nomen-Anteil eines Labels in diesem Korpus. */
  nounShareMin: number;
}

/** Schwellen aus der Umgebung, EINE Stelle für Build und Messung. */
export function thresholdsFromEnv(env: Record<string, string | undefined>): CandidateThresholds {
  const abs = env.CONCEPT_CAND_DISTINCT_MIN;
  return {
    // 0.25 schneidet das Viertel der Einträge weg, das den bestehenden
    // Begriffen am nächsten liegt. Gemessene Empfindlichkeit (12.12.2026, 353
    // kuratierte Einträge): q0 → 15 Vorschläge, q0.25 → 8, q0.5 → 4, q0.75 → 3.
    // Die Arbeit an der Qualität leistet der Label-Filter (Nomen + Kanon); das
    // Quantil hält die Liste lesbar. Dass es überhaupt schneidet, ist der
    // Punkt — wie tief, ist eine Autoren-Entscheidung, eine ENV weit entfernt.
    distinctQ: parseFloat(env.CONCEPT_CAND_DISTINCT_Q ?? "0.25"),
    distinctMin: abs ? parseFloat(abs) : null,
    evidenceMin: parseInt(env.CONCEPT_CAND_EVIDENCE_MIN ?? "3", 10),
    clusterSim: parseFloat(env.CONCEPT_CAND_CLUSTER_SIM ?? "0.78"),
    maxFraction: parseFloat(env.CONCEPT_CAND_MAX_FRACTION ?? "0.20"),
    // Gemessene Lücke in den Daten: 32 % (`selbst`) → 49 % (`prinzip`). Darum
    // 0.40 und keine runde Zahl.
    nounShareMin: parseFloat(env.CONCEPT_CAND_NOUN_SHARE ?? "0.40"),
  };
}

export interface CandidateEntry {
  id: string;
  prompt: string;
  response: string;
  vector: readonly number[];
}

export interface ConceptCandidate {
  suggestedLabel: string;
  /** Gesetzt: das Label ist ein bestehender Begriff → Gravitation, kein neuer. */
  belongsTo: string | null;
  labelReason: "kein-nomen" | "keine-keywords" | null;
  docFrequency: number;
  nounShare: number;
  keywords: Keyword[];
  evidence: number;
  distinctness: number;
  nearestConcept: string | null;
  nearestSim: number;
  sampleEntryIds: string[];
  siblingClusters: number;
}

export interface CandidateResult {
  /** Mögliche NEUE Begriffe (Label nomenartig, nicht im Kanon). */
  candidates: ConceptCandidate[];
  /** Cluster, deren Label ein bestehender Begriff ist: Material, das sich um
   *  ihn sammelt. Kein Vorschlag, aber auch kein Müll. */
  gravitation: ConceptCandidate[];
  /** Cluster ohne tragfähiges Label — gezählt, nicht verschwiegen. */
  ohneLabel: ConceptCandidate[];
  /** Die angewandten Schwellen, inklusive der abgeleiteten Distinktheit. */
  applied: CandidateThresholds & { distinctMinApplied: number; distinctFromQuantile: boolean };
  stats: {
    curated: number;
    uncovered: number;
    clusters: number;
    candidatesCount: number;
    gravitationCount: number;
    ohneLabel: number;
    keinNomen: number;
    keineKeywords: number;
    concepts: number;
    maxEvidence: number;
    /** Verteilung der Distinktheit — macht eine No-Op-Schwelle sichtbar. */
    distinctness: { min: number; p25: number; median: number; p75: number; p95: number; max: number };
  };
}

/**
 * Begriffs-Kandidaten: Cluster kuratierter Einträge, die distinkt zu allen
 * bestehenden Begriffen sind und genug Evidenz tragen — emergente Themen, die
 * der kuratierte Korpus stützt und das Begriffsnetz noch nicht abbildet.
 * Spiegelt den Schutzwall aus `conceptNodes.ts:evaluateConcept` (Distinktheit
 * + Korpus-Evidenz); die Annahme bleibt menschlich.
 */
export function computeConceptCandidates(input: {
  entries: readonly CandidateEntry[];
  conceptIds: readonly string[];
  conceptVecs: ReadonlyArray<readonly number[]>;
  canon: ReadonlyMap<string, string>;
  thresholds: CandidateThresholds;
}): CandidateResult {
  const { entries, conceptIds, conceptVecs, canon, thresholds: t } = input;

  const nearestConcept = (v: readonly number[]): { id: string | null; sim: number } => {
    let maxSim = 0; let id: string | null = null;
    for (let i = 0; i < conceptVecs.length; i++) {
      const s = cosine(v, conceptVecs[i]);
      if (s > maxSim) { maxSim = s; id = conceptIds[i]; }
    }
    return { id, sim: maxSim };
  };

  // Distinktheit jedes Eintrags EINMAL: sie ist Filter und Grundlage der Schwelle.
  const dist = new Map<string, number>();
  for (const e of entries) dist.set(e.id, 1 - nearestConcept(e.vector).sim);
  const values = [...dist.values()];
  const distinctFromQuantile = t.distinctMin === null;
  const distinctMinApplied = distinctFromQuantile
    ? Number(quantile(values, t.distinctQ).toFixed(3))
    : (t.distinctMin as number);

  const uncovered = entries.filter(e => (dist.get(e.id) ?? 0) >= distinctMinApplied);
  const maxClusterSize = Math.max(t.evidenceMin, Math.floor(entries.length * t.maxFraction));

  // Wortstatistik über Frage UND Antwort: sie trägt das Nomen-Signal, das die
  // Keyword-Extraktion mit `toLowerCase()` wegwirft.
  const stats = wordStats(entries.flatMap(e => [e.prompt ?? "", e.response ?? ""]));
  const byId = new Map(entries.map(e => [e.id, e]));

  const used = new Set<string>();
  const clusters: ConceptCandidate[] = [];
  for (const seed of uncovered) {
    if (used.has(seed.id)) continue;
    const v = seed.vector;
    const memberIds = [seed.id];
    used.add(seed.id);
    for (const o of uncovered) {
      if (used.has(o.id)) continue;
      if (cosine(v, o.vector) >= t.clusterSim) { memberIds.push(o.id); used.add(o.id); }
    }
    if (memberIds.length < t.evidenceMin) continue;
    if (memberIds.length > maxClusterSize) continue;  // zu breit = Template-Mode
    const dim = v.length;
    const centroid = new Array<number>(dim).fill(0);
    for (const id of memberIds) {
      const mv = byId.get(id)!.vector;
      for (let i = 0; i < dim; i++) centroid[i] += mv[i];
    }
    for (let i = 0; i < dim; i++) centroid[i] /= memberIds.length;
    const near = nearestConcept(centroid);
    const distinctness = Math.max(0, Math.min(1, 1 - near.sim));
    if (distinctness < distinctMinApplied) continue;  // Centroid muss ebenfalls distinkt sein
    const keywords = candidateKeywords(
      memberIds.map(id => byId.get(id)?.prompt ?? "").filter(Boolean), 6,
    );
    const choice = pickLabel(keywords, stats, canon, t.nounShareMin);
    clusters.push({
      suggestedLabel: choice.label,
      belongsTo: choice.belongsTo,
      labelReason: choice.reason ?? null,
      docFrequency: choice.docFrequency,
      nounShare: choice.nounShare,
      keywords,
      evidence: memberIds.length,
      distinctness: Number(distinctness.toFixed(3)),
      nearestConcept: near.id,
      nearestSim: Number(near.sim.toFixed(3)),
      sampleEntryIds: memberIds.slice(0, 5),
      siblingClusters: 0,
    });
  }

  const withLabel = clusters.filter(c => c.suggestedLabel);
  const candidates = dedupeByLabel(withLabel.filter(c => !c.belongsTo));
  const gravitation = dedupeByLabel(withLabel.filter(c => c.belongsTo))
    .sort((a, b) => (b.evidence - a.evidence) || (b.distinctness - a.distinctness));
  const ohneLabel = clusters.filter(c => !c.suggestedLabel);

  return {
    candidates, gravitation, ohneLabel,
    applied: { ...t, distinctMinApplied, distinctFromQuantile },
    stats: {
      curated: entries.length,
      uncovered: uncovered.length,
      clusters: clusters.length,
      candidatesCount: candidates.length,
      gravitationCount: gravitation.length,
      ohneLabel: ohneLabel.length,
      keinNomen: ohneLabel.filter(c => c.labelReason === "kein-nomen").length,
      keineKeywords: ohneLabel.filter(c => c.labelReason === "keine-keywords").length,
      concepts: conceptIds.length,
      maxEvidence: candidates.reduce((m, c) => Math.max(m, c.evidence), 0),
      distinctness: {
        min: Number(quantile(values, 0).toFixed(3)),
        p25: Number(quantile(values, 0.25).toFixed(3)),
        median: Number(quantile(values, 0.5).toFixed(3)),
        p75: Number(quantile(values, 0.75).toFixed(3)),
        p95: Number(quantile(values, 0.95).toFixed(3)),
        max: Number(quantile(values, 1).toFixed(3)),
      },
    },
  };
}
