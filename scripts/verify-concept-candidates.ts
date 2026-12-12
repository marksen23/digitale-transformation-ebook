/**
 * verify-concept-candidates.ts — kalibriert die Begriffs-Kandidaten
 * (`resonanzen-concept-candidates.json`) aus den committeten Embeddings.
 * Rein messend, schreibt nichts außer Logzeilen.
 *
 * Es ruft `computeConceptCandidates` auf, **dieselbe** Funktion, die der Build
 * schreibt (`scripts/lib/concept-candidates-utils.ts`). Eine Messung, die den
 * Mechanismus nachbaut, misst irgendwann etwas anderes als das, was läuft —
 * genau dieses Muster (eine Regel, die die Stelle nicht erreicht, die sie
 * erfüllen soll) ist in diesem Repo mehrfach stillschweigend zugeschlagen:
 * `verify-concept-voice.mjs` lief in keinem Workflow, `minVorlaeufigkeit`
 * stand in keinem Prompt, der `auto-curate`-Gate-Step brach mit Exit 0 ab.
 *
 * Darum zeigt der Lauf auch den Unterschied zwischen dem, was committet ist,
 * und dem, was der nächste Build schreiben würde: ohne Gemini-Key lässt sich
 * der Index nicht neu bauen, die Rechnung aber schon.
 *
 * Drei Fragen:
 *
 * 1. **Diskriminiert die Distinktheits-Schwelle?** Begriffs-Embeddings fassen
 *    Label + kurze Beschreibung, die Einträge lange Q&A-Prosa — die Nähe
 *    zwischen beiden Domänen ist strukturell niedrig. Eine absolute Schwelle
 *    kann hier alles durchlassen, ohne dass es auffällt (0.10 ließ am
 *    12.12.2026 100 % durch). Darum die Verteilung statt eines Urteils.
 * 2. **Sind die Vorschläge neue Begriffe?** Nennt ein Label einen bestehenden
 *    Begriff, gehört das Cluster unter `gravitation`, nicht unter `candidates`.
 * 3. **Sind die Labels nomenartig?** Gemessen am Anteil der Vorkommen, die in
 *    Satzmitte großgeschrieben sind — das Signal, das Deutsch gratis liefert.
 *
 * Lauf: pnpm verify:concept-candidates
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NODES, PRINZIP_GROUPS } from "../client/src/data/conceptGraph.js";
import {
  canonWordMap, computeConceptCandidates, thresholdsFromEnv, wordStats,
  type CandidateEntry, type ConceptCandidate,
} from "./lib/concept-candidates-utils.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = <T>(p: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf-8")) as T;

const concepts = read<{ embeddings: Record<string, number[]> }>("client/public/concepts-embeddings.json").embeddings;
const entryEmb = read<{ embeddings: Record<string, number[]> }>("client/public/resonanzen-embeddings.json").embeddings;
const index = read<{ entries: Array<{ id: string; status: string; prompt: string; response: string }> }>(
  "client/public/resonanzen-index.json",
);
const candPath = "client/public/resonanzen-concept-candidates.json";
const committed: { candidates?: Array<{ suggestedLabel: string }>; gravitation?: unknown[] } =
  fs.existsSync(path.join(ROOT, candPath)) ? read(candPath) : {};

let dynamic: Array<{ id: string; label?: string; fullLabel?: string }> = [];
try { dynamic = read<{ nodes?: typeof dynamic }>("client/public/concept-nodes.json").nodes ?? []; } catch { /* noch keine */ }

const canon = canonWordMap([
  ...NODES.map(n => ({ id: n.id, label: n.label, fullLabel: n.fullLabel })),
  ...PRINZIP_GROUPS.map(g => ({ id: g.id, label: g.label })),
  ...dynamic,
]);

const conceptIds = Object.keys(concepts);
const curated: CandidateEntry[] = index.entries
  .filter(e => (e.status === "approved" || e.status === "published") && entryEmb[e.id])
  .map(e => ({ id: e.id, prompt: e.prompt ?? "", response: e.response ?? "", vector: entryEmb[e.id] }));

const thresholds = thresholdsFromEnv(process.env);
const result = computeConceptCandidates({
  entries: curated,
  conceptIds,
  conceptVecs: conceptIds.map(id => concepts[id]),
  canon,
  thresholds,
});
const { stats, applied } = result;

// ─── 1. Verteilung der Distinktheit ────────────────────────────────────────

console.log(`Begriffe: ${conceptIds.length} (davon ${dynamic.length} erhoben) · kuratierte Einträge mit Embedding: ${stats.curated}`);
console.log(`\n1. Distinktheit (1 − maxCosine zu allen Begriffen), kuratierte Einträge:`);
const d = stats.distinctness;
console.log(`   min ${d.min} · p25 ${d.p25} · median ${d.median} · p75 ${d.p75} · p95 ${d.p95} · max ${d.max}`);
const share = stats.curated ? stats.uncovered / stats.curated : 0;
console.log(
  `   Schwelle ${applied.distinctMinApplied}` +
  `${applied.distinctFromQuantile ? ` (Quantil ${applied.distinctQ})` : " (absolut gesetzt)"}` +
  ` behält ${stats.uncovered}/${stats.curated} = ${(share * 100).toFixed(1)} %`,
);
if (share > 0.99) {
  console.log(`   ⚠ Der Vorfilter ist praktisch ein No-Op: er lässt ${(share * 100).toFixed(1)} % durch.`);
  console.log(`     Eine Schwelle, die nie greift, sieht aus wie ein Schutzwall und ist keiner.`);
}

