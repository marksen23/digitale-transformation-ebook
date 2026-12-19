/**
 * literatur.ts — Startliste der Literaturpflege (M6, E8).
 *
 * Gleicht die keyWorks aus philosophyMap.ts gegen den vorhandenen
 * Literaturapparat ab. Erfindet keine DOI, keine ISBN und keine Stelle.
 * `geprueft_von` und die Stellenangabe bleiben einem Menschen vorbehalten.
 * Reines Lesen: schreibt keine Quelle.
 */
import { PHILOSOPHERS, type Philosopher } from "../../../client/src/data/philosophyMap.js";
import type { QuelleRecord } from "./schema.js";

export type LiteraturStand = "fehlend" | "ungeprueft" | "geprueft";

export interface KeyWorkEintrag {
  philosoph: string;
  name: string;
  titel: string;
  jahr: number;
}

export interface LiteraturListenEintrag extends KeyWorkEintrag {
  stand: LiteraturStand;
  quelle: string | null;
  status: string | null;
  hatKennung: boolean;
  hatStelle: boolean;
  hatGeprueftVon: boolean;
}

export interface LiteraturBericht {
  art: "literatur-startliste";
  fassung: 1;
  keyWorks: number;
  fehlend: LiteraturListenEintrag[];
  ungeprueft: LiteraturListenEintrag[];
  geprueft: LiteraturListenEintrag[];
}

function werkSchluessel(philosoph: string, titel: string, jahr: number): string {
  return `${philosoph}\0${titel}\0${jahr}`;
}

/** Alle keyWorks der Karte, stabil nach Philosoph-ID, Jahr, Titel. */
export function alleKeyWorks(philosophen: readonly Philosopher[] = PHILOSOPHERS): KeyWorkEintrag[] {
  const out: KeyWorkEintrag[] = [];
  for (const p of philosophen) {
    for (const w of p.keyWorks ?? []) {
      out.push({ philosoph: p.id, name: p.name, titel: w.title, jahr: w.year });
    }
  }
  return out.sort(
    (a, b) =>
      a.philosoph.localeCompare(b.philosoph) ||
      a.jahr - b.jahr ||
      a.titel.localeCompare(b.titel)
  );
}

function hatKennung(q: QuelleRecord): boolean {
  return Boolean(q.doi?.trim() || q.isbn?.trim());
}

function hatStelle(q: QuelleRecord): boolean {
  return Boolean(q.stelle?.angabe?.trim() && q.stelle?.bestaetigt_von?.trim());
}

function hatGeprueftVon(q: QuelleRecord): boolean {
  return Boolean(q.geprueft_von?.trim());
}

function istGeprueft(q: QuelleRecord): boolean {
  if (q.status !== "geprueft" && q.status !== "aufgenommen") return false;
  return hatKennung(q) && hatStelle(q) && hatGeprueftVon(q);
}

/**
 * Eine Quelle deckt ein keyWork, wenn philosoph, titel und jahr stimmen.
 * Mehrere Quellen zum selben Werk: die am weitesten geprüfte zählt.
 */
export function literaturStartliste(
  quellen: readonly QuelleRecord[],
  philosophen: readonly Philosopher[] = PHILOSOPHERS
): LiteraturBericht {
  const literatur = quellen.filter(q => q.typ === "literatur" && q.status !== "verworfen");
  const nachWerk = new Map<string, QuelleRecord[]>();
  for (const q of literatur) {
    if (!q.philosoph || !q.titel || typeof q.jahr !== "number") continue;
    const k = werkSchluessel(q.philosoph, q.titel, q.jahr);
    const liste = nachWerk.get(k) ?? [];
    liste.push(q);
    nachWerk.set(k, liste);
  }

  const fehlend: LiteraturListenEintrag[] = [];
  const ungeprueft: LiteraturListenEintrag[] = [];
  const geprueft: LiteraturListenEintrag[] = [];

  for (const werk of alleKeyWorks(philosophen)) {
    const treffer = nachWerk.get(werkSchluessel(werk.philosoph, werk.titel, werk.jahr)) ?? [];
    treffer.sort((a, b) => a.id.localeCompare(b.id));
    const beste = treffer.find(istGeprueft) ?? treffer[0] ?? null;
    const eintrag: LiteraturListenEintrag = {
      ...werk,
      stand: !beste ? "fehlend" : istGeprueft(beste) ? "geprueft" : "ungeprueft",
      quelle: beste?.id ?? null,
      status: beste?.status ?? null,
      hatKennung: beste ? hatKennung(beste) : false,
      hatStelle: beste ? hatStelle(beste) : false,
      hatGeprueftVon: beste ? hatGeprueftVon(beste) : false,
    };
    if (eintrag.stand === "fehlend") fehlend.push(eintrag);
    else if (eintrag.stand === "geprueft") geprueft.push(eintrag);
    else ungeprueft.push(eintrag);
  }

  return {
    art: "literatur-startliste",
    fassung: 1,
    keyWorks: fehlend.length + ungeprueft.length + geprueft.length,
    fehlend,
    ungeprueft,
    geprueft,
  };
}

export function literaturBerichtText(b: LiteraturBericht): string {
  const zeilen = [
    `Literatur-Startliste (philosophyMap.ts) — ${b.keyWorks} keyWorks`,
    `  fehlend:     ${b.fehlend.length}`,
    `  ungeprüft:   ${b.ungeprueft.length}`,
    `  geprüft:     ${b.geprueft.length}`,
    "",
    "E8: keine DOI, keine ISBN, keine Stelle wird hier erfunden.",
    "geprueft_von und die Stellenangabe setzt nur ein Mensch.",
    "Ungeprüfte Verweise bestehen validate nicht, sobald jemand geprueft setzt.",
    "",
  ];
  const block = (titel: string, liste: LiteraturListenEintrag[]) => {
    zeilen.push(`## ${titel}`);
    if (!liste.length) {
      zeilen.push("  —");
      zeilen.push("");
      return;
    }
    for (const e of liste) {
      const quelle = e.quelle ? ` · ${e.quelle} (${e.status})` : "";
      zeilen.push(`  ${e.philosoph} · ${e.titel} (${e.jahr})${quelle}`);
    }
    zeilen.push("");
  };
  block("Fehlend — noch keine Quelle im Apparat", b.fehlend);
  block("Ungeprüft — Startliste, kein Beleg", b.ungeprueft);
  block("Geprüft — Kennung, Stelle, geprueft_von", b.geprueft);
  return zeilen.join("\n");
}

export function literaturBerichtJson(b: LiteraturBericht): string {
  return `${JSON.stringify(b, null, 2)}\n`;
}
