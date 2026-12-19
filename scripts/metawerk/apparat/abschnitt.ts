/**
 * abschnitt.ts — welcher Werkabschnitt extrahiert wird.
 *
 * Der Pilot ist Teil V, 1.3: die vierfache Abgrenzung gegenüber Rosa.
 * Im Chunk-Index haben die Teile keine Unterabschnitts-IDs. Die Grenzen
 * sind die ersten und letzten Sätze des Abschnitts, nicht eine
 * eingefrorene Liste von Chunk-IDs. Ändert sich die Segmentierung,
 * wandert der Abschnitt mit, solange die Sätze im Text stehen.
 *
 * M6: je Spannung ein Default-Abschnitt, damit Extraktion nicht mehr
 * nur den Pilot kennt. `--abschnitt teil-v-1.3` bleibt der Default,
 * wenn weder Abschnitt noch Spannung gesetzt sind.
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

export const ABSCHNITT_TEIL_VII_ANTWORT: AbschnittSpec = {
  id: "teil-vii-antwortfaehigkeit",
  titel: "Teil VII — Antwortfähigkeit ohne Intentionalität",
  part: "teil7",
  anfang: "Antwortfähigkeit ohne Intentionalität — das ist ein ontologischer Neologismus, den die traditionelle Philosophie nicht kennt.",
  ende: "von menschlicher Intention und maschineller Responsivität.",
  spannung: "antwortfaehigkeit-ohne-intentionalitaet",
};

export const ABSCHNITT_TEIL_V_SCHATTENLICHT: AbschnittSpec = {
  id: "teil-v-schattenlicht",
  titel: "Teil V — Schattenlicht-Prinzip und Weltfaltung",
  part: "teil5",
  anfang: "Die Resonanzvernunft operiert nach dem Schattenlicht-Prinzip",
  ende: "nicht Addition von Wissen, sondern Explikation von Latentem",
  spannung: "schattenlicht-weltfaltung",
};

export const ABSCHNITT_TEIL_VI_IMPERATIV: AbschnittSpec = {
  id: "teil-vi-resonanzimperativ",
  titel: "Teil VI — Resonanzimperativ und Kritik resonanzverhindernder Strukturen",
  part: "teil6",
  anfang: "eine Kritik der resonanzverhindernden Strukturen (was Resonanz systematisch blockiert)",
  ende: "Er verlangt eine Veränderung der Strukturen, nicht nur der Haltungen.",
  spannung: "resonanzimperativ-kritik",
};

export const ABSCHNITT_TEIL_VII_ONTOLOGIE: AbschnittSpec = {
  id: "teil-vii-relationale-ontologie",
  titel: "Teil VII — Relationale Ontologie mit expliziter Asymmetrie",
  part: "teil7",
  anfang: "Die westliche Philosophie ist — bei aller Vielfalt ihrer Traditionen — überwiegend substanzontologisch orientiert.",
  ende: "Beide sind relational konstituiert, aber in ontologisch verschiedenen Modi.",
  spannung: "relationale-ontologie-asymmetrie",
};

const REGISTER = new Map<string, AbschnittSpec>([
  [ABSCHNITT_TEIL_V_1_3.id, ABSCHNITT_TEIL_V_1_3],
  [ABSCHNITT_TEIL_VII_ANTWORT.id, ABSCHNITT_TEIL_VII_ANTWORT],
  [ABSCHNITT_TEIL_V_SCHATTENLICHT.id, ABSCHNITT_TEIL_V_SCHATTENLICHT],
  [ABSCHNITT_TEIL_VI_IMPERATIV.id, ABSCHNITT_TEIL_VI_IMPERATIV],
  [ABSCHNITT_TEIL_VII_ONTOLOGIE.id, ABSCHNITT_TEIL_VII_ONTOLOGIE],
]);

/** Default-Abschnitt je Spannungs-ID. Der Pilot bleibt teil-v-1.3. */
const ABSCHNITT_FUER_SPANNUNG = new Map<string, string>([
  ["antwortfaehigkeit-ohne-intentionalitaet", ABSCHNITT_TEIL_VII_ANTWORT.id],
  ["epistemologische-wendung-rosa", ABSCHNITT_TEIL_V_1_3.id],
  ["schattenlicht-weltfaltung", ABSCHNITT_TEIL_V_SCHATTENLICHT.id],
  ["resonanzimperativ-kritik", ABSCHNITT_TEIL_VI_IMPERATIV.id],
  ["relationale-ontologie-asymmetrie", ABSCHNITT_TEIL_VII_ONTOLOGIE.id],
]);

export function abschnittNachId(id: string): AbschnittSpec | null {
  return REGISTER.get(id) ?? null;
}

export function bekannteAbschnitte(): string[] {
  return [...REGISTER.keys()];
}

export function abschnittFuerSpannung(spannung: string): AbschnittSpec | null {
  const id = ABSCHNITT_FUER_SPANNUNG.get(spannung);
  return id ? abschnittNachId(id) : null;
}

export function spannungFuerAbschnitt(abschnittId: string): string | null {
  return abschnittNachId(abschnittId)?.spannung ?? null;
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
