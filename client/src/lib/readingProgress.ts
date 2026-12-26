/**
 * readingProgress — was sich eine Leserin im Werk merkt: gelesene Kapitel,
 * Lesezeichen und Notizen. Alles bleibt in diesem Browser.
 *
 * Bewusst dieselben localStorage-Keys und Formate wie die alte Desktop-Ansicht
 * (Home.tsx, eigene lokale Kopie dieser Logik). Was dort gespeichert wurde,
 * steht hier ohne Umzug bereit, und umgekehrt.
 */
import { useCallback, useState } from "react";

const COMPLETED = "ebook-completed";
const BOOKMARKS = "ebook-bookmarks";
const NOTES = "ebook-notes";

/** Ab diesem Anteil gilt ein Kapitel als gelesen (wie in Home.tsx). */
export const READ_THRESHOLD = 0.8;
/** Nachschlage-Teile werden nicht durchgelesen und nie automatisch markiert. */
const NEVER_AUTO_READ = new Set(["glossar", "literatur"]);

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** false, wenn der Browser nicht speichert (privater Modus, voller Speicher). */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readIds(key: string): string[] {
  const value = read(key);
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function writeId(key: string, id: string, on: boolean): boolean {
  const ids = readIds(key);
  if (ids.includes(id) === on) return true;
  return write(key, on ? [...ids, id] : ids.filter(other => other !== id));
}

export const getCompletedChapters = () => readIds(COMPLETED);
export const setChapterComplete = (id: string, on: boolean) => writeId(COMPLETED, id, on);
export const getBookmarks = () => readIds(BOOKMARKS);
export const setBookmark = (id: string, on: boolean) => writeId(BOOKMARKS, id, on);

export function getNotes(): Record<string, string> {
  const value = read(NOTES);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

export function setNote(id: string, text: string): boolean {
  const notes = getNotes();
  if (text) notes[id] = text;
  else delete notes[id];
  return write(NOTES, notes);
}

export function isAutoReadable(id: string): boolean {
  return !NEVER_AUTO_READ.has(id);
}

/** Alle Merkzeichen als State; jede Änderung wird sofort gespeichert. */
export function useReadingMarks() {
  const [completed, setCompletedState] = useState(getCompletedChapters);
  const [bookmarks, setBookmarksState] = useState(getBookmarks);
  const [notes, setNotesState] = useState(getNotes);
  const [saveFailed, setSaveFailed] = useState(false);

  const markComplete = useCallback((id: string, on: boolean) => {
    setChapterComplete(id, on);
    setCompletedState(ids => (ids.includes(id) === on ? ids : on ? [...ids, id] : ids.filter(o => o !== id)));
  }, []);
  const markBookmark = useCallback((id: string, on: boolean) => {
    setBookmark(id, on);
    setBookmarksState(ids => (ids.includes(id) === on ? ids : on ? [...ids, id] : ids.filter(o => o !== id)));
  }, []);
  // Eine Notiz ist eigener Text: Geht das Speichern schief, muss man es sehen.
  const writeNote = useCallback((id: string, text: string) => {
    setSaveFailed(!setNote(id, text));
    setNotesState(all => ({ ...all, [id]: text }));
  }, []);

  return { completed, bookmarks, notes, saveFailed, markComplete, markBookmark, writeNote };
}
