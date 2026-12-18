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

/** Eintrag der öffentlichen englischen Datei, soweit der Plan ihn braucht. */
export interface EnglishCoverageItem {
  id: string;
  text?: string;
  translated?: boolean;
}

export interface KernsatzEnPlan {
  /** Bau starten: die deutsche Datei hat sich geändert oder die englische
   *  deckt veröffentlichte Kernsätze nicht. */
  needed: boolean;
  /** Veröffentlichte IDs ohne Übersetzung, die der Lesertest akzeptieren würde. */
  missingIds: string[];
}

/**
 * Dieselbe Deckung, die `kernsatzI18n.test.ts` für jeden veröffentlichten
 * Kernsatz verlangt: als Übersetzung markiert und länger als 20 Zeichen.
 * Kürzer oder unmarkiert zählt als fehlend — sonst überspringt der Plan einen
 * Bau, den der Test danach rot färbt.
 */
export function englishItemCovers(item: EnglishCoverageItem | undefined): boolean {
  return !!item
    && item.translated === true
    && typeof item.text === "string"
    && item.text.length > 20;
}

/**
 * Ob `build-kernsatz-en.ts` laufen muss.
 *
 * `germanFileChanged` allein reicht als Auslöser: ein Lauf kann den deutschen
 * Kanon fortschreiben, ohne dass die englische Datei schon eine ID vermisst
 * (Text geändert, ID geblieben). Umgekehrt meldet der Erzeugungslauf
 * `changed: false`, während die englische Datei dem schon committeten Kanon
 * hinterherhinkt — dann sind es die `missingIds`, die den Bau auslösen.
 */
export function needsKernsatzEnBuild(input: {
  germanIds: readonly string[];
  englishItems: readonly EnglishCoverageItem[];
  germanFileChanged: boolean;
}): KernsatzEnPlan {
  const covered = new Set(
    input.englishItems.filter(englishItemCovers).map(item => item.id),
  );
  const missingIds = input.germanIds.filter(id => !covered.has(id));
  return {
    needed: input.germanFileChanged || missingIds.length > 0,
    missingIds,
  };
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
