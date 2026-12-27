/** Tastenkürzel in /werk, mit denselben Buchstaben wie in der früheren Desktop-Ansicht. */
export type ReaderAction = "next" | "prev" | "search" | "bookmark" | "read" | "theme" | "enkidu" | "graph" | "help";

export const READER_SHORTCUTS: readonly { action: ReaderAction; keys: readonly string[]; label: string }[] = [
  { action: "next", keys: ["ArrowRight", "]"], label: "Nächstes Kapitel" },
  { action: "prev", keys: ["ArrowLeft", "["], label: "Vorheriges Kapitel" },
  { action: "search", keys: ["/"], label: "Suche öffnen" },
  { action: "bookmark", keys: ["b"], label: "Lesezeichen setzen oder entfernen" },
  { action: "read", keys: ["c"], label: "Als gelesen markieren" },
  { action: "theme", keys: ["d"], label: "Hell oder dunkel" },
  { action: "enkidu", keys: ["e"], label: "Enkidu öffnen" },
  { action: "graph", keys: ["n"], label: "Begriffsnetz öffnen" },
  { action: "help", keys: ["?"], label: "Diese Übersicht" },
];

export function keyLabel(key: string): string {
  return key === "ArrowRight" ? "→" : key === "ArrowLeft" ? "←" : key;
}

export function readerAction(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "target">): ReaderAction | null {
  const el = e.target instanceof HTMLElement ? e.target : null;
  // Auch <select>: dort wählen die Pfeiltasten die Sprache.
  if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return null;
  const hit = READER_SHORTCUTS.find(s => s.keys.includes(e.key));
  if (!hit) return null;
  // [ ] und ? brauchen auf deutschen Tastaturen AltGr; das meldet Ctrl+Alt.
  const altGr = e.ctrlKey && e.altKey;
  if (!altGr && (e.ctrlKey || e.metaKey || (e.altKey && !"[]".includes(e.key)))) return null;
  return hit.action;
}
