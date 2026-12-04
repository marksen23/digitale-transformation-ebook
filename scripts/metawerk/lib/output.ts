/**
 * output.ts — liest die Marker-Ausgabe des Modells (=== TEXT === usw.) und
 * füllt Prompt-Vorlagen. Reine Funktionen.
 */

export interface ParsedOutput {
  titel: string;
  vorbemerkung: string;
  text: string;
  spannungen: string[];
  anker: string[];
  offeneFragen: string[];
  fehlend: string[];
}

const MARKERS = ["TITEL", "VORBEMERKUNG", "TEXT", "SPANNUNGEN", "ANKER", "OFFENE_FRAGEN"] as const;

export function parseModelOutput(raw: string, required: string[] = ["VORBEMERKUNG", "TEXT", "SPANNUNGEN", "ANKER"]): ParsedOutput {
  const s = raw.replace(/\r\n?/g, "\n").replace(/^```\w*\n?|\n?```\s*$/g, "");
  const parts: Record<string, string> = {};
  const re = /^===\s*([A-Z_]+)\s*===\s*$/gm;
  const marks: Array<{ name: string; start: number; end: number }> = [];
  for (const m of s.matchAll(re)) marks.push({ name: m[1], start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  marks.forEach((m, i) => { parts[m.name] = s.slice(m.end, i + 1 < marks.length ? marks[i + 1].start : s.length).trim(); });
  const lines = (x: string | undefined) => (x ?? "").split("\n").map(l => l.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);
  const fehlend = required.filter(r => !(r in parts) || !parts[r].trim());
  return {
    titel: (parts.TITEL ?? "").split("\n")[0].replace(/^#+\s*/, "").replace(/^["„]|["“]$/g, "").trim(),
    vorbemerkung: parts.VORBEMERKUNG ?? "",
    text: parts.TEXT ?? "",
    spannungen: (parts.SPANNUNGEN ?? "").split(/[,\n]/).map(x => x.trim().replace(/^[-*•`]\s*|`$/g, "")).filter(Boolean),
    anker: lines(parts.ANKER).map(a => a.replace(/`/g, "").split(/\s/)[0]),
    offeneFragen: lines(parts.OFFENE_FRAGEN).filter(l => !/^(keine|—|-)$/i.test(l)),
    fehlend,
  };
}

export function fillTemplate(tpl: string, vars: Record<string, string | number>): { text: string; offen: string[] } {
  const text = tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{{${k}}}`));
  const offen = [...text.matchAll(/\{\{([A-Z_]+)\}\}/g)].map(m => m[1]);
  return { text, offen };
}

export { MARKERS };
