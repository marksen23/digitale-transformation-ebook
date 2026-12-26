/**
 * verify-concept-gravitation.ts — misst den Gravitations-Verlauf
 * (`pnpm verify:concept-gravitation`). Rein lesend: schreibt nichts, auch
 * nicht die Datei, über die es berichtet.
 *
 * Zwei Fragen:
 *   1. Was würde der nächste Rebuild als heutigen Punkt schreiben?
 *   2. Was sagt der Verlauf, den es schon gibt — wie viele Punkte, über
 *      welchen Zeitraum, und was hat sich zwischen dem ersten und dem letzten
 *      bewegt?
 *
 * Es ruft `computeGravitationSnapshot` und `loadGravitationContext` auf, also
 * dieselben Funktionen wie der Build. Das ist der Punkt: eine Messung, die den
 * Mechanismus nachbaut, misst irgendwann etwas anderes als das, was läuft
 * (Fallstrick #19).
 *
 * Läuft advisory im `validate-corpus`-Rebuild und meldet per `::notice::`,
 * wenn der Verlauf noch zu kurz ist, um etwas zu tragen.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NODES, EDGES, LEITMOTIV_EDGES, PRINZIP_GROUPS } from "../client/src/data/conceptGraph.js";
import {
  computeGravitationSnapshot, emptyHistory, loadGravitationContext, parseHistory,
  type GravitationHistory, type GravitationSnapshot,
} from "./lib/concept-gravitation-utils.js";
import {
  computeEdgeRipeness, ripenessThresholdsFromEnv, type RipenessEntry,
} from "./lib/concept-ripeness-utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUB = path.join(ROOT, "client/public");
const GRAVITATION = path.join(PUB, "concept-gravitation.json");
const INDEX = path.join(PUB, "resonanzen-index.json");

const notices: string[] = [];
function notice(msg: string): void {
  notices.push(msg);
  if (process.env.GITHUB_ACTIONS) console.log(`::notice::Gravitations-Verlauf: ${msg}`);
}

function main(): void {
  if (!fs.existsSync(INDEX)) {
    console.error(`[verify-concept-gravitation] ${path.relative(ROOT, INDEX)} fehlt — nichts zu messen.`);
    process.exit(1);
  }
  const index = JSON.parse(fs.readFileSync(INDEX, "utf-8")) as {
    entries?: RipenessEntry[];
  };
  const entries = index.entries ?? [];
  const minCo = parseInt(process.env.GRAVITATION_MIN_CO ?? "2", 10);

  const ctx = loadGravitationContext({
    nodes: NODES, prinzipGroups: PRINZIP_GROUPS, edges: [...EDGES, ...LEITMOTIV_EDGES],
    dynamicNodesFile: path.join(PUB, "concept-nodes.json"),
    promotedEdgesFile: path.join(PUB, "concept-edges.json"),
    readFile: f => (fs.existsSync(f) ? fs.readFileSync(f, "utf-8") : null),
  });

  const snapshot = computeGravitationSnapshot({
    entries, knownNodeIds: ctx.knownNodeIds,
    canonicalPairs: ctx.canonicalPairs, promotedPairs: ctx.promotedPairs,
    date: new Date().toISOString().slice(0, 10), minCo,
  });

  console.log("── Netz ─────────────────────────────────────────────");
  const rohSumme = ctx.sources.staticNodes + ctx.sources.prinzipGroups + ctx.sources.dynamicNodes;
  const doppelt = rohSumme - ctx.knownNodeIds.size;
  console.log(`  Begriffe       ${ctx.knownNodeIds.size} eindeutig — ${ctx.sources.staticNodes} Knoten, ` +
    `${ctx.sources.prinzipGroups} Prinzip-Gruppen, ${ctx.sources.dynamicNodes} erhoben` +
    (doppelt > 0 ? `  ·  ${doppelt} ID doppelt vergeben (eine Gruppe heißt wie ein Knoten)` : ""));
  console.log(`  Verbindungen   ${ctx.sources.canonicalEdges} kanonisch, ${ctx.sources.promotedEdges} erhoben`);

  const touched = Object.entries(snapshot.nodes).sort((a, b) => b[1] - a[1]);
  const emerging = Object.entries(snapshot.emerging).sort((a, b) => b[1] - a[1]);
  console.log("\n── Punkt, den der nächste Rebuild schreiben würde ────");
  console.log(`  Datum          ${snapshot.date} (UTC)`);
  console.log(`  Basis          ${snapshot.curated} kuratiert von ${snapshot.total} Einträgen`);
  console.log(`  Berührt        ${touched.length} von ${snapshot.knownNodes} Begriffen` +
    (touched.length < snapshot.knownNodes ? `  ·  ${snapshot.knownNodes - touched.length} unberührt` : ""));
  console.log(`  Werdend        ${emerging.length} Verbindungen (minCo=${minCo})`);
  console.log(`  Stärkste       ${touched.slice(0, 8).map(([id, n]) => `${id} ${n}`).join(" · ") || "—"}`);
  console.log(`  Werdend top    ${emerging.slice(0, 8).map(([k, n]) => `${k.replace("|", "—")} ${n}`).join(" · ") || "—"}`);

  let history: GravitationHistory = emptyHistory(minCo);
  if (fs.existsSync(GRAVITATION)) {
    const parsed = parseHistory(fs.readFileSync(GRAVITATION, "utf-8"));
    if (!parsed) {
      notice(`${path.basename(GRAVITATION)} ist unlesbar — der Rebuild würde nichts schreiben.`);
      console.log("\n── Verlauf ───────────────────────────────────────────");
      console.log("  UNLESBAR — bitte ansehen. Der Verlauf ist die einzige Korpus-Datei,");
      console.log("  die kein Rebuild zurückholt.");
      return;
    }
    history = parsed;
  }

  console.log("\n── Verlauf ───────────────────────────────────────────");
  const pts = history.snapshots;
  if (pts.length === 0) {
    console.log("  leer — der nächste Rebuild legt den ersten Punkt an.");
    notice("noch kein Punkt vorhanden; ein Verlauf mit null oder einem Punkt trägt nichts.");
  } else {
    const first = pts[0];
    const last = pts[pts.length - 1];
    console.log(`  Punkte         ${pts.length} · ${first.date} … ${last.date}`);
    console.log(`  Kuratiert      ${first.curated} → ${last.curated}`);
    console.log(`  Werdend        ${Object.keys(first.emerging).length} → ${Object.keys(last.emerging).length}`);
    if (pts.length < 3) {
      notice(`nur ${pts.length} Punkt${pts.length === 1 ? "" : "e"} — Phase B (Reifegrade) braucht eine Reihe, nicht einen Stand.`);
    }
    const dauerhaft = Object.keys(last.emerging).filter(k => pts.every(p => k in p.emerging));
    if (pts.length >= 2) {
      console.log(`  durchgehend    ${dauerhaft.length} werdende Verbindungen stehen in JEDEM Punkt`);
    }
  }

  // ── Reifegrade (Phase B) ─────────────────────────────────────────────
  // Dieselbe Funktion, die der Build schreibt. Die Verteilungen hier sind die
  // Grundlage, auf der die Schwellen gesetzt sind — nicht umgekehrt.
  const thresholds = ripenessThresholdsFromEnv(process.env);
  const ripe = computeEdgeRipeness({
    history: history.snapshots.length > 0 ? history : { ...history, snapshots: [snapshot] },
    entries, knownNodeIds: ctx.knownNodeIds, thresholds,
  });
  console.log("\n── Reifegrade der werdenden Verbindungen ─────────────");
  console.log(`  Schwellen      degree≥${thresholds.degreeMin} · spread≥${thresholds.spreadMin} · ` +
    `endpointSpread≥${thresholds.endpointSpreadMin} · persistence≥${thresholds.persistenceMin} · ` +
    `evidence≥${thresholds.evidenceMin} · lift≥${thresholds.liftMin}`);
  console.log(`  Reif           ${ripe.stats.ripe} von ${ripe.stats.pairs}`);
  console.log(`  Gelegenheiten  ${ripe.stats.occasions} aus ${ripe.stats.curated} kuratierten Einträgen`);
  console.log(`  Median         degree ${ripe.stats.medianDegree} · spread ${ripe.stats.medianSpread} · lift ${ripe.stats.medianLift}`);
  console.log(`  Maximum        degree ${ripe.stats.maxDegree} · persistence ${ripe.stats.maxPersistence}`);
  const quant = (vals: number[], q: number) => {
    if (vals.length === 0) return 0;
    const s2 = vals.slice().sort((a, b) => a - b);
    return s2[Math.min(s2.length - 1, Math.floor(q * (s2.length - 1)))];
  };
  for (const [name, vals] of [
    ["degree", ripe.edges.map(e => e.degree)],
    ["spread", ripe.edges.map(e => e.spread)],
    ["lift", ripe.edges.map(e => e.lift)],
    ["endpointSpread", ripe.edges.map(e => e.endpointSpread)],
  ] as Array<[string, number[]]>) {
    console.log(`  ${name.padEnd(14)} min ${quant(vals, 0)} · p25 ${quant(vals, 0.25)} · med ${quant(vals, 0.5)} · p75 ${quant(vals, 0.75)} · max ${quant(vals, 1)}`);
  }
  console.log("\n  Die acht stärksten (ohne persistence, die braucht Zeit):");
  for (const e of ripe.edges.slice().sort((x, y) => y.degree - x.degree || y.lift - x.lift).slice(0, 8)) {
    console.log(`    ${`${e.a} ↔ ${e.b}`.padEnd(42)} ev ${String(e.evidence).padStart(2)} (${e.entries} Einträge) · deg ${String(e.degree).padStart(2)} · ` +
      `spread ${e.spread.toFixed(2)} · eps ${e.endpointSpread.toFixed(2)} · lift ${e.lift.toFixed(1)} · ` +
      (e.ripe ? "REIF" : `fehlt: ${e.missing.join(", ")}`));
  }
  const wouldBeRipeWithoutPersistence = ripe.edges.filter(
    e => e.missing.every(m => m.startsWith("persistence"))).length;
  console.log(`\n  Ohne die persistence-Bedingung wären ${wouldBeRipeWithoutPersistence} reif.`);
  if (ripe.stats.points < thresholds.persistenceMin) {
    notice(`der Verlauf hat ${ripe.stats.points} Punkt(e), persistence≥${thresholds.persistenceMin} ist ` +
      `damit für keine Verbindung erfüllbar — die Reifegrade sind noch kein Urteil.`);
  }

  // ── Erhobene Kanten ──────────────────────────────────────────────────
  // Halten sie dieselben Maße aus? Sie stehen nicht mehr im Verlauf (dort nur
  // werdende), deshalb ein künstlicher Punkt — und `persistence` bleibt außen
  // vor. Auskunft, kein Urteil: erhoben hat ein Mensch.
  if (ctx.promotedPairs.size > 0) {
    const promoted = computeEdgeRipeness({
      history: { ...emptyHistory(minCo), snapshots: [{ ...snapshot, emerging: Object.fromEntries(Array.from(ctx.promotedPairs, k => [k, 0])) }] },
      entries, knownNodeIds: ctx.knownNodeIds, thresholds: { ...thresholds, persistenceMin: 0 },
    });
    console.log("\n── Erhobene Kanten, mit demselben Maß gemessen ───────");
    for (const e of promoted.edges) {
      console.log(`    ${`${e.a} ↔ ${e.b}`.padEnd(42)} ev ${String(e.evidence).padStart(2)} (${e.entries} Einträge) · deg ${String(e.degree).padStart(2)} · ` +
        (e.ripe ? "trägt" : `fehlt: ${e.missing.join(", ")}`));
    }
  }

  if (notices.length === 0) console.log("\nKeine Auffälligkeiten.");
  else console.log(`\n${notices.length} Hinweis(e) — siehe ::notice:: oben.`);

  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile && notices.length > 0) {
    const md = [
      "### Gravitations-Verlauf", "",
      ...notices.map(n => `- ${n}`), "",
    ].join("\n");
    try { fs.appendFileSync(summaryFile, md); } catch { /* fail-soft */ }
  }
}

main();

export type { GravitationSnapshot };
