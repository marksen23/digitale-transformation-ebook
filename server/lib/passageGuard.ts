/**
 * Markierter Werktext für /api/passage-resonanz.
 *
 * Die Auswahl kommt vom Client. Sie zählt nur, wenn sie (Leerraum normalisiert)
 * im Kapitel der aufgelösten Stelle steht. Sonst wäre der Endpoint ein
 * allgemeiner Prompt mit einer echten Chunk-ID als Tarnung.
 */

export const PASSAGE_SELECTION_MAX = 8000;
export const PASSAGE_PROMPT_MAX = 2000;

export function normalizePassage(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Fügt die Chunks eines Kapitels (nach Position sortiert) zum Text zusammen.
 * Sie überlappen: jeder beginnt mit dem Ende des vorigen. Schlicht aneinander-
 * gehängt stünde dieser Teil doppelt da, und eine Markierung über zwei Absätze
 * käme im Ergebnis nie vor.
 */
export function joinChunks(chunks: string[]): string {
  let out = "";
  for (const raw of chunks) {
    const next = normalizePassage(raw);
    let n = Math.min(out.length, next.length);
    while (n > 0 && !out.endsWith(next.slice(0, n))) n--;
    // Ein einzelnes gemeinsames Zeichen ist Zufall, keine Überlappung.
    out += n > 10 ? next.slice(n) : `${out ? " " : ""}${next}`;
  }
  return out;
}

export function selectionInSource(selected: string, sources: string[]): boolean {
  const needle = normalizePassage(selected);
  if (needle.length < 20) return false;
  const hay = normalizePassage(sources.filter((s) => typeof s === "string" && s).join("\n"));
  return hay.includes(needle);
}
