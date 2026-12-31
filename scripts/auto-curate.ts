/**
 * auto-curate.ts — CLI-Wrapper um /api/admin/auto-curate.
 *
 * Skaliert den `raw → approved/rejected`-Schritt sicher: das Gate ist
 * server-autoritativ (ai_score + corpusVoiceScore + conceptVoiceScore +
 * werkVoiceScore, Schwellen via AUTO_CURATE_*-ENV). Dieses Skript ist nur der
 * bequeme Terminal-Zugang — identische Logik wie das /admin-Panel.
 *
 * SICHER per Default: `preview` ist read-only (zeigt die Klassifikation, ändert
 * nichts). Mutiert NUR mit `--apply` — dann werden fehlende ai_scores zuerst per
 * Claude nachbewertet, danach approve/reject gesetzt (audit_trail actor
 * "auto-curate"). BEIDE Modi brauchen ADMIN_TOKEN (Endpoint ist token-gated).
 *
 * Aufrufe:
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts                  # preview (read-only), limit 50
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts --limit 200      # preview, mehr Kandidaten
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts --apply --limit 25
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts --apply --no-reject  # NUR approves anwenden
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts --apply --rescore --limit 10  # Alt-Scores neu bewerten
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts --apply --score-only --rescore --limit 25  # nur bewerten, Verteilung sehen
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-curate.ts --apply --score-only --limit 20 --offset 40  # Pool-Fenster 40–60
 *
 * --offset N / --limit M: fenstern den raw/pending-Pool (Fenster N…N+M), damit
 * lange Pools in mehreren kurzen Requests durchgearbeitet werden — vermeidet
 * Render-Timeouts bei vielen langsamen Thinking-Modell-Calls.
 *
 * --score-only: bewertet (schreibt ai_scores) + zeigt die Klassifikation/
 * Verteilung, ändert aber KEINEN Status — gefahrloses Beobachten der Richter-
 * Verteilung vor dem bewussten Apply.
 *
 * --no-reject (approve-only): wendet beim Apply nur Freigaben an; die
 * Reject-Klassifikation bleibt sichtbar, aber Borderline-Einträge (z. B.
 * werknah, aber ai_score niedrig) bleiben `raw` für die manuelle Sichtung.
 *
 * --rescore: bewertet beim Apply zusätzlich Einträge neu, deren ai_score von
 * einem ANDEREN Richter stammt (Skalen-Kohärenz — z.B. alte claude-sonnet-4-5-
 * Scores unter dem aktuellen gemini-2.5-pro neu bewerten). Ohne Flag bleiben
 * bewertete Einträge unangetastet.
 *
 * Env:
 *   ADMIN_TOKEN  (Pflicht) — der Admin-Bearer-Token
 *   API_BASE     (optional) — Default https://digitale-transformation-ebook.onrender.com
 */
const API_BASE = process.env.API_BASE ?? "https://digitale-transformation-ebook.onrender.com";
const APPLY = process.argv.includes("--apply");
const NO_REJECT = process.argv.includes("--no-reject");
const RESCORE = process.argv.includes("--rescore");
// --score-only: bewertet (schreibt ai_scores), ändert aber KEINEN Status —
// zum gefahrlosen Beobachten der Richter-Verteilung vor dem bewussten Apply.
const SCORE_ONLY = process.argv.includes("--score-only");

function argNum(flag: string, fallback: number): number {
  const i = process.argv.indexOf(flag);
  if (i >= 0 && process.argv[i + 1]) { const n = parseInt(process.argv[i + 1], 10); if (!Number.isNaN(n)) return n; }
  const eq = process.argv.find(a => a.startsWith(`${flag}=`));
  if (eq) { const n = parseInt(eq.split("=")[1], 10); if (!Number.isNaN(n)) return n; }
  return fallback;
}
const LIMIT = Math.min(Math.max(1, argNum("--limit", 50)), 200);
const OFFSET = Math.max(0, argNum("--offset", 0));

