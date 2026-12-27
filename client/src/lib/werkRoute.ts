/**
 * Welche Seite zeigt /werk/:id?
 *
 * Die drei Bände beginnen mit einer Titelseite ohne Text. Die Suche nennt sie
 * anders (`band1-title`, aus parseEbook) als ebook_structured.json
 * (`band1-intro`); beide Namen führen zur selben Seite.
 */
interface WerkEntry { id: string; content?: string }

const structuredId = (wanted: string) => wanted.replace(/^(band\d+)-title$/, "$1-intro");

export const isBandTitle = (id: string): boolean => /^band\d+-intro$/.test(id);

/** Titelseite zu einem Teil des Buches; nur die Bände haben eine. */
export const bandTitleId = (part: string): string | null => (/^band\d+$/.test(part) ? `${part}-intro` : null);

/** Das nächste Kapitel mit Text ab `wanted`, z. B. zum Weiterlesen. */
export function resolveWerkChapter<T extends WerkEntry>(chapters: readonly T[], wanted: string): T | null {
  const from = chapters.findIndex(c => c.id === structuredId(wanted));
  if (from < 0) return null;
  return chapters.slice(from).find(c => c.content) ?? null;
}

/** Wie `resolveWerkChapter`, aber Band-Titelseiten sind selbst ein Ziel. */
export function resolveWerkPage<T extends WerkEntry>(chapters: readonly T[], wanted: string): T | null {
  const id = structuredId(wanted);
  return (isBandTitle(id) && chapters.find(c => c.id === id)) || resolveWerkChapter(chapters, wanted);
}

/** Reihenfolge beim Blättern: alle Kapitel mit Text, dazwischen die Band-Titelseiten. */
export function readingOrder<T extends WerkEntry>(chapters: readonly T[]): T[] {
  return chapters.filter(c => isBandTitle(c.id) || (c.content?.length ?? 0) >= 200);
}
