/**
 * ebook-structure.ts — Quelle der Wahrheit für client/public/ebook_structured.json.
 *
 * Liest den Werktext (client/public/ebook_content.md — dieselbe Datei, die der
 * Browser-Reader, /api/ask und /api/pdf ausliefern) und zerlegt ihn in Kapitel.
 * Reine Logik ohne IO, damit sie testbar ist (CLI: scripts/parse-ebook.ts).
 *
 * Warum es diese Datei gibt (gefunden 2026-12-11): Die alte Fassung dieses
 * Parsers (scripts/parse-ebook.mjs) hatte drei Fehler, die in der eingecheckten
 * JSON-Datei steckten:
 *   1. "Reflexion zu Band I" war nicht am Doppelpunkt verankert und traf damit
 *      auch "…Band II" und "…Band III" → alle drei Reflexionen hießen
 *      band1-reflexion.
 *   2. Das Inhaltsverzeichnis ("Inhalt") wurde als Kapitelanfang mitgelesen →
 *      sieben Phantom-Kapitel, doppelte IDs.
 *   3. Das Muster für Band III Kapitel 1 enthielt ein ASCII-Anführungszeichen,
 *      der Text hat typografische („Man“) → Kapitel 1 ging im Prolog unter.
 * Die Parser-Fixes (Sep 2026) wurden nie in die JSON-Datei regeneriert; die
 * Datei wurde ausserdem aus dem veralteten Duplikat im Repo-Root gebaut.
 * verifyBookStructure() verhindert, dass so etwas still wieder passiert.
 */

export interface StructuredChapter {
  id: string;
  title: string;
  subtitle: string | null;
  chapter: number | null;
  part: string;
  partTitle: string;
  content: string;
}

export interface StructuredPart {
  id: string;
  title: string;
  subtitle?: string;
  icon: string;
}

export interface StructuredEbook {
  meta: { title: string; subtitle: string; author: string; date: string; copyright: string };
  parts: StructuredPart[];
  chapters: StructuredChapter[];
}

interface SectionPattern {
  pattern: RegExp;
  id: string;
  title: string;
  subtitle?: string;
  chapter?: number;
  part: string;
  partTitle: string;
}

const B1 = "Band I: Die Überführung";
const B2 = "Band II: Der Ausgang";
const B3 = "Band III: Die Rückbindung";

/**
 * Reihenfolge ist irrelevant (jede Zeile wird gegen alle Muster geprüft, das
 * erste Muster gewinnt) — deshalb müssen sich die Muster gegenseitig
 * ausschliessen. Die Band-Reflexionen sind bewusst am Doppelpunkt verankert.
 */
