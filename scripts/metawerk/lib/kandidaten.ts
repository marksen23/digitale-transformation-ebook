/**
 * kandidaten.ts — Leserfragen als Impuls-Kandidaten vorschlagen.
 *
 * Warum das nötig ist: Die Werkfortschreibung wählt schon selbst die am
 * wenigsten abgedeckte Spannung (`nextTension`). Am anderen Ende der Kette
 * fehlt das Gegenstück — die Impulse. Stand 05.12.2026 liegen 3 Impulse im
 * Metawerk, während der Korpus 154 impuls-fähige Leserfragen trägt, 143 davon
 * in `raw`-Einträgen, die niemand angesehen hat. Die Rückbindung sieht sie
 * nicht (`korpusDocs` filtert auf `approved`/`published`, Schutz vor
 * Echo-Verstärkung, richtig so), und nichts sonst listet sie auf.
 *
 * Was dieses Modul NICHT tut: KI-Sätze als Impulse vorschlagen. Ein Impuls
 * trägt `herkunft: human-impuls`, und `corpusHumanQuestion` nimmt deshalb
 * ausdrücklich die *Leserfrage*, nicht die Antwort. Eine maschinengeschriebene
 * Zeile als humanen Impuls einzuspeisen wäre eine Falschzuschreibung — dieselbe
 * Sorte Fehler, die die Notnagel-Politik mit `servedBy` verhindert. Hier werden
 * nur Fragen vorgeschlagen, die ein Mensch gestellt hat.
 *
 * REINE LOGIK: kein IO, keine Netz-Calls, keine Embeddings. Die Schale liegt in
 * `scripts/metawerk/cli.ts` (`kandidaten`).
 *
 * Die Zuordnung zur Spannung ist eine Wortliste über Frage-Text und
 * Begriffs-Anker des Eintrags. Sie findet, worüber jemand *mit den Wörtern des
 * Werks* gefragt hat — nicht, ob die Frage gut ist. Das Ergebnis ist eine
 * Leseliste zum Auswählen, kein Urteil: welche Frage einen Impuls verdient,
 * entscheidet ein Mensch.
 */
import type { SpannungSpec, SpannungenSpec } from "./spec.js";

/**
 * Endpoints, deren Prompt eine Leserfrage ist. Identisch zu der Liste in
 * `store.ts:corpusHumanQuestion` — ein Kandidat, den diese Funktion später
 * abweist, wäre ein leeres Versprechen. Bewusst OHNE `analyse`,
 * `path-analyse`, `graph-chat` (schematisch erzeugte Prompts) und `enkidu`
 * (Gesprächszug, keine abgeschlossene Frage).
 */
export const IMPULS_ENDPOINTS: readonly string[] = ["dialog", "chapter", "passage"];

/** Kürzere Fragen tragen keinen Impuls — „Und dann?" ist kein Anfang. */
export const MIN_PROMPT_LENGTH = 40;

/**
 * Obergrenze. Über 600 Zeichen sind die Prompts im Korpus fast immer
 * eingefügte Textblöcke mit einer Frage am Ende, kein Impuls. Gemessen am
 * Bestand (05.12.2026): Median 168, p75 201, p90 491 Zeichen — die Grenze
 * schneidet 14 Ausreißer weg, keine ausgeführte Frage.
 */
export const MAX_PROMPT_LENGTH = 600;

/** Nummerierter Anfang („3. Diese Triade…") — eingefügter Listenpunkt. */
const NUMMERIERT = /^\s*\d+[.)]\s/;

/**
 * Deixis am Anfang: der Prompt setzt einen vorangehenden Text fort, den das
 * Metawerk nicht mitnimmt. Als Impuls wäre er ein Fragment.
 */
const SETZT_FORT =
  /^(Diese[rsnm]?|Dies|Jene[rsnm]?|Dabei|Damit|Somit|Daraus|Darin|Deshalb|Daher|So steht|Für das Verständnis)\b/;

/**
 * Fragewörter. Ein Prompt mit „?" ist noch keine Frage — im Korpus stehen
 * Behauptungsblöcke, die irgendwo ein Fragezeichen tragen. Geprüft wird der
 * Satz, der das Fragezeichen trägt.
 */
const FRAGEWORT =
  /\b(wie|was|warum|wieso|weshalb|inwiefern|inwieweit|woran|wodurch|wovon|worin|wozu|wann|wer|wem|wen|wessen|welche[rsnm]?|ob|kann|könnte|ist|sind|lässt|bleibt|gibt|muss|müsste|darf|soll|sollte|hat|haben|wird|würde)\b/i;

/** Der Satz, der das Fragezeichen trägt (der letzte davon). */
export function fragesatz(text: string): string | null {
  const treffer = text
    .split(/(?<=[.!?])\s+/)
    .filter((satz) => satz.includes("?"));
  return treffer.length > 0 ? treffer[treffer.length - 1] : null;
}

