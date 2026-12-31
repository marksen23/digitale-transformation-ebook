/**
 * Admin-Teil „Eingang" (docs/eingang.md, Schritt 3): Einträge im privaten
 * Eingang bewerten, entscheiden und bei Freigabe ins öffentliche Repository
 * verschieben. Abgelehntes bleibt privat.
 */
import { type Router } from "express";
import { recordAdminAction } from "../../lib/adminActionLog.js";
import { type AutoCurateThresholds } from "../../lib/adminConfig.js";
import { describeError } from "../../lib/describeError.js";
import {
  deleteEingangFile, eingangTarget, listEingangFiles, toCandidate, updateEingangFile,
  type EingangCandidate, type EingangFile, type EingangTarget,
} from "../../lib/eingangStore.js";
import { appendToIndex } from "../../lib/indexUpdater.js";
import { invalidateResonanzRetrievalCache } from "../../lib/werkRetrieval.js";
import { rateLimiter } from "../../middleware/rateLimit.js";
import {
  applyPreScore, checkAdminToken, classifyForAutoCurate, getContentsByPath, judgeMarkdown, mutateFrontmatter,
  needsHumanDecision, writeOrDeleteFile, type SynthesizedVariants,
} from "./helpers.js";

type Outcome = { ok: true; note?: string } | { ok: false; error: string };

