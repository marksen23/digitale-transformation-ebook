/**
 * Kapitel-Übersetzung für /werk.
 *
 * Übersetzt wird in Abschnitten entlang der Absätze, einer nach dem anderen:
 * Teil V hat über 30.000 Zeichen, als ein Aufruf dauert er lange und ist bei
 * einem Abbruch ganz verloren. Fertige Abschnitte bleiben im Browser liegen,
 * damit Zurückblättern und Neuladen nichts kosten.
 */
import { useEffect, useMemo, useState } from "react";

export const READER_LANGUAGES: readonly { code: string; label: string }[] = [
  { code: "de", label: "Deutsch (Original)" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Español" },
  { code: "it", label: "Italiano" },
  { code: "pt", label: "Português" },
  { code: "tr", label: "Türkçe" },
  { code: "pl", label: "Polski" },
  { code: "nl", label: "Nederlands" },
  { code: "zh", label: "中文" },
  { code: "ja", label: "日本語" },
  { code: "ar", label: "العربية" },
];

/** Schlüssel der früheren Desktop-Ansicht, damit deren Sprachwahl weiter gilt. */
const LANGUAGE_KEY = "ebook-language";
const CACHE_NAME = "werk-uebersetzung-v1";
const SECTION_MAX = 8000;
/** Wer durch Kapitel blättert, soll nicht für jedes eine Übersetzung auslösen. */
const START_DELAY_MS = 700;

export interface SourceBlock { id: string; kind: "heading" | "paragraph"; level?: number; text: string }
/** `id` fehlt, wenn sich ein Abschnitt nicht Absatz für Absatz zuordnen lässt. */
export interface TranslatedBlock { id?: string; kind: "heading" | "paragraph"; level?: number; text: string }

/** Glossar und Literaturverzeichnis bleiben deutsch. */
export function isTranslatable(chapterId: string): boolean {
  return chapterId !== "glossar" && chapterId !== "literatur";
}

export function translationSections<T extends SourceBlock>(blocks: readonly T[], max = SECTION_MAX): T[][] {
  const sections: T[][] = [];
  let size = 0;
  for (const block of blocks) {
    const current = sections[sections.length - 1];
    // Eine Überschrift gehört zum Absatz danach, nicht ans Ende des Abschnitts.
    const full = size + block.text.length > max || (block.kind === "heading" && size > max * 0.8);
    if (!current || full) { sections.push([block]); size = block.text.length; }
    else { current.push(block); size += block.text.length; }
  }
  return sections;
}

export function sectionSource(section: readonly SourceBlock[]): string {
  return section.map(b => (b.kind === "heading" ? `${"#".repeat(b.level ?? 3)} ${b.text}` : b.text)).join("\n\n");
}

export function alignTranslation(section: readonly SourceBlock[], translation: string): TranslatedBlock[] {
  const parts = translation.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const plain = (p: string) => p.replace(/^#{1,6}\s+/, "").replace(/\s+/g, " ");
  if (parts.length === section.length) {
    return parts.map((p, i) => ({ id: section[i].id, kind: section[i].kind, level: section[i].level, text: plain(p) }));
  }
  return parts.map(p => {
    const mark = /^(#{1,6})\s+/.exec(p);
    return mark ? { kind: "heading", level: mark[1].length, text: plain(p) } : { kind: "paragraph", text: plain(p) };
  });
}

// ─── Laden ────────────────────────────────────────────────────

const memory = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();

/** FNV-1a: der Schlüssel hängt am Wortlaut, geänderter Buchtext wird neu übersetzt. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${(h >>> 0).toString(36)}-${text.length}`;
}

async function stored(key: string): Promise<string | null> {
  const known = memory.get(key);
  if (known) return known;
  try {
    const hit = await (await caches.open(CACHE_NAME)).match(key);
    const text = hit ? await hit.text() : "";
    if (text) memory.set(key, text);
    return text || null;
  } catch { return null; } // kein Cache-Zugriff: dann nur für diese Sitzung
}

function store(key: string, text: string): void {
  memory.set(key, text);
  try { void caches.open(CACHE_NAME).then(c => c.put(key, new Response(text))).catch(() => {}); } catch { /* wie oben */ }
}

async function translateSection(text: string, lang: string, chapterId: string, chapterTitle: string): Promise<string> {
  const key = `/werk-uebersetzung/${lang}/${chapterId}/${fingerprint(text)}`;
  const known = await stored(key);
  if (known) return known;
  const running = inFlight.get(key);
  if (running) return running;
  const request = (async () => {
    let res: Response;
    try {
      res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, targetLang: lang, sourceLang: "de", chapterId, chapterTitle }),
      });
    } catch { throw new Error("Keine Verbindung zur Übersetzung."); }
    const data = await res.json().catch(() => ({})) as { translation?: string; error?: string };
    if (!res.ok || !data.translation) throw new Error(data.error || "Die Übersetzung ist gerade nicht erreichbar.");
    store(key, data.translation);
    return data.translation;
  })();
  inFlight.set(key, request);
  try { return await request; } finally { inFlight.delete(key); }
}

// ─── Hooks ────────────────────────────────────────────────────

export function useReaderLanguage(): [string, (code: string) => void] {
  const [language, setLanguage] = useState(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(LANGUAGE_KEY) ?? '"de"');
      return READER_LANGUAGES.some(l => l.code === saved) ? saved as string : "de";
    } catch { return "de"; }
  });
  const choose = (code: string) => {
    setLanguage(code);
    try { localStorage.setItem(LANGUAGE_KEY, JSON.stringify(code)); } catch { /* gilt dann nur jetzt */ }
  };
  return [language, choose];
}

export interface ChapterTranslation {
  blocks: TranslatedBlock[];
  done: number;
  total: number;
  complete: boolean;
  error: string | null;
  retry: () => void;
}

/** `source` = null: nichts übersetzen (Original gewählt oder Kapitel noch nicht geladen). */
export function useChapterTranslation(
  source: readonly SourceBlock[] | null, language: string, chapterId: string, chapterTitle: string,
): ChapterTranslation {
  const sections = useMemo(() => (source ? translationSections(source) : []), [source]);
  const [state, setState] = useState<{ sections: SourceBlock[][]; language: string; parts: TranslatedBlock[][]; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (sections.length === 0) return;
    let cancelled = false;
    const run = async () => {
      const parts: TranslatedBlock[][] = [];
      try {
        for (let i = 0; i < sections.length; i++) {
          const title = sections.length > 1 ? `${chapterTitle} (${i + 1}/${sections.length})` : chapterTitle;
          const text = await translateSection(sectionSource(sections[i]), language, chapterId, title);
          if (cancelled) return;
          parts.push(alignTranslation(sections[i], text));
          setState({ sections, language, parts: [...parts], error: null });
        }
      } catch (err) {
        if (!cancelled) setState({ sections, language, parts: [...parts], error: err instanceof Error ? err.message : String(err) });
      }
    };
    setState({ sections, language, parts: [], error: null });
    const timer = window.setTimeout(() => void run(), START_DELAY_MS);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [sections, language, chapterId, chapterTitle, attempt]);

  // Stand eines anderen Kapitels oder einer anderen Sprache nie zeigen.
  const current = state && state.sections === sections && state.language === language ? state : null;
  const blocks = useMemo(() => current?.parts.flat() ?? [], [current]);
  const done = current?.parts.length ?? 0;
  return {
    blocks, done, total: sections.length,
    complete: sections.length > 0 && done === sections.length,
    error: current?.error ?? null,
    retry: () => setAttempt(n => n + 1),
  };
}