export const SECTION_PATTERNS: SectionPattern[] = [
  { pattern: /^Vorwort$/, id: "vorwort", title: "Vorwort", part: "einleitung", partTitle: "Einleitung" },
  { pattern: /^Präambel zur Trilogie$/, id: "praeambel", title: "Präambel zur Trilogie", part: "einleitung", partTitle: "Einleitung" },

  { pattern: /^BAND I: DIE ÜBERFÜHRUNG$/, id: "band1-intro", title: B1, subtitle: "Gilgamesch im digitalen Zeitalter", part: "band1", partTitle: B1 },
  { pattern: /^Prolog: Die Überführung beginnt$/, id: "band1-prolog", title: "Prolog: Die Überführung beginnt", part: "band1", partTitle: B1 },
  { pattern: /^Kapitel 1: Die Begegnung mit Enkidu$/, id: "band1-kap1", title: "Die Begegnung mit Enkidu", chapter: 1, part: "band1", partTitle: B1 },
  { pattern: /^Kapitel 2: Der Bund von Uruk$/, id: "band1-kap2", title: "Der Bund von Uruk", chapter: 2, part: "band1", partTitle: B1 },
  { pattern: /^Kapitel 3: Die Reise ins digitale Jenseits$/, id: "band1-kap3", title: "Die Reise ins digitale Jenseits", chapter: 3, part: "band1", partTitle: B1 },
  { pattern: /^Kapitel 4: Das Scheitern der Maschine$/, id: "band1-kap4", title: "Das Scheitern der Maschine", chapter: 4, part: "band1", partTitle: B1 },
  { pattern: /^Kapitel 5: Die Prüfungen im digitalen Labyrinth$/, id: "band1-kap5", title: "Die Prüfungen im digitalen Labyrinth", chapter: 5, part: "band1", partTitle: B1 },
  { pattern: /^Substory: Enkidus innere Entwicklung$/, id: "band1-substory", title: "Enkidus innere Entwicklung", subtitle: "Das Erwachen des Geistes", part: "band1", partTitle: B1 },
  { pattern: /^Epilog: Das Lied vom ewigen Wandel$/, id: "band1-epilog", title: "Epilog: Das Lied vom ewigen Wandel", part: "band1", partTitle: B1 },
  { pattern: /^Reflexion zu Band I:/, id: "band1-reflexion", title: "Reflexion zu Band I", subtitle: "Die Überführung als Arbeit am Mythos", part: "band1", partTitle: B1 },

  { pattern: /^BAND II: DER AUSGANG$/, id: "band2-intro", title: B2, subtitle: "Kant im Zeitalter der Maschinenvernunft", part: "band2", partTitle: B2 },
  { pattern: /^Prolog: Der Ausgang beginnt$/, id: "band2-prolog", title: "Prolog: Der Ausgang beginnt", part: "band2", partTitle: B2 },
  { pattern: /^Kapitel 1: Die algorithmische Vormundschaft$/, id: "band2-kap1", title: "Die algorithmische Vormundschaft", chapter: 1, part: "band2", partTitle: B2 },
  { pattern: /^Kapitel 2: Die Begegnung mit dem Spiegel$/, id: "band2-kap2", title: "Die Begegnung mit dem Spiegel", chapter: 2, part: "band2", partTitle: B2 },
  { pattern: /^Kapitel 3: Die Prüfung der Vernunft$/, id: "band2-kap3", title: "Die Prüfung der Vernunft", chapter: 3, part: "band2", partTitle: B2 },
  { pattern: /^Kapitel 4: Die Kritik der digitalen Urteilskraft$/, id: "band2-kap4", title: "Die Kritik der digitalen Urteilskraft", chapter: 4, part: "band2", partTitle: B2 },
  { pattern: /^Kapitel 5: Der Mut zur Imperfektion$/, id: "band2-kap5", title: "Der Mut zur Imperfektion", chapter: 5, part: "band2", partTitle: B2 },
  { pattern: /^Epilog: Ein neuer Ausgang$/, id: "band2-epilog", title: "Epilog: Ein neuer Ausgang", part: "band2", partTitle: B2 },
  { pattern: /^Reflexion zu Band II:/, id: "band2-reflexion", title: "Reflexion zu Band II", subtitle: "Die digitale Aufklärung", part: "band2", partTitle: B2 },

  { pattern: /^BAND III: DIE RÜCKBINDUNG$/, id: "band3-intro", title: B3, subtitle: "Resonanz im Zeitalter der Entfremdung", part: "band3", partTitle: B3 },
  { pattern: /^Prolog: Die Stille zwischen den Signalen$/, id: "band3-prolog", title: "Prolog: Die Stille zwischen den Signalen", part: "band3", partTitle: B3 },
  // ".": ASCII-" und typografisches „Man“ (U+201E … U+201C) treffen beide.
  { pattern: /^Kapitel 1: Das .Man. der Plattformen$/, id: "band3-kap1", title: "Das \u201EMan\u201C der Plattformen", chapter: 1, part: "band3", partTitle: B3 },
  { pattern: /^Kapitel 2: Die Begegnung mit dem digitalen Anderen$/, id: "band3-kap2", title: "Die Begegnung mit dem digitalen Anderen", chapter: 2, part: "band3", partTitle: B3 },
  { pattern: /^Kapitel 3: Das Hören im Rauschen$/, id: "band3-kap3", title: "Das Hören im Rauschen", chapter: 3, part: "band3", partTitle: B3 },
  { pattern: /^Kapitel 4: Resonanz versus Entfremdung$/, id: "band3-kap4", title: "Resonanz versus Entfremdung", chapter: 4, part: "band3", partTitle: B3 },
  { pattern: /^Kapitel 5: Die Rückkehr zur Präsenz im Virtuellen$/, id: "band3-kap5", title: "Die Rückkehr zur Präsenz im Virtuellen", chapter: 5, part: "band3", partTitle: B3 },
  { pattern: /^Substory: Die innere Rückbindung eines Users$/, id: "band3-substory", title: "Die innere Rückbindung eines Users", part: "band3", partTitle: B3 },
  { pattern: /^Epilog: Religio/, id: "band3-epilog", title: "Epilog: Religio", subtitle: "Die Rückbindung als Integration", part: "band3", partTitle: B3 },
  { pattern: /^Reflexion zu Band III:/, id: "band3-reflexion", title: "Reflexion zu Band III", subtitle: "Die existenzielle Rückbindung", part: "band3", partTitle: B3 },

  { pattern: /^TEIL IV: DIE ARCHITEKTUR DER$/, id: "teil4", title: "Teil IV: Die Architektur der Leitmotive", part: "teil4", partTitle: "Teil IV: Die Architektur der Leitmotive" },
  { pattern: /^TEIL V: RESONANZVERNUNFT$/, id: "teil5", title: "Teil V: Resonanzvernunft", subtitle: "Erste Kritik — Epistemologische Grundlegung", part: "teil5", partTitle: "Teil V: Resonanzvernunft" },
  { pattern: /^TEIL VI: PRAKTISCHE$/, id: "teil6", title: "Teil VI: Praktische Resonanzvernunft", subtitle: "Zweite Kritik", part: "teil6", partTitle: "Teil VI: Praktische Resonanzvernunft" },
  { pattern: /^TEIL VII: ONTOLOGIE DES RELATIONALEN$/, id: "teil7", title: "Teil VII: Ontologie des Relationalen", subtitle: "Dritte Kritik", part: "teil7", partTitle: "Teil VII: Ontologie des Relationalen" },

  { pattern: /^SCHLUSSREFLEXION/, id: "schlussreflexion", title: "Schlussreflexion", subtitle: "Das Gesamtwerk", part: "schluss", partTitle: "Schlussreflexion" },
  { pattern: /^Glossar der philosophischen Begriffe$/, id: "glossar", title: "Glossar der philosophischen Begriffe", part: "glossar", partTitle: "Glossar" },
  { pattern: /^Literaturverzeichnis$/, id: "literatur", title: "Literaturverzeichnis", part: "literatur", partTitle: "Literaturverzeichnis" },
];

