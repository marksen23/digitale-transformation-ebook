/**
 * auto-promote-utils.ts — was der Lauf über die Antwort von
 * `/api/admin/auto-promote-edges` sagt und ob er rot wird. Rein, ohne IO.
 *
 * Rot wird der Lauf, wenn der Automat eingeschaltet ist und nicht arbeiten
 * konnte: eine Erhebung scheiterte, oder die Reifegrade sind nicht lesbar,
 * alt oder noch in der alten Zählung. Ein grüner Lauf, der nichts tun konnte,
 * wäre der stille Zustand aus CLAUDE.md #14.
 */
export interface AutoPromotePair { a: string; b: string }
export interface AutoPromoteResponse {
  mode: string;
  enabled: boolean;
  max: number;
  blocked: string | null;
  generatedAt: string | null;
  ripe: number;
  candidates: Array<AutoPromotePair & { evidence: number; lift: number; persistence: number }>;
  selected: AutoPromotePair[];
  skipped: Array<AutoPromotePair & { reason: string }>;
  applied?: Array<AutoPromotePair & { ok: boolean; already?: boolean; error?: string }>;
}

export interface AutoPromoteSummary {
  lines: string[];
  notices: string[];
  errors: string[];
  exitCode: 0 | 1;
}

const paar = (p: AutoPromotePair) => `${p.a} ↔ ${p.b}`;

export function summarizeAutoPromote(d: AutoPromoteResponse): AutoPromoteSummary {
  const lines: string[] = [], notices: string[] = [], errors: string[] = [];
  const stand = d.generatedAt ? `Stand ${d.generatedAt.slice(0, 16).replace("T", " ")} UTC` : "Stand unbekannt";
  lines.push(`Reifegrade: ${d.ripe} reif, ${d.candidates.length} davon noch nicht entschieden (${stand}).`);
  for (const c of d.candidates) {
    lines.push(`  bereit: ${paar(c)} — ${c.evidence} Gelegenheiten, Lift ${c.lift}, ${c.persistence} Tagespunkte`);
  }
  for (const s of d.skipped) lines.push(`  übergangen: ${paar(s)} — ${s.reason}`);

  if (!d.enabled) {
    lines.push("Der Automat ist ausgeschaltet (AUTO_PROMOTE_EDGE_MAX = 0). Nichts geändert.");
    if (d.candidates.length > 0) {
      notices.push(`Reife Verbindung wartet: ${d.candidates.map(paar).join(", ")}. Erheben unter /admin/health, oder den Automaten unter /admin/settings einschalten.`);
    }
    return { lines, notices, errors, exitCode: 0 };
  }

  if (d.blocked) {
    errors.push(`Der Automat ist eingeschaltet, darf aber nicht erheben: ${d.blocked}. Läuft der Rebuild (validate-corpus) noch?`);
    return { lines, notices, errors, exitCode: 1 };
  }

  if (d.mode !== "apply") {
    lines.push(d.selected.length > 0
      ? `Vorschau: ein Lauf würde erheben (höchstens ${d.max}): ${d.selected.map(paar).join(", ")}.`
      : "Vorschau: nichts zu erheben.");
    return { lines, notices, errors, exitCode: 0 };
  }

  const applied = d.applied ?? [];
  if (applied.length === 0) lines.push("Nichts zu erheben.");
  for (const a of applied) {
    if (!a.ok) errors.push(`Erhebung gescheitert: ${paar(a)} — ${a.error ?? "ohne Angabe"}`);
    else if (a.already) lines.push(`  stand schon: ${paar(a)}`);
    else notices.push(`Automatisch erhoben: ${paar(a)}. Zurücknehmen unter /admin/health → „Erhobene Kanten".`);
  }
  const rest = d.candidates.length - d.selected.length;
  if (rest > 0) lines.push(`${rest} weitere reife Verbindung(en) warten auf den nächsten Lauf (höchstens ${d.max} je Lauf).`);
  return { lines, notices, errors, exitCode: errors.length > 0 ? 1 : 0 };
}
