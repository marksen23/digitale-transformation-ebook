/**
 * Eingang: wohin eine neue Leser-Eingabe geschrieben wird.
 *
 * Ohne Schalter landet jede Eingabe sofort im öffentlichen Repository und als
 * `raw` im öffentlichen Index. Mit `EINGANG_REPO` (ein privates Repository,
 * `owner/name`) geht sie stattdessen dorthin und erscheint in keinem
 * öffentlichen Index. Das ist Schritt 1 von fünf: solange Bewertung und
 * Kuratierung den Eingang nicht lesen, bleibt dort jede Eingabe liegen.
 * **Den Schalter also erst setzen, wenn Schritt 3 gebaut ist.**
 *
 * Ein gesetzter, aber unlesbarer Wert schreibt NICHT ersatzweise öffentlich:
 * wer den Eingang einschaltet, will genau das ausschließen.
 *
 * Der Leser-Lauf bekommt keine Ausnahme. Seine Kopfzeile ist frei fälschbar
 * (server/lib/leserLauf.ts), eine Ausnahme wäre ein Weg am Eingang vorbei.
 */
import type { IngestSignals } from "./echoDetector.js";
import { yamlString } from "./resonanz-log-utils.js";

export type LogTarget =
  | { kind: "public"; owner: string; repo: string; branch: string }
  | { kind: "eingang"; owner: string; repo: string; branch: string }
  | { kind: "invalid"; reason: string };

const REPO_NAME_PART = /^[A-Za-z0-9._-]+$/;

export function resolveLogTarget(env: NodeJS.ProcessEnv = process.env): LogTarget {
  const publicTarget = {
    owner: env.GITHUB_REPO_OWNER ?? "marksen23",
    repo: env.GITHUB_REPO_NAME ?? "digitale-transformation-ebook",
    branch: env.GITHUB_REPO_BRANCH ?? "main",
  };
  const raw = (env.EINGANG_REPO ?? "").trim();
  if (!raw) return { kind: "public", ...publicTarget };

  const parts = raw.split("/");
  if (parts.length !== 2 || !parts.every(p => REPO_NAME_PART.test(p))) {
    return { kind: "invalid", reason: "EINGANG_REPO muss die Form owner/name haben" };
  }
  const [owner, repo] = parts;
  if (owner.toLowerCase() === publicTarget.owner.toLowerCase() && repo.toLowerCase() === publicTarget.repo.toLowerCase()) {
    return { kind: "invalid", reason: "EINGANG_REPO zeigt auf das öffentliche Repository" };
  }
  return { kind: "eingang", owner, repo, branch: (env.EINGANG_BRANCH ?? "").trim() || "main" };
}

// ─── Gate-Werte im Markdown (Schritt 2) ──────────────────────────────────────
//
// Ein Eintrag im Eingang steht in keinem Index. Die Werte, die das
// Freigabe-Gate braucht, stehen deshalb in seinem Frontmatter. Schreiber und
// Leser liegen bewusst nebeneinander: der geteilte Parser liefert
// verschachtelte Werte als Zeichenketten, und wer das auf der Leseseite
// vergisst, vergleicht "0.6" mit einer Schwelle.

export type IngestScores = NonNullable<IngestSignals["scores"]>;

/** Vier Nachkommastellen: genug fürs Gate (Schwellen auf zwei), lesbar im Markdown. */
const score4 = (x: number) => Number(x.toFixed(4));

export function ingestScoreLines(scores: IngestScores): string[] {
  const lines = ["ingest_scores:"];
  if (scores.corpusVoiceScore !== undefined) lines.push(`  corpus_voice: ${score4(scores.corpusVoiceScore)}`);
  if (scores.conceptVoiceScore !== undefined) lines.push(`  concept_voice: ${score4(scores.conceptVoiceScore)}`);
  if (scores.conceptAnchor) lines.push(`  concept_anchor: ${yamlString(scores.conceptAnchor)}`);
  if (scores.werkVoiceScore !== undefined) lines.push(`  werk_voice: ${score4(scores.werkVoiceScore)}`);
  lines.push(
    `  novelty: ${scores.novelty}`,
    `  top_neighbour: ${score4(scores.topNeighbour)}`,
    `  curated_reference: ${scores.curatedReference}`,
  );
  return lines;
}

/**
 * Liest `ingest_scores` aus geparstem Frontmatter. Null, wenn der Block fehlt
 * oder `novelty` nicht eindeutig ist: ein halb lesbarer Block darf das Gate
 * nicht mit erfundenen Werten füttern.
 */
export function readIngestScores(raw: unknown): IngestScores | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): number | undefined => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    return Number.isFinite(n) ? n : undefined;
  };
  const novelty = r.novelty === true || r.novelty === "true" ? true : r.novelty === false || r.novelty === "false" ? false : undefined;
  const topNeighbour = num(r.top_neighbour);
  const curatedReference = num(r.curated_reference);
  if (novelty === undefined || topNeighbour === undefined || curatedReference === undefined) return null;
  const anchor = typeof r.concept_anchor === "string" && r.concept_anchor ? r.concept_anchor : undefined;
  return {
    ...(num(r.corpus_voice) !== undefined ? { corpusVoiceScore: num(r.corpus_voice) } : {}),
    ...(num(r.concept_voice) !== undefined ? { conceptVoiceScore: num(r.concept_voice) } : {}),
    ...(anchor ? { conceptAnchor: anchor } : {}),
    ...(num(r.werk_voice) !== undefined ? { werkVoiceScore: num(r.werk_voice) } : {}),
    novelty, topNeighbour, curatedReference,
  };
}