/** Untertitel-/Zierzeilen direkt unter einer Überschrift, die nicht zum Fliesstext gehören. */
const HEADER_NOISE: RegExp[] = [
  /^LEITMOTIVE$/,
  /^RESONANZVERNUNFT$/,
  /^Eine poetische/,
  /^Code und Künstlicher Intelligenz$/,
  /^Theoretische Grundlegung/,
  /^Von der Erschöpfung/,
  /^Gilgamesch im digitalen Zeitalter$/,
  /^Kant im Zeitalter/,
  /^Resonanz im Zeitalter/,
  /^Das Erwachen des Geistes$/,
  /^\(Erste Kritik\)$/,
  /^Gesang von Uruk/,
  /^Zweite Kritik/,
  /^Dritte Kritik/,
  /^Epistemologische Grundlegung$/,
  /^Handeln im Zwischen$/,
  /^Sein im Zwischen$/,
  /^Das Gesamtwerk$/,
  /^Mythos$/, // zweite Zeile der umbrochenen Überschrift "Reflexion zu Band I: … Arbeit am / Mythos"
];

function cleanContent(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\n\s*DIE DIGITALE TRANSFORMATION\s*\n\s*\d+\s*\n/g, "\n")
    .replace(/^\s*DIE DIGITALE TRANSFORMATION\s*\n\s*\d+\s*\n/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Index der Zeile, in der der eigentliche Text beginnt: die ZWEITE Zeile
 * "Vorwort" (die erste steht im Inhaltsverzeichnis).
 */
function findContentStart(lines: string[]): number {
  let seen = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "Vorwort" && i > 55) {
      seen++;
      if (seen === 2) return i;
    }
  }
  throw new Error("Zweites 'Vorwort' (Textbeginn nach dem Inhaltsverzeichnis) nicht gefunden.");
}