/** Eintrag-Form, die die Auswahl braucht (Teilmenge des Index-Schemas). */
export interface KandidatQuelle {
  id: string;
  endpoint?: string;
  status?: string;
  prompt?: string;
  nodeIds?: string[];
  is_master?: boolean;
  /** Der Index schreibt `contextMeta` (camelCase), die MD-Dateien `context_meta`. */
  contextMeta?: { origin?: string } | null;
  context_meta?: { origin?: string } | null;
}

export type AblehnungsGrund =
  | "endpoint-kein-leser-impuls"
  | "master-synthese"
  | "redaktionelle-anschlussfrage"
  | "verworfener-eintrag"
  | "zu-kurz"
  | "zu-lang"
  | "keine-frage"
  | "kein-fragesatz"
  | "eingefuegter-textblock"
  | "setzt-vorangehendes-fort"
  | "dublette"
  | "schon-impuls";

export interface ImpulsKandidat {
  /** Korpus-ID — direkt verwendbar: `pnpm metawerk impuls --aus-korpus <id>`. */
  entryId: string;
  endpoint: string;
  status: string;
  frage: string;
  /** Spannungen, in denen die Frage sich bewegt (kann leer sein). */
  spannungen: string[];
  /** Je Spannung die Treffer, die zur Zuordnung führten — macht sie prüfbar. */
  belege: Record<string, string[]>;
  /** Spannungen dieser Frage, die noch keine Bestimmung abdeckt. */
  offeneSpannungen: string[];
  /** Begriffs-Anker des Eintrags, soweit vorhanden. */
  nodeIds: string[];
  rang: number;
}

export interface KandidatenStats {
  quellen: number;
  kandidaten: number;
  abgelehnt: Record<string, number>;
  nachStatus: Record<string, number>;
  nachEndpoint: Record<string, number>;
  /** Wie viele Kandidaten je Spannung — zeigt, wo der Korpus nichts hergibt. */
  jeSpannung: Record<string, number>;
  ohneSpannung: number;
}

export interface KandidatenErgebnis {
  kandidaten: ImpulsKandidat[];
  stats: KandidatenStats;
}

/** Normalform für das Dubletten-Erkennen: nur Buchstaben, klein, gekappt. */
export function frageSignatur(text: string): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/[^\wäöüß]+/g, "")
    .slice(0, 120);
}

/**
 * Treffer einer Spannung in einer Frage: Schlüsselwörter im Text (ohne
 * Rücksicht auf Groß-/Kleinschreibung, an Wortgrenzen, damit „Faltung" nicht
 * in „Entfaltungsweise" zufällig trifft) plus Begriffs-Anker des Eintrags.
 */
