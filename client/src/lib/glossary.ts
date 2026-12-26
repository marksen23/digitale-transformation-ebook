/**
 * glossary — Einträge des Glossar-Kapitels und ihre Markierung im Lesetext
 * von /werk. Home.tsx hat eine eigene inline Implementierung.
 */
export interface GlossaryEntry { term: string; definition: string }

const ENTRY = /^([A-ZÄÖÜ][a-zA-ZäöüÄÖÜß\s\-()„"]+?)\s{2,}(.+)$/;

/** Parst "Begriff  Definitionstext …"-Zeilen (zwei-oder-mehr Leerzeichen als
 *  Trenner) aus dem rohen Kapiteltext, alphabetisch sortiert (de-Kollation). */
export function parseGlossaryEntries(content: string): GlossaryEntry[] {
  const entries: GlossaryEntry[] = [];
  const lines = content.split("\n");
  let currentTerm = "";
  let currentDef = "";

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(ENTRY);
    if (match) {
      if (currentTerm) entries.push({ term: currentTerm, definition: currentDef.trim() });
      currentTerm = match[1].trim();
      currentDef = match[2];
    } else if (currentTerm) {
      currentDef += " " + trimmed;
    }
  }
  if (currentTerm) entries.push({ term: currentTerm, definition: currentDef.trim() });

  entries.sort((a, b) => a.term.localeCompare(b.term, "de"));
  return entries;
}

/** Gruppiert bereits sortierte Einträge nach Anfangsbuchstabe. */
export function groupGlossaryByLetter(entries: GlossaryEntry[]): Map<string, GlossaryEntry[]> {
  const grouped = new Map<string, GlossaryEntry[]>();
  for (const entry of entries) {
    const letter = entry.term[0].toUpperCase();
    const list = grouped.get(letter);
    if (list) list.push(entry); else grouped.set(letter, [entry]);
  }
  return grouped;
}

/** Setzt vor jeden Eintrag eine Leerzeile, damit jeder ein eigener Absatz wird. */
export function separateGlossaryEntries(content: string): string {
  return content.split("\n").map(line => (ENTRY.test(line.trim()) ? `\n${line}` : line)).join("\n");
}

/** `term`: markierter Begriff im Lesetext. `lead`: Stichwort eines Glossar-Eintrags. */
export interface TextSegment { text: string; term?: string; lead?: boolean }

/** Hebt im Glossar das Stichwort hervor. */
export function leadSegments(text: string, terms: readonly string[]): TextSegment[] {
  const term = terms.filter(t => text.startsWith(`${t} `)).sort((a, b) => b.length - a.length)[0];
  return term ? [{ text: term, lead: true }, { text: text.slice(term.length) }] : [{ text }];
}

/** Am Satzanfang ist „Zwischen" die Präposition; der Begriff folgt auf ein kleines Wort. */
function isPreposition(term: string, before: string): boolean {
  return term === "Zwischen" && !/[a-zäöüß]\s$/.test(before);
}

/**
 * Zerlegt die Absätze eines Kapitels; aneinandergehängt ergeben die Teile den Text.
 *
 * Markiert wird nur das erste Vorkommen je Kapitel, als ganzes Wort und in der
 * Schreibweise des Glossars. Jede Fundstelle zu markieren ergäbe in Teil V fast
 * 200 Unterstreichungen; ohne Groß-/Kleinschreibung würde aus der Präposition
 * „zwischen" der Begriff „Zwischen".
 */
export function markFirstTerms(paragraphs: readonly string[], terms: readonly string[]): TextSegment[][] {
  if (terms.length === 0) return paragraphs.map(text => [{ text }]);
  const alternatives = [...terms]
    .sort((a, b) => b.length - a.length)
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  // Wortgrenzen von Hand: \b kennt keine Umlaute, und ein Bindestrich gehört zum Wort.
  // Die Grenze davor wird unten geprüft, weil ältere Safari-Versionen kein Lookbehind können.
  const pattern = new RegExp(`(?:${alternatives})(?![\\p{L}\\p{N}-])`, "gu");
  const seen = new Set<string>();
  return paragraphs.map(text => {
    const segments: TextSegment[] = [];
    let last = 0;
    for (const m of text.matchAll(pattern)) {
      const term = m[0];
      const before = text.slice(0, m.index);
      if (seen.has(term) || /[\p{L}\p{N}-]$/u.test(before) || isPreposition(term, before)) continue;
      seen.add(term);
      if (m.index > last) segments.push({ text: text.slice(last, m.index) });
      segments.push({ text: term, term });
      last = m.index + term.length;
    }
    if (last < text.length || segments.length === 0) segments.push({ text: text.slice(last) });
    return segments;
  });
}