const idLine = (id: string) => new RegExp(`^id:\\s*${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m");

function addAudit(doc: import("yaml").Document.Parsed, events: Array<Record<string, unknown>>): void {
  const trail = doc.get("audit_trail") as { add?: (item: unknown) => void } | undefined;
  if (trail && typeof trail.add === "function") for (const e of events) trail.add(e);
  else doc.set("audit_trail", events);
}

/**
 * Freigabe: der Eintrag wandert samt Prüfpfad ins öffentliche Repository.
 *
 * Reihenfolge: erst öffentlich schreiben, dann im Eingang löschen. Scheitert
 * das Löschen, steht der Eintrag an beiden Orten; der nächste Aufruf findet ihn
 * öffentlich vor, schreibt nichts doppelt und löscht nur noch. Andersherum
 * ginge bei einem Fehler der Eintrag verloren.
 */
export async function promoteFromEingang(
  target: EingangTarget, file: EingangFile, cand: EingangCandidate, status: "approved" | "published", actor: string,
): Promise<Outcome> {
  const now = new Date().toISOString();
  let content: string;
  try {
    content = await mutateFrontmatter(file.content, doc => {
      const from = String(doc.get("status") ?? "raw");
      doc.set("status", status);
      addAudit(doc, [
        { event: "status-changed", ts: now, actor, from, to: status },
        { event: "moved-from-eingang", ts: now, actor },
      ]);
    });
  } catch (err) {
    return { ok: false, error: `Frontmatter: ${err instanceof Error ? err.message : err}` };
  }

  const existing = await getContentsByPath(file.path);
  if (existing && !idLine(cand.id).test(existing.content)) {
    return { ok: false, error: `Öffentlich liegt unter ${file.path} schon ein anderer Eintrag` };
  }
  if (!existing) {
    const written = await writeOrDeleteFile("update", file.path, "", content, `curate(${cand.id}): eingang → ${status} [${actor}]`);
    if (!written.ok) return { ok: false, error: `Öffentlich nicht geschrieben: ${written.error ?? "Schreibfehler"}` };
    // Sofort sichtbar; Embedding und Nähe-Werte trägt der Rebuild nach, den der Commit oben auslöst.
    await appendToIndex({
      id: cand.id, ts: cand.ts, endpoint: cand.endpoint, anchor: cand.anchor, nodeIds: cand.nodeIds,
      status, prompt: cand.prompt, response: cand.response, contextMeta: cand.contextMeta,
      ...(cand.nearDuplicates && cand.nearDuplicates.length > 0 ? { echoes_of: cand.nearDuplicates } : {}),
    });
    invalidateResonanzRetrievalCache();
  }

  const removed = await deleteEingangFile(target, file, `freigegeben: ${cand.id}`);
  if (!removed.ok) {
    return { ok: true, note: `öffentlich, aber noch im Eingang (${removed.error ?? "Löschen fehlgeschlagen"}); der nächste Lauf räumt auf` };
  }
  return existing ? { ok: true, note: "stand schon öffentlich, nur aus dem Eingang entfernt" } : { ok: true };
}

/** Ablehnung: der Eintrag bleibt im Eingang und wird nie öffentlich. */
export async function rejectInEingang(target: EingangTarget, file: EingangFile, cand: EingangCandidate, actor: string): Promise<Outcome> {
  const now = new Date().toISOString();
  const res = await updateEingangFile(target, file, c => mutateFrontmatter(c, doc => {
    const from = String(doc.get("status") ?? "raw");
    if (from === "rejected") return;
    doc.set("status", "rejected");
    addAudit(doc, [{ event: "status-changed", ts: now, actor, from, to: "rejected" }]);
  }), `curate(${cand.id}): rejected [${actor}]`);
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

async function guarded(id: string, step: string, run: () => Promise<Outcome>): Promise<Outcome> {
  try { return await run(); }
  catch (err) {
    const error = `${step} abgebrochen: ${describeError(err)}`;
    console.error(`[eingang] ${id}: ${error}`);
    return { ok: false, error };
  }
}

export interface EingangRunOptions {
  mode: "preview" | "apply"; cap: number; off: number;
  skipReject: boolean; scoreOnly: boolean; rescore: boolean;
  thresholds: AutoCurateThresholds; synthesized: SynthesizedVariants;
}

/** Derselbe Ablauf wie für den öffentlichen Pool, über die Einträge im Eingang. */
export async function runEingangAutoCurate(target: EingangTarget, opts: EingangRunOptions) {
  const listed = await listEingangFiles(target);
  const all = listed.files
    .map(file => ({ file, cand: toCandidate(file) }))
    .filter((x): x is { file: EingangFile; cand: EingangCandidate } => x.cand !== null);
  const pool = all.filter(x => x.cand.status === "raw" || x.cand.status === "pending")
    .sort((a, b) => b.cand.ts.localeCompare(a.cand.ts));
  const candidates = pool.slice(opts.off, opts.off + opts.cap);

  let scored = 0, rescored = 0;
  const scoreFailed: Array<{ id: string; error: string }> = [];
  if (opts.mode === "apply") {
    for (const x of candidates) {
      if (needsHumanDecision(x.cand)) continue;
      const stale = opts.rescore && x.cand.ai_score !== undefined;
      if (x.cand.ai_score !== undefined && !stale) continue;
      try {
        const verdict = await judgeMarkdown(x.file.content);
        if (!verdict.ok) { scoreFailed.push({ id: x.cand.id, error: verdict.error }); continue; }
        const written = await updateEingangFile(target, x.file, c => mutateFrontmatter(c, doc => applyPreScore(doc, verdict)), `pre-score(${x.cand.id}): ${verdict.score}/5`);
        if (!written.ok) { scoreFailed.push({ id: x.cand.id, error: written.error }); continue; }
        x.file = written.file;
        x.cand.ai_score = verdict.score; x.cand.ai_score_model = verdict.model;
        if (stale) rescored++; else scored++;
      } catch (err) {
        scoreFailed.push({ id: x.cand.id, error: `Pre-Score abgebrochen: ${describeError(err)}` });
      }
      await new Promise(r => setTimeout(r, 200));
    }
  }

  const classified = candidates.map(x => {
    const { decision, reason } = classifyForAutoCurate(x.cand, opts.thresholds, opts.synthesized);
    return {
      x, decision,
      row: {
        id: x.cand.id, decision, reason, prompt: x.cand.prompt.slice(0, 100),
        ai_score: x.cand.ai_score ?? null,
        corpusVoiceScore: x.cand.corpusVoiceScore ?? null,
        conceptVoiceScore: x.cand.conceptVoiceScore ?? null,
        werkVoiceScore: x.cand.werkVoiceScore ?? null,
        echoCount: x.cand.nearDuplicates?.length ?? 0,
        novelty: x.cand.novelty ?? false,
      },
    };
  });
  const rows = (d: string) => classified.filter(c => c.decision === d).map(c => c.row);

  const applied: Array<{ id: string; to: string; ok: boolean; note?: string; error?: string }> = [];
  if (opts.mode === "apply" && !opts.scoreOnly) {
    for (const c of classified) {
      if (c.decision === "approve") {
        const r = await guarded(c.x.cand.id, "Freigabe", () => promoteFromEingang(target, c.x.file, c.x.cand, "approved", "auto-curate"));
        applied.push({ id: c.x.cand.id, to: "approved", ok: r.ok, ...(r.ok ? (r.note ? { note: r.note } : {}) : { error: r.error }) });
      } else if (c.decision === "reject" && !opts.skipReject) {
        const r = await guarded(c.x.cand.id, "Ablehnung", () => rejectInEingang(target, c.x.file, c.x.cand, "auto-curate"));
        applied.push({ id: c.x.cand.id, to: "rejected", ok: r.ok, ...(r.ok ? {} : { error: r.error }) });
      }
    }
  }

  return {
    ...(listed.error ? { error: listed.error } : {}),
    poolSize: pool.length,
    candidateCount: candidates.length,
    counts: { approve: rows("approve").length, reject: rows("reject").length, review: rows("review").length },
    approve: rows("approve"), reject: rows("reject"), review: rows("review"),
    ...(opts.mode === "apply" ? { scored, rescored, scoreFailed, applied } : {}),
  };
}

export function mountEingang(router: Router): void {
  // Liste für den Betrieb: was im Eingang wartet, mit den Werten des Gates.
  router.get("/api/admin/eingang", async (req, res) => {
    if (!checkAdminToken(req)) return res.status(401).json({ error: "Nicht autorisiert" });
    const target = eingangTarget();
    if (!target) return res.json({ enabled: false, entries: [] });
    const listed = await listEingangFiles(target);
    if (listed.error) return res.status(502).json({ enabled: true, error: listed.error, entries: [] });
    const entries = listed.files.map(toCandidate).filter((c): c is EingangCandidate => c !== null)
      .sort((a, b) => b.ts.localeCompare(a.ts));
    return res.json({ enabled: true, count: entries.length, entries });
  });

  // Entscheidung von Hand: freigeben (verschiebt) oder ablehnen (bleibt privat).
  router.post("/api/admin/eingang/curate", rateLimiter("admin-eingang-curate", 120, 60 * 60_000), async (req, res) => {
    if (!checkAdminToken(req)) return res.status(401).json({ error: "Nicht autorisiert" });
    const target = eingangTarget();
    if (!target) return res.status(409).json({ error: "Der Eingang ist nicht eingeschaltet" });
    const { id, status } = req.body as { id?: string; status?: string };
    if (!id || (status !== "approved" && status !== "published" && status !== "rejected")) {
      return res.status(400).json({ error: 'id und status ("approved", "published" oder "rejected") erforderlich' });
    }
    const listed = await listEingangFiles(target);
    if (listed.error) return res.status(502).json({ error: listed.error });
    const hit = listed.files.map(file => ({ file, cand: toCandidate(file) })).find(x => x.cand?.id === id);
    if (!hit || !hit.cand) return res.status(404).json({ error: `Eintrag ${id} liegt nicht im Eingang` });
    const { file, cand } = hit;
    const result = await guarded(id, status === "rejected" ? "Ablehnung" : "Freigabe", () =>
      status === "rejected" ? rejectInEingang(target, file, cand, "admin") : promoteFromEingang(target, file, cand, status, "admin"));
    recordAdminAction({ type: "eingang-curate", actor: "admin", targetId: id, ok: result.ok, reason: result.ok ? undefined : result.error, payload: { status } });
    if (!result.ok) return res.status(502).json({ error: result.error });
    return res.json({ ok: true, id, status, ...(result.note ? { note: result.note } : {}) });
  });
}