export function spannungsTreffer(
  spannung: SpannungSpec,
  frage: string,
  nodeIds: readonly string[],
): string[] {
  const treffer: string[] = [];
  const hay = frage.toLowerCase();
  for (const wort of spannung.schluesselwoerter ?? []) {
    const w = wort.toLowerCase();
    // Mehrwort-Schlüssel („ohne Intentionalität") als Teilzeichenkette, einzelne
    // Wörter an der Wortgrenze. `\b` versagt vor Umlauten nicht, wohl aber nach
    // ihnen, deshalb der explizite Folgeklasse-Ausdruck.
    const hit = w.includes(" ")
      ? hay.includes(w)
      : new RegExp(`(^|[^\\wäöüß])${escapeRe(w)}`, "u").test(hay);
    if (hit) treffer.push(wort);
  }
  for (const begriff of spannung.begriffe ?? []) {
    if (nodeIds.includes(begriff)) treffer.push(`begriff:${begriff}`);
  }
  return treffer;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Wählt und ordnet Impuls-Kandidaten.
 *
 * Reihenfolge (absteigend wichtig):
 *   1. Fragen, die eine noch unabgedeckte Spannung berühren — dort fehlt dem
 *      Werk die Fortschreibung, dort nützt ein Impuls am meisten.
 *   2. Stärke der Belege (Zahl der Treffer).
 *   3. Länge der Frage, als schwaches Maß für Ausgeführtheit.
 *   4. Korpus-ID, damit die Ausgabe zwischen Läufen stabil bleibt.
 *
 * Der Status des Eintrags geht NICHT ein: die Frage eines `raw`-Eintrags ist
 * so menschlich wie die eines veröffentlichten. Er wird nur mitgeführt, damit
 * sichtbar bleibt, woher sie kommt.
 */
export function waehleKandidaten(
  quellen: readonly KandidatQuelle[],
  spec: SpannungenSpec,
  opts: {
    /** Abdeckung je Spannung aus `tensionCoverage`. 0 = keine Bestimmung. */
    abdeckung?: Map<string, number>;
    /** Texte bestehender Impulse — ihre Fragen tauchen nicht wieder auf. */
    vorhandeneImpulse?: readonly string[];
    /** Nur Kandidaten dieser Spannung. */
    nurSpannung?: string;
  } = {},
): KandidatenErgebnis {
  const abgelehnt: Record<string, number> = {};
  const nachStatus: Record<string, number> = {};
  const nachEndpoint: Record<string, number> = {};
  const jeSpannung: Record<string, number> = {};
  const ablehnen = (grund: AblehnungsGrund): void => {
    abgelehnt[grund] = (abgelehnt[grund] ?? 0) + 1;
  };

  const vorhanden = new Set((opts.vorhandeneImpulse ?? []).map(frageSignatur));
  const gesehen = new Set<string>();
  const roh: ImpulsKandidat[] = [];

  for (const q of quellen) {
    const frage = (q.prompt ?? "").trim();
    const meta = q.contextMeta ?? q.context_meta ?? null;
    if (!IMPULS_ENDPOINTS.includes(q.endpoint ?? "")) {
      ablehnen("endpoint-kein-leser-impuls");
      continue;
    }
    if (q.is_master) {
      ablehnen("master-synthese");
      continue;
    }
    if (meta?.origin === "editorial") {
      ablehnen("redaktionelle-anschlussfrage");
      continue;
    }
    if (q.status === "rejected") {
      ablehnen("verworfener-eintrag");
      continue;
    }
    if (frage.length < MIN_PROMPT_LENGTH) {
      ablehnen("zu-kurz");
      continue;
    }
    if (frage.length > MAX_PROMPT_LENGTH) {
      ablehnen("zu-lang");
      continue;
    }
    if (!frage.includes("?")) {
      ablehnen("keine-frage");
      continue;
    }
    if (NUMMERIERT.test(frage)) {
      ablehnen("eingefuegter-textblock");
      continue;
    }
    if (SETZT_FORT.test(frage)) {
      ablehnen("setzt-vorangehendes-fort");
      continue;
    }
    const fs = fragesatz(frage);
    if (!fs || !FRAGEWORT.test(fs)) {
      ablehnen("kein-fragesatz");
      continue;
    }
    const sig = frageSignatur(frage);
    if (vorhanden.has(sig)) {
      ablehnen("schon-impuls");
      continue;
    }
    if (gesehen.has(sig)) {
      ablehnen("dublette");
      continue;
    }

    const nodeIds = q.nodeIds ?? [];
    const belege: Record<string, string[]> = {};
    for (const s of spec.spannungen) {
      const treffer = spannungsTreffer(s, frage, nodeIds);
      if (treffer.length > 0) belege[s.id] = treffer;
    }
    const spannungen = Object.keys(belege);
    if (opts.nurSpannung && !spannungen.includes(opts.nurSpannung)) continue;

    gesehen.add(sig);
    const offeneSpannungen = spannungen.filter((id) => (opts.abdeckung?.get(id) ?? 0) === 0);
    const status = q.status ?? "unknown";
    const endpoint = q.endpoint ?? "unknown";
    nachStatus[status] = (nachStatus[status] ?? 0) + 1;
    nachEndpoint[endpoint] = (nachEndpoint[endpoint] ?? 0) + 1;
    for (const id of spannungen) jeSpannung[id] = (jeSpannung[id] ?? 0) + 1;

    roh.push({
      entryId: q.id,
      endpoint,
      status,
      frage,
      spannungen,
      belege,
      offeneSpannungen,
      nodeIds,
      rang: 0,
    });
  }

  // Belegstärke NUR in den offenen Spannungen — Treffer in einer längst
  // abgedeckten Spannung sollen eine Frage nicht nach vorn schieben.
  const belegStaerke = (k: ImpulsKandidat): number =>
    k.offeneSpannungen.reduce((sum, id) => sum + (k.belege[id]?.length ?? 0), 0);

  // Nicht nach der ZAHL der offenen Spannungen ordnen: ein langer, vager Text
  // trifft mehr Schlüsselwörter und stieg dadurch auf (beobachtet im ersten
  // Lauf, 05.12.2026, Rang 1 war ein eingefügter Textblock). Erst „berührt
  // überhaupt eine offene Spannung", dann FOKUS — wenige Spannungen heißt
  // zugespitzt, und eine zugespitzte Frage trägt den besseren Impuls. Die
  // Länge geht nicht mehr ein, sie belohnte nur die Blöcke.
  roh.sort(
    (a, b) =>
      Number(b.offeneSpannungen.length > 0) - Number(a.offeneSpannungen.length > 0) ||
      a.spannungen.length - b.spannungen.length ||
      belegStaerke(b) - belegStaerke(a) ||
      a.entryId.localeCompare(b.entryId),
  );
  roh.forEach((k, i) => {
    k.rang = i + 1;
  });

  return {
    kandidaten: roh,
    stats: {
      quellen: quellen.length,
      kandidaten: roh.length,
      abgelehnt,
      nachStatus,
      nachEndpoint,
      jeSpannung,
      ohneSpannung: roh.filter((k) => k.spannungen.length === 0).length,
    },
  };
}
