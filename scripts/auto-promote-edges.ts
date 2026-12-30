/**
 * auto-promote-edges.ts — dünner Aufrufer von /api/admin/auto-promote-edges
 * (Phase D). Die Regel steht im Server (`server/lib/autoPromoteEdges.ts`),
 * der Schalter in /admin/settings (AUTO_PROMOTE_EDGE_MAX, 0 = aus).
 *
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-promote-edges.ts           # Vorschau, ändert nichts
 *   ADMIN_TOKEN=… pnpm tsx scripts/auto-promote-edges.ts --apply   # erhebt, sofern eingeschaltet
 *
 * Env: ADMIN_TOKEN (Pflicht), API_BASE (optional).
 */
import { summarizeAutoPromote, type AutoPromoteResponse } from "./lib/auto-promote-utils.js";

const API_BASE = process.env.API_BASE ?? "https://digitale-transformation-ebook.onrender.com";
const MODE = process.argv.includes("--apply") ? "apply" : "preview";

async function main() {
  const token = process.env.ADMIN_TOKEN;
  if (!token) { console.error("[auto-promote] ADMIN_TOKEN fehlt — Abbruch."); process.exit(1); }
  console.log(`[auto-promote] mode=${MODE} · ${API_BASE}`);
  const r = await fetch(`${API_BASE}/api/admin/auto-promote-edges`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mode: MODE }),
  });
  // Erst Text, dann JSON: eine HTML-Fehlerseite soll im Log stehen.
  const body = await r.text();
  let data: (AutoPromoteResponse & { error?: string }) | null = null;
  try { data = JSON.parse(body) as AutoPromoteResponse & { error?: string }; } catch { /* kein JSON */ }
  if (!r.ok || !data || !Array.isArray(data.candidates)) {
    const plain = body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    console.error(`[auto-promote] HTTP ${r.status}: ${data?.error ?? (plain || "leerer Body")}`);
    process.exit(1);
  }
  const s = summarizeAutoPromote(data);
  const inActions = process.env.GITHUB_ACTIONS === "true";
  for (const l of s.lines) console.log(l);
  for (const n of s.notices) console.log(inActions ? `::notice::${n}` : `Hinweis: ${n}`);
  for (const e of s.errors) console.error(inActions ? `::error::${e}` : `Fehler: ${e}`);
  process.exit(s.exitCode);
}

main().catch(err => { console.error("[auto-promote] FAILED:", err instanceof Error ? err.stack : err); process.exit(1); });
