/**
 * kernsatz-en-utils.ts — reine Zuordnung deutscher Kernsätze zu ihren
 * englischen Übersetzungen. Ohne IO, damit testbar (Muster wie
 * concept-graph-utils.ts). Das Script build-kernsatz-en.ts liest die Dateien
 * und schreibt das Ergebnis; hier steht nur die Rechnung.
 */

export interface GermanEntry { id: string; kernsatz?: string }
export interface SourceItem { id: string; text: string }

export interface TranslationItem {
  id: string;
  text: string;
  translated: true;
  sourceLang: "de";
}

export interface MissingEntry { id: string; kernsatz: string }

export interface MatchResult {
  items: TranslationItem[];
  missing: MissingEntry[];
}

/**
 * Ordnet jedem veröffentlichten Kernsatz seine Übersetzung zu. Was keine hat,
 * landet in `missing` — mitsamt deutschem Text, damit die Übersetzung ohne
 * Nachschlagen geschrieben werden kann.
 *
 * Die Reihenfolge folgt der deutschen Datei: die Übersetzungsdatei soll die
 * Kanon-Reihenfolge spiegeln, nicht die Eingabereihenfolge der Quelle.
 */
export function matchTranslations(
  german: GermanEntry[],
  source: SourceItem[],
): MatchResult {
  const byId = new Map(source.map(item => [item.id, item.text.trim()]));
  const items: TranslationItem[] = [];
  const missing: MissingEntry[] = [];
  for (const entry of german) {
    const text = byId.get(entry.id);
    if (!text) {
      missing.push({ id: entry.id, kernsatz: entry.kernsatz ?? "" });
      continue;
    }
    items.push({ id: entry.id, text, translated: true, sourceLang: "de" });
  }
  return { items, missing };
}

/** Vergleich zweier Payloads ohne `generatedAt` — der Zeitstempel allein ist
 *  keine Änderung und soll keinen Commit erzeugen. */
export function sameExceptTimestamp(a: string, b: string): boolean {
  const strip = (raw: string): string => {
    try {
      const { generatedAt: _ignored, ...rest } = JSON.parse(raw) as Record<string, unknown>;
      return JSON.stringify(rest);
    } catch {
      return raw;
    }
  };
  return strip(a) === strip(b);
}
