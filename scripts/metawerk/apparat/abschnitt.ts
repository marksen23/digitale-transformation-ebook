/**
 * abschnitt.ts — welcher Werkabschnitt extrahiert wird.
 *
 * Der Pilot ist Teil V, 1.3: die vierfache Abgrenzung gegenüber Rosa.
 * Im Chunk-Index hat Teil V keine Unterabschnitts-IDs. Die Grenzen sind
 * die ersten und letzten Sätze des Abschnitts „Abgrenzung und
 * Weiterführung“, nicht eine eingefrorene Liste von Chunk-IDs. Ändert
 * sich die Segmentierung, wandert der Abschnitt mit, solange die Sätze
 * im Text stehen.
 */
import fs from "node:fs";
import path from "node:path";
import { normZitat } from "./zitat.js";
import { ROOT } from "../lib/store.js";

export interface AbschnittChunk {
  id: string;
  part: string;
  position: number;
  text: string;
  chapterTitle?: string;
}

export interface AbschnittSpec {
  id: string;
  titel: string;
  part: string;
  /** Erster Satz des Abschnitts, wörtlich, zur Chunk-Suche. */
  anfang: string;
  /** Letzter Satz des Abschnitts, wörtlich, zur Chunk-Suche. */
  ende: string;
  spannung: string;
}

export const ABSCHNITT_TEIL_V_1_3: AbschnittSpec = {
  id: "teil-v-1.3",
  titel: "Teil V, 1.3 — Abgrenzung und Weiterführung: Hartmut Rosas Resonanztheorie",
  part: "teil5",
  anfang: "Der Begriff der Resonanz, der das vorliegende Konzept trägt",
  ende: "Rosa bleibt damit ein entscheidender Ausgangspunkt, aber nicht der Horizont der Resonanzvernunft.",
  spannung: "epistemologische-wendung-rosa",
};

const REGISTER = new Map<string, AbschnittSpec>([
  [ABSCHNITT_TEIL_V_1_3.id, ABSCHNITT_TEIL_V_1_3],
]);

export function abschnittNachId(id: string): AbschnittSpec | null {
  return REGISTER.get(id) ?? null;
}

export function bekannteAbschnitte(): string[] {
  return [...REGISTER.keys()];
}

/**
 * Chunks vom ersten, der `anfang` enthält, bis zum ersten, der `ende`
 * enthält, einschließlich. Wirft, wenn eine der beiden Stellen fehlt
 * oder die Reihenfolge kippt — dann ist der Abschnitt nicht der Pilot.
 */
export function chunksFuerAbschnitt(
  chunks: AbschnittChunk[],
  abschnitt: AbschnittSpec
): AbschnittChunk[] {
  const imTeil = chunks
    .filter(c => c.part === abschnitt.part)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const anfang = normZitat(abschnitt.anfang);
  const ende = normZitat(abschnitt.ende);
  const start = imTeil.findIndex(c => normZitat(c.text).includes(anfang));
  const end = imTeil.findIndex(c => normZitat(c.text).includes(ende));
  if (start < 0 || end < 0 || end < start) {
    throw new Error(
      `Abschnitt ${abschnitt.id} nicht in den Werk-Chunks gefunden (Anfang ${start}, Ende ${end}). ` +
        `Die Sätze stehen in ebook_content.md; die Chunks unter part „${abschnitt.part}“.`
    );
  }
  return imTeil.slice(start, end + 1);
}

/** Werk-Chunks ohne Embedding. Die Vektoren braucht die Extraktion nicht. */
export function ladeWerkChunks(root = ROOT): AbschnittChunk[] {
  const file = path.join(root, "client/public/werk-chunks.json");
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as {
    chunks: Array<AbschnittChunk & { embedding?: unknown }>;
  };
  return raw.chunks.map(c => ({
    id: c.id,
    part: c.part,
    position: typeof c.position === "number" ? c.position : 0,
    text: c.text,
    ...(c.chapterTitle ? { chapterTitle: c.chapterTitle } : {}),
  }));
}
