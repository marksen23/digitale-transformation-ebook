/**
 * Welches Kapitel zeigt /werk/:id?
 *
 * Band-Titelseiten haben keinen Text, und die Suche nennt sie anders
 * (`band1-title`, aus parseEbook) als ebook_structured.json (`band1-intro`).
 * Beide führen zum ersten Kapitel des Bandes statt zum zuletzt gelesenen.
 */
export function resolveWerkChapter<T extends { id: string; content?: string }>(
  chapters: readonly T[],
  wanted: string,
): T | null {
  const id = wanted.replace(/^(band\d+)-title$/, "$1-intro");
  const from = chapters.findIndex(c => c.id === id);
  if (from < 0) return null;
  return chapters.slice(from).find(c => c.content) ?? null;
}
