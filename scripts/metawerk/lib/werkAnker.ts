import fs from "node:fs";
import path from "node:path";

/**
 * Werkstellen-Register: Werk-Chunk-IDs sind sha1(Chunk-Text). Verschieben sich
 * Chunk-Grenzen (z. B. nach Neuerzeugung von ebook_structured.json), verschwinden
 * IDs, obwohl die Stelle im Grundwerk steht. Das Register hält für solche alten
 * IDs einen wörtlichen Satz der Stelle; der Anker gilt weiter, solange der Satz
 * in einem aktuellen Chunk vorkommt. Geprüfte Datensätze bleiben unverändert.
 */
export interface WerkStelleRegister {
  version: number;
  stellen: Record<string, { stelle: string; teil?: string; kapitel?: string; gefunden_in?: string[] }>;
}

const norm = (t: string) => t.replace(/\s+/g, " ").trim();

export function loadWerkStellenRegister(root: string): WerkStelleRegister {
  const f = path.join(root, "prompts/metawerk/werk-anker-register.json");
  if (!fs.existsSync(f)) return { version: 0, stellen: {} };
  return JSON.parse(fs.readFileSync(f, "utf8")) as WerkStelleRegister;
}

/** Aktuelle Chunk-IDs, in denen die registrierte Stelle wörtlich steht (leer, wenn nicht registriert oder nicht gefunden). */
export function aktuelleChunksFuer(id: string, reg: WerkStelleRegister, chunks: Array<{ id: string; text: string }>): string[] {
  const e = reg.stellen[id];
  if (!e) return [];
  const s = norm(e.stelle);
  return chunks.filter(c => norm(c.text).includes(s)).map(c => c.id);
}

/** Alle Werk-IDs, die als Anker gelten: aktuelle Chunks plus registrierte alte IDs, deren Stelle noch im Werk steht. */
export function gueltigeWerkIds(chunks: Array<{ id: string; text: string }>, reg: WerkStelleRegister): Set<string> {
  const ids = new Set(chunks.map(c => c.id));
  for (const old of Object.keys(reg.stellen)) {
    if (!ids.has(old) && aktuelleChunksFuer(old, reg, chunks).length) ids.add(old);
  }
  return ids;
}

/** Steht ein Zitat an der Werkstelle `id` (im Chunk selbst oder, bei alter ID, in einem Chunk, der die registrierte Stelle trägt)? */
export function zitatAnWerkstelle(id: string, zitat: string, reg: WerkStelleRegister, chunks: Array<{ id: string; text: string }>): boolean {
  const z = norm(zitat);
  const direkt = chunks.find(c => c.id === id);
  if (direkt) return norm(direkt.text).includes(z);
  return aktuelleChunksFuer(id, reg, chunks).length > 0 && chunks.some(c => norm(c.text).includes(z));
}