export function buildStructuredEbook(raw: string): StructuredEbook {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const start = findContentStart(lines);

  const hits: { sp: SectionPattern; lineStart: number }[] = [];
  for (let i = start; i < lines.length; i++) {
    const line = lines[i].trim();
    const sp = SECTION_PATTERNS.find(p => p.pattern.test(line));
    if (sp) hits.push({ sp, lineStart: i });
  }

  const chapters: StructuredChapter[] = hits.map((hit, idx) => {
    const end = idx + 1 < hits.length ? hits[idx + 1].lineStart : lines.length;
    const bodyLines = cleanContent(lines.slice(hit.lineStart, end).join("\n")).split("\n");
    let skipTo = 0;
    for (let i = 0; i < Math.min(8, bodyLines.length); i++) {
      const l = bodyLines[i].trim();
      if (l === "" || SECTION_PATTERNS.some(p => p.pattern.test(l)) || HEADER_NOISE.some(p => p.test(l))) {
        skipTo = i + 1;
      } else break;
    }
    return {
      id: hit.sp.id,
      title: hit.sp.title,
      subtitle: hit.sp.subtitle ?? null,
      chapter: hit.sp.chapter ?? null,
      part: hit.sp.part,
      partTitle: hit.sp.partTitle,
      content: bodyLines.slice(skipTo).join("\n").trim(),
    };
  });

  return {
    meta: {
      title: "Die Digitale Transformation",
      subtitle: "Eine poetisch-philosophische Trilogie mit theoretischer Grundlegung in drei Kritiken",
      author: "Markus Oehring",
      date: "März 2026",
      copyright: "© 2026 Markus Oehring. Alle Rechte vorbehalten.",
    },
    parts: [
      { id: "einleitung", title: "Einleitung", icon: "BookOpen" },
      { id: "band1", title: B1, subtitle: "Gilgamesch im digitalen Zeitalter", icon: "Scroll" },
      { id: "band2", title: B2, subtitle: "Kant im Zeitalter der Maschinenvernunft", icon: "Lightbulb" },
      { id: "band3", title: B3, subtitle: "Resonanz im Zeitalter der Entfremdung", icon: "Heart" },
      { id: "teil4", title: "Teil IV: Leitmotive", subtitle: "Die Architektur der Leitmotive", icon: "Music" },
      { id: "teil5", title: "Teil V: Erste Kritik", subtitle: "Resonanzvernunft", icon: "Brain" },
      { id: "teil6", title: "Teil VI: Zweite Kritik", subtitle: "Praktische Resonanzvernunft", icon: "Scale" },
      { id: "teil7", title: "Teil VII: Dritte Kritik", subtitle: "Ontologie des Relationalen", icon: "Infinity" },
      { id: "schluss", title: "Schlussreflexion", icon: "Sparkles" },
      { id: "glossar", title: "Glossar", icon: "BookA" },
      { id: "literatur", title: "Literaturverzeichnis", icon: "Library" },
    ],
    chapters,
  };
}

// ─── Struktur-Wächter ────────────────────────────────────────────────────────

const BAND_SEQUENCE: Record<1 | 2 | 3, { roman: "I" | "II" | "III"; ids: string[] }> = {
  1: { roman: "I", ids: ["band1-intro", "band1-prolog", "band1-kap1", "band1-kap2", "band1-kap3", "band1-kap4", "band1-kap5", "band1-substory", "band1-epilog", "band1-reflexion"] },
  2: { roman: "II", ids: ["band2-intro", "band2-prolog", "band2-kap1", "band2-kap2", "band2-kap3", "band2-kap4", "band2-kap5", "band2-epilog", "band2-reflexion"] },
  3: { roman: "III", ids: ["band3-intro", "band3-prolog", "band3-kap1", "band3-kap2", "band3-kap3", "band3-kap4", "band3-kap5", "band3-substory", "band3-epilog", "band3-reflexion"] },
};

/** Erwartete Top-Level-Reihenfolge laut Inhaltsverzeichnis ("Inhalt" im Werktext). */
const TOC_IDS = ["vorwort", "praeambel", "band1-intro", "band2-intro", "band3-intro", "teil4", "teil5", "teil6", "teil7", "schlussreflexion", "glossar"];

/**
 * Persönliche Passagen und Anschlüsse, die laut Werk vorhanden sein müssen.
 * Jede Prüfung nennt eine Stelle, die wörtlich im Autorentext steht.
 */
const PERSONAL_PASSAGES: { id: string; minChars: number; needle?: RegExp; what: string }[] = [
  { id: "band1-substory", minChars: 800, what: "Substory Band I (Enkidu)" },
  { id: "band3-substory", minChars: 2000, needle: /Nora/, what: "Substory Band III (Nora)" },
  { id: "band3-kap5", minChars: 1000, needle: /Ich entscheide, wann ich antworte/, what: "Ich-Passage am Ende von Band III Kapitel 5" },
  { id: "band3-kap2", minChars: 1000, needle: /wenn ich schreibe und etwas antwortet/, what: "Ich-Passage in Band III Kapitel 2" },
];

