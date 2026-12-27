/**
 * readingSettings.ts — Lese-Komfort für den Werk-Reader (Roadmap „Das
 * wachsende Werk", Phase 6).
 *
 * Klassische eBook-Regler: Schriftgröße, Zeilenbreite (measure), Schriftart.
 * Rein clientseitig (localStorage), kein Server. Der Pergament-Hintergrund ist
 * bereits Default des Readers — hier geht es um die Typografie der Lesespalte.
 */
import { useState } from "react";
import { DISPLAY, SERIF, SERIF_BODY } from "@/lib/theme";

/** Lese-Serife (Lora), Sans (Inter) oder OpenDyslexic. */
export type ReadingFont = "serif" | "sans" | "dyslexic";
export const DYSLEXIC = '"OpenDyslexic", "Comic Sans MS", sans-serif';

export interface ReadingSettings {
  /** Skaliert die Absatz-Schriftgröße (Basis 1.05rem). */
  fontScale: number;
  /** Breite der Lesespalte in rem (klassischer Buchsatz ~36). */
  measure: number;
  font: ReadingFont;
  /** "scroll" = durchlaufender Kapiteltext, "paged" = Chunk-für-Chunk blättern (Mobile-Reader). */
  pageMode: "scroll" | "paged";
}

export const READING_DEFAULTS: ReadingSettings = { fontScale: 1, measure: 36, font: "serif", pageMode: "scroll" };

export const FONT_SCALE_MIN = 0.85;
export const FONT_SCALE_MAX = 1.5;
export const MEASURE_MIN = 30;
export const MEASURE_MAX = 46;

const KEY = "resonanzvernunft.reading";
/** Schriftwahl der früheren Ansicht (Home.tsx). */
const HOME_FONT_KEY = "ebook-fontfamily";

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Wer noch keine Schrift gewählt hat: OpenDyslexic aus der früheren Ansicht, sonst der alte Serif-Schalter. */
function inheritedFont(serifBody: unknown): ReadingFont {
  if (localStorage.getItem(HOME_FONT_KEY) === '"opendyslexic"') return "dyslexic";
  return serifBody === false ? "sans" : "serif";
}

export function loadReadingSettings(): ReadingSettings {
  if (typeof localStorage === "undefined") return { ...READING_DEFAULTS };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ReadingSettings> & { serifBody?: unknown };
    return {
      fontScale: clamp(typeof p.fontScale === "number" ? p.fontScale : 1, FONT_SCALE_MIN, FONT_SCALE_MAX),
      measure: clamp(typeof p.measure === "number" ? p.measure : 36, MEASURE_MIN, MEASURE_MAX),
      font: p.font === "serif" || p.font === "sans" || p.font === "dyslexic" ? p.font : inheritedFont(p.serifBody),
      pageMode: p.pageMode === "paged" ? "paged" : "scroll",
    };
  } catch {
    return { ...READING_DEFAULTS };
  }
}

function saveReadingSettings(s: ReadingSettings): void {
  if (typeof localStorage === "undefined") return;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* quota/private */ }
}

/** Hook: Settings + partial-Update mit Persistenz. */
export function useReadingSettings(): {
  settings: ReadingSettings;
  update: (patch: Partial<ReadingSettings>) => void;
  reset: () => void;
} {
  const [settings, setSettings] = useState<ReadingSettings>(loadReadingSettings);
  const update = (patch: Partial<ReadingSettings>) =>
    setSettings(s => { const next = { ...s, ...patch }; saveReadingSettings(next); return next; });
  const reset = () => { saveReadingSettings(READING_DEFAULTS); setSettings({ ...READING_DEFAULTS }); };
  return { settings, update, reset };
}

/** Aufgelöster Font-Stack für die Absätze. */
export function bodyFont(s: ReadingSettings): string {
  if (s.font === "dyslexic") return DYSLEXIC;
  return s.font === "serif" ? SERIF_BODY : SERIF;
}

/** Überschriften im Kapitel: bei OpenDyslexic ebenfalls umgestellt. */
export function headingFont(s: ReadingSettings): string {
  return s.font === "dyslexic" ? DYSLEXIC : DISPLAY;
}