// ─── 2. Vorschläge, Gravitation, ohne Label ────────────────────────────────

const collisions = result.candidates.filter(c => canon.has(c.suggestedLabel));
const seen = new Set<string>();
const duplicates = result.candidates.filter(c => (seen.has(c.suggestedLabel) ? true : (seen.add(c.suggestedLabel), false)));

console.log(`\n2. Was die Rechnung ergibt (${stats.clusters} Cluster über der Evidenz-Schwelle):`);
console.log(`   ${stats.candidatesCount} Vorschläge (mögliche neue Begriffe)`);
console.log(`   ${stats.gravitationCount} Gravitation (Label ist ein bestehender Begriff)`);
console.log(`   ${stats.ohneLabel} ohne Label — davon ${stats.keinNomen} kein Nomen, ${stats.keineKeywords} ohne Keywords`);
console.log(`   Kanon-Kollisionen in den Vorschlägen: ${collisions.length}${collisions.length ? ` — ${collisions.map(c => c.suggestedLabel).join(", ")}` : " (0, wie gewollt)"}`);
console.log(`   Duplikate: ${duplicates.length}${duplicates.length ? ` — ${[...new Set(duplicates.map(c => c.suggestedLabel))].join(", ")}` : " (0)"}`);

const show = (label: string, list: ConceptCandidate[]) => {
  if (!list.length) return;
  console.log(`\n   ${label}`);
  for (const c of list.slice(0, 12)) {
    const nach = c.belongsTo ? ` → ${c.belongsTo}` : ` (nah: ${c.nearestConcept})`;
    const gesch = c.siblingClusters ? ` +${c.siblingClusters} Geschwister` : "";
    console.log(`     ${String(c.evidence).padStart(3)} Einträge · dist ${c.distinctness} · Nomen ${(c.nounShare * 100).toFixed(0)} % · „${c.suggestedLabel}"${nach}${gesch}`);
  }
};
show("Vorschläge:", result.candidates);
show("Gravitation:", result.gravitation);

// Vergleich mit dem, was committet ist — der Build läuft nur in CI mit Key.
const committedLabels = (committed.candidates ?? []).map(c => c.suggestedLabel);
if (committedLabels.length) {
  const neu = result.candidates.map(c => c.suggestedLabel);
  const entfallen = committedLabels.filter(l => !neu.includes(l));
  console.log(`\n   Committet stehen ${committedLabels.length} Vorschläge, ${(committed.gravitation ?? []).length} Gravitation.`);
  console.log(`   Entfiele mit dieser Rechnung: ${entfallen.length}${entfallen.length ? ` — ${[...new Set(entfallen)].join(", ")}` : ""}`);
}

// ─── 3. Nomen-Anteil der Labels ────────────────────────────────────────────

const stats3 = wordStats(curated.flatMap(e => [e.prompt, e.response]));
const rows = [...result.candidates, ...result.gravitation]
  .map(c => ({ label: c.suggestedLabel, s: stats3.get(c.suggestedLabel), canon: canon.get(c.suggestedLabel) }))
  .sort((a, b) => (a.s?.nounShare ?? 0) - (b.s?.nounShare ?? 0));
console.log(`\n3. Nomen-Anteil der Labels (Vorkommen, die in Satzmitte großgeschrieben sind):`);
for (const r of rows) {
  const noun = r.s ? `${(r.s.nounShare * 100).toFixed(0).padStart(3)} %` : "   –";
  const df = r.s ? `df ${(r.s.docFrequency * 100).toFixed(1).padStart(5)} %` : "";
  console.log(`   ${noun}  ${df}  ${r.label}${r.canon ? ` ← Kanon (${r.canon})` : ""}`);
}
const nichtNomen = rows.filter(r => (r.s?.nounShare ?? 0) < thresholds.nounShareMin && !r.canon);
console.log(`\n   Labels unter ${(thresholds.nounShareMin * 100).toFixed(0)} % Nomen-Anteil und nicht im Kanon: ${nichtNomen.length}${nichtNomen.length ? ` — ${nichtNomen.map(r => r.label).join(", ")}` : " (0)"}`);

// ─── Signal in Actions (advisory, nie rot) ─────────────────────────────────

const teile: string[] = [];
if (share > 0.99) teile.push(`Schwelle ${applied.distinctMinApplied} laesst ${(share * 100).toFixed(1)} % durch (No-Op)`);
if (collisions.length) teile.push(`${collisions.length} Vorschlaege nennen bestehende Begriffe`);
if (duplicates.length) teile.push(`${duplicates.length} Duplikate`);
if (nichtNomen.length) teile.push(`${nichtNomen.length} Labels sind keine Nomen`);
if (process.env.GITHUB_ACTIONS && teile.length) {
  console.log(`::notice title=Begriffs-Kandidaten kalibrieren::${teile.join(" · ")}. Siehe docs/begriffs-reifung.md.`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
    `### Begriffs-Kandidaten`,
    ``,
    `kuratiert **${stats.curated}** · Vorschläge **${stats.candidatesCount}** · Gravitation **${stats.gravitationCount}** · ohne Label **${stats.ohneLabel}**`,
    ``,
    `Distinktheit: median **${d.median}**, p75 **${d.p75}** · Schwelle \`${applied.distinctMinApplied}\` behält **${(share * 100).toFixed(1)} %**`,
    ``,
    teile.length ? `Befund: ${teile.join(" · ")}` : `Kein Befund.`,
    ``,
  ].join("\n") + "\n");
}