interface ClassifiedEntry {
  id: string; decision: string; reason: string; prompt: string;
  ai_score: number | null; corpusVoiceScore: number | null;
  conceptVoiceScore: number | null; werkVoiceScore: number | null;
}
interface AutoCurateResponse {
  mode: string;
  poolSize?: number;
  offset?: number;
  candidateCount: number;
  counts: { approve: number; reject: number; review: number };
  unscored: number;
  scored: number;
  rescored?: number;
  scoreFailed?: Array<{ id: string; error: string }>;
  judgeModel?: string;
  approve: ClassifiedEntry[]; reject: ClassifiedEntry[]; review: ClassifiedEntry[];
  applied?: Array<{ id: string; to: string; ok: boolean; unchanged?: boolean; error?: string }>;
  eingang?: {
    error?: string; poolSize: number; counts: { approve: number; reject: number; review: number };
    scored?: number; scoreFailed?: Array<{ id: string; error: string }>;
    applied?: Array<{ id: string; to: string; ok: boolean; note?: string; error?: string }>;
  };
  skipReject?: boolean;
  scoreOnly?: boolean;
}

const fmt = (n: number | null) => (typeof n === "number" ? n.toFixed(2) : "–");
function sample(label: string, arr: ClassifiedEntry[]): void {
  if (!arr?.length) return;
  console.log(`  ${label} (${arr.length}):`);
  for (const c of arr.slice(0, 8)) {
    console.log(`    ${c.id}  ai:${c.ai_score ?? "–"} cv:${fmt(c.corpusVoiceScore)} cn:${fmt(c.conceptVoiceScore)} wv:${fmt(c.werkVoiceScore)}  — ${c.reason}`);
  }
  if (arr.length > 8) console.log(`    … +${arr.length - 8} weitere`);
}