/** Prüft die Kapitelliste gegen die Soll-Struktur der Trilogie. Leere Liste = in Ordnung. */
export function verifyBookStructure(chapters: { id: string; part: string; content: string }[], raw?: string): string[] {
  const problems: string[] = [];
  const ids = chapters.map(c => c.id);

  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) problems.push("Doppelte Kapitel-IDs: " + [...new Set(dup)].join(", "));

  // Jeder Band: genau seine Kapitel, in dieser Reihenfolge, direkt hintereinander, endend mit SEINER Reflexion.
  for (const n of [1, 2, 3] as const) {
    const seq = BAND_SEQUENCE[n].ids;
    const first = ids.indexOf(seq[0]);
    const actual = first < 0 ? [] : ids.slice(first, first + seq.length);
    if (actual.join(",") !== seq.join(",")) {
      problems.push("Band " + BAND_SEQUENCE[n].roman + ": erwartet " + seq.join(" → ") + ", gefunden " + (actual.join(" → ") || "nichts"));
      continue;
    }
    for (const id of seq) {
      const ch = chapters[ids.indexOf(id)];
      if (ch.part !== "band" + n) problems.push(id + ": gehört zu part '" + ch.part + "', erwartet 'band" + n + "'");
    }
    const refl = chapters[ids.indexOf("band" + n + "-reflexion")];
    if (refl.content.length < 800) problems.push("band" + n + "-reflexion ist zu kurz (" + refl.content.length + " Zeichen) — Reflexion zu Band " + BAND_SEQUENCE[n].roman + " fehlt oder ist leer");
    // Nach der Reflexion kommt der nächste Band bzw. Teil IV.
    const after = ids[ids.indexOf("band" + n + "-reflexion") + 1];
    const wanted = n < 3 ? "band" + (n + 1) + "-intro" : "teil4";
    if (after !== wanted) problems.push("Nach band" + n + "-reflexion folgt '" + after + "', erwartet '" + wanted + "'");
  }

  // Top-Level-Reihenfolge laut Inhaltsverzeichnis.
  const topIdx = TOC_IDS.map(id => ids.indexOf(id));
  TOC_IDS.forEach((id, i) => { if (topIdx[i] < 0) problems.push("Inhaltsverzeichnis-Eintrag ohne Kapitel: " + id); });
  const present = topIdx.filter(i => i >= 0);
  if (present.some((v, i) => i > 0 && v <= present[i - 1])) problems.push("Reihenfolge der Hauptabschnitte weicht vom Inhaltsverzeichnis ab");

  for (const p of PERSONAL_PASSAGES) {
    const ch = chapters.find(c => c.id === p.id);
    if (!ch) { problems.push("Fehlt: " + p.what + " (" + p.id + ")"); continue; }
    if (ch.content.length < p.minChars) problems.push(p.what + ": nur " + ch.content.length + " Zeichen (erwartet ≥ " + p.minChars + ")");
    if (p.needle && !p.needle.test(ch.content)) problems.push(p.what + ": erwartete Stelle " + p.needle + " fehlt in " + p.id);
  }

  // Quelltext: jede Reflexion steht genau einmal, mit der richtigen Ziffer, in Bandreihenfolge.
  if (raw) {
    const lines = raw.replace(/\r\n/g, "\n").split("\n").map(l => l.trim());
    const bandHeads = [/^BAND I: /, /^BAND II: /, /^BAND III: /, /^TEIL IV: /];
    const start = findContentStart(lines);
    const find = (re: RegExp) => lines.map((l, i) => (i >= start && re.test(l) ? i : -1)).filter(i => i >= 0);
    for (const n of [1, 2, 3] as const) {
      const hits = find(new RegExp("^Reflexion zu Band " + BAND_SEQUENCE[n].roman + ":"));
      const head = find(bandHeads[n - 1]);
      const next = find(bandHeads[n]);
      if (hits.length !== 1) { problems.push("Quelltext: 'Reflexion zu Band " + BAND_SEQUENCE[n].roman + ":' kommt " + hits.length + "× vor (erwartet 1×)"); continue; }
      if (!head.length || !next.length || hits[0] < head[0] || hits[0] > next[0]) {
        problems.push("Quelltext: 'Reflexion zu Band " + BAND_SEQUENCE[n].roman + "' steht nicht innerhalb von Band " + BAND_SEQUENCE[n].roman);
      }
    }
  }
  return problems;
}
