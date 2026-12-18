/**
 * zitat.ts — wörtliche Zitate gegen einen Werk-Chunk.
 *
 * Dieselbe Lesart von „wörtlich“ wie beim Impuls aus dem Grundwerk
 * (`cli.ts`, `--aus-werk`): Whitespace wird gefaltet, sonst bleibt jedes
 * Zeichen stehen. Kein Lowercase, keine Vereinheitlichung von Strichen —
 * ein Gedankenstrich, der im Chunk ein Halbgeviert ist, muss es im Zitat
 * auch sein.
 */

export function normZitat(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** true, wenn `zitat` nach Whitespace-Faltung ein nicht-leerer Teilstring von `chunk` ist. */
export function zitatInChunk(zitat: string, chunk: string): boolean {
  const z = normZitat(zitat);
  if (!z) return false;
  return normZitat(chunk).includes(z);
}