async function main() {
  const token = process.env.ADMIN_TOKEN;
  if (!token) { console.error("[auto-curate] ADMIN_TOKEN fehlt — Abbruch."); process.exit(1); }
  const mode = APPLY ? "apply" : "preview";

  const tags = [APPLY && SCORE_ONLY ? "score-only" : null, APPLY && NO_REJECT && !SCORE_ONLY ? "approve-only" : null, APPLY && RESCORE ? "rescore-stale" : null].filter(Boolean);
  console.log(`[auto-curate] mode=${mode} · limit=${LIMIT}${tags.length ? " · " + tags.join(" · ") : ""} · ${API_BASE}`);
  const r = await fetch(`${API_BASE}/api/admin/auto-curate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mode, limit: LIMIT, offset: OFFSET, ...(NO_REJECT ? { skipReject: true } : {}), ...(RESCORE ? { rescore: true } : {}), ...(SCORE_ONLY ? { scoreOnly: true } : {}) }),
  });
  // Erst Text, dann JSON: eine HTML-Fehlerseite (Express, Render-Proxy) soll
  // im Log stehen und nicht als „{}" verschwinden.
  const body = await r.text();
  let data: (AutoCurateResponse & { error?: string }) | null = null;
  try { data = JSON.parse(body) as AutoCurateResponse & { error?: string }; } catch { /* kein JSON */ }
  if (!r.ok || !data) {
    const plain = body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    const detail = data?.error ?? `keine JSON-Fehlermeldung (${r.headers.get("content-type") ?? "ohne Content-Type"}): ${plain || "leerer Body"}`;
    console.error(`[auto-curate] HTTP ${r.status}: ${detail}`);
    process.exit(1);
  }

  const window = data.poolSize != null ? ` [Fenster ${data.offset ?? 0}–${(data.offset ?? 0) + data.candidateCount} von ${data.poolSize}]` : "";
  console.log(
    `[auto-curate] ${data.candidateCount} Kandidaten${window} · ` +
    `approve ${data.counts.approve} · reject ${data.counts.reject} · review ${data.counts.review}`,
  );
  // Score-Histogramm über ALLE klassifizierten — zeigt die Richter-Trennschärfe
  // (z.B. ob gemini-pro pauschal 5 vergibt oder differenziert).
  {
    const all = [...data.approve, ...data.reject, ...data.review];
    const hist: Record<string, number> = { "5": 0, "4": 0, "3": 0, "2": 0, "1": 0, "—": 0 };
    for (const c of all) hist[c.ai_score == null ? "—" : String(c.ai_score)]++;
    console.log(`[auto-curate] ai_score-Verteilung: 5:${hist["5"]} 4:${hist["4"]} 3:${hist["3"]} 2:${hist["2"]} 1:${hist["1"]} · ohne:${hist["—"]}`);
  }
  if (mode === "preview" && data.unscored > 0) {
    console.log(`[auto-curate] ${data.unscored} ohne ai_score → bei --apply werden sie zuerst pre-gescored (${data.judgeModel ?? "LLM"}) und dann erst entschieden.`);
  }
  sample("approve", data.approve);
  sample("reject", data.reject);

  if (mode === "apply") {
    const ok = (data.applied ?? []).filter(a => a.ok).length;
    const fail = (data.applied ?? []).length - ok;
    const unchanged = (data.applied ?? []).filter(a => a.ok && a.unchanged).length;
    if (unchanged > 0) console.log(`[auto-curate] ${unchanged} davon standen schon im Zielstatus: nichts geschrieben, nur der Index nachgezogen. Der Index war veraltet.`);
    console.log(`\n[auto-curate] FERTIG — ${ok} angewandt, ${fail} fehlgeschlagen (${data.scored} frisch bewertet${data.rescored ? `, ${data.rescored} neu bewertet [${data.judgeModel}]` : ""}).`);
    if (data.scoreOnly) console.log(`[auto-curate] score-only: NUR bewertet, KEIN Status geändert. ${data.counts.approve} würden bei echtem --apply approved. Verteilung oben prüfen, dann bewusst applyen.`);
    else if (data.skipReject) console.log(`[auto-curate] approve-only: ${data.counts.reject} Rejects NICHT angewandt — bleiben raw für manuelle Sichtung.`);
    const scoreFailed = data.scoreFailed ?? [];
    if (scoreFailed.length > 0) {
      console.log(`[auto-curate] ${scoreFailed.length} Pre-Scores fehlgeschlagen:`, scoreFailed.slice(0, 5));
    }
    if (fail > 0) {
      console.log("[auto-curate] Fehler:", (data.applied ?? []).filter(a => !a.ok).slice(0, 5));
    }
    // Eingang (docs/eingang.md): nur vorhanden, wenn der Server ihn eingeschaltet hat.
    const eingang = data.eingang;
    let eingangFail = 0;
    if (eingang) {
      const eApplied = eingang.applied ?? [];
      const eScoreFailed = eingang.scoreFailed ?? [];
      eingangFail = eApplied.filter(a => !a.ok).length + eScoreFailed.length + (eingang.error ? 1 : 0);
      console.log(`[auto-curate] Eingang: ${eingang.poolSize} wartend · approve ${eingang.counts.approve} · reject ${eingang.counts.reject} · review ${eingang.counts.review} · ${eApplied.filter(a => a.ok).length} angewandt, ${eApplied.filter(a => !a.ok).length} fehlgeschlagen (${eingang.scored ?? 0} frisch bewertet).`);
      if (eingang.error) console.log(`[auto-curate] Eingang nicht lesbar: ${eingang.error}`);
      for (const a of eApplied.filter(x => x.note)) console.log(`[auto-curate] Eingang ${a.id}: ${a.note}`);
      if (eScoreFailed.length > 0) console.log("[auto-curate] Eingang, Pre-Scores fehlgeschlagen:", eScoreFailed.slice(0, 5));
      if (eApplied.some(a => !a.ok)) console.log("[auto-curate] Eingang, Fehler:", eApplied.filter(a => !a.ok).slice(0, 5));
    }
    if (fail > 0 || scoreFailed.length > 0 || eingangFail > 0) process.exit(1);
  } else {
    console.log("\n[auto-curate] PREVIEW — nichts geändert. Mit `--apply` (und ADMIN_TOKEN) ausführen.");
  }
}

main().catch(err => { console.error("[auto-curate] FAILED:", err instanceof Error ? err.stack : err); process.exit(1); });

// Modul-Marker: ohne ein einziges import/export behandelt TypeScript diese
// Datei als globales Skript, und ihre Top-Level-Konstanten kollidieren mit
// denen der anderen CLI-Skripte (API_BASE, APPLY). Kein Laufzeit-Effekt.
export {};
