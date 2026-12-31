/**
 * Leser-Lauf: Auswahl, Auftrag an das Schreibmodell und Prüfung der Texte.
 * Rein, ohne IO. Der Ablauf steht in scripts/leser-lauf.ts.
 *
 * Form eines Laufs, abgelesen an den Läufen vom 15., 16. und 19.12.2026:
 * Analysen, weitergedachte offene Fragen, Pfade, zwei freie Fragen ans
 * Begriffsnetz, je eine Kapitel-, Passagen- und Enkidu-Frage.
 */
import { UNTRUSTED_RULE, wrapUntrusted } from "../../server/lib/promptSafety.js";

export interface Begriff { id: string; fullLabel: string; description: string }
export interface Kante { source: string; target: string }
export interface KorpusEintrag { id?: string; response?: string; endpoint: string; anchor: string; nodeIds?: string[]; status?: string; prompt?: string; ts?: string }
export interface OffeneFrage { sourceId?: string; question: string; anchor: string; answered: boolean; followUp?: boolean; ts?: string }
export interface Textstelle { id: string; chapter: string; chapterTitle: string; text: string }

export interface LaufQuellen {
  begriffe: Begriff[];
  kanten: Kante[];
  eintraege: KorpusEintrag[];
  fragen: OffeneFrage[];
  stellen: Textstelle[];
}

export type SchrittArt = "analyse" | "pfad" | "dialog" | "graph-chat" | "kapitel" | "passage" | "enkidu";

export interface Schritt {
  id: string;
  art: SchrittArt;
  route: string;
  /** Anker, unter dem der Server den Eintrag ablegt. */
  anker: string;
  /** Fester Teil der Anfrage; der Lesertext kommt über textFeld dazu. */
  body: Record<string, unknown>;
  /** Nur Schritte mit Lesertext haben Rolle und Stoff. */
  rolle?: string;
  stoff?: string;
}

export const ANZAHL = { paare: 2, triaden: 2, dialog: 5, pfade: 2, graphChat: 2 } as const;
/** Ab so vielen Einträgen am selben Dialog-Anker wächst nur noch eine Serie. */
export const DIALOG_ANKER_MAX = 3;
/** Der Server protokolliert von einer Passagen-Frage nur 200 Zeichen. */
export const PASSAGE_TEXT_MAX = 190;
const TEXT_MIN = 40;
const TEXT_MAX = 900;
const PFAD_MIN = 3;
const PFAD_MAX = 5;

export const ROLLEN = [
  "Lehrkraft für Ethik an einer Gesamtschule",
  "Studentin, die eine Masterarbeit in Philosophie schreibt",
  "Seelsorger in einem Krankenhaus",
  "Entwicklerin von KI-Systemen",
  "Pflegekraft im Nachtdienst",
  "Journalist, der über Technik schreibt",
  "Informatiker im Ruhestand, der dem Werk skeptisch gegenübersteht",
  "Mutter von zwei Jugendlichen",
  "Musikerin in einem Orchester",
  "Richter an einem Amtsgericht",
  "Angestellter, dessen Arbeit gerade automatisiert wird",
  "Übersetzerin für literarische Texte",
] as const;

/** Gleicher Tag und gleicher Korpus ergeben denselben Plan. */
export function zufall(seed: string): () => number {
  let h = 2166136261;
  for (const c of Array.from(seed)) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function kuerzesterPfad(nachbarn: Map<string, string[]>, von: string, nach: string, gesperrt: Set<string>): string[] | null {
  const vorher = new Map<string, string | null>([[von, null]]);
  const reihe = [von];
  for (let i = 0; i < reihe.length; i++) {
    const hier = reihe[i];
    if (hier === nach) {
      const pfad: string[] = [];
      for (let c: string | null = nach; c !== null; c = vorher.get(c) ?? null) pfad.unshift(c);
      return pfad;
    }
    for (const n of nachbarn.get(hier) ?? []) {
      if (vorher.has(n) || gesperrt.has(n)) continue;
      vorher.set(n, hier);
      reihe.push(n);
    }
  }
  return null;
}

/** Kürzester Weg und ein zweiter, der dessen Zwischenstationen meidet. */
export function pfadPaar(kanten: Kante[], von: string, nach: string): { shortest: string[]; surprising?: string[] } | null {
  const nachbarn = new Map<string, string[]>();
  for (const { source, target } of kanten) {
    nachbarn.set(source, [...(nachbarn.get(source) ?? []), target]);
    nachbarn.set(target, [...(nachbarn.get(target) ?? []), source]);
  }
  const passt = (p: string[] | null): p is string[] => p !== null && p.length >= PFAD_MIN && p.length <= PFAD_MAX;
  const shortest = kuerzesterPfad(nachbarn, von, nach, new Set());
  if (!passt(shortest)) return null;
  const surprising = kuerzesterPfad(nachbarn, von, nach, new Set(shortest.slice(1, -1)));
  return passt(surprising) ? { shortest, surprising } : { shortest };
}

/**
 * Ganze Sätze vom Anfang der Stelle, höchstens max Zeichen.
 *
 * Das Ergebnis ist immer ein wörtlicher Anfang des Textes: der Server nimmt
 * eine Markierung nur an, wenn sie so im Kapitel steht. Bis zum 31.12.2026
 * setzte die Funktion gefundene Sätze neu zusammen und verlor dabei, was
 * zwischen zwei Treffern stand — bei „(„Was antwortet?“). Diese …" den Punkt
 * nach der Klammer. Ein Satz endet erst, wo Leerraum oder das Textende folgt,
 * also nicht mitten in „3.3".
 */
export function ersteSaetze(text: string, max: number): string {
  const ende = /[.!?]+["“”»«)]*[.!?]*(?=\s|$)/g;
  let schnitt = 0;
  for (let m = ende.exec(text); m; m = ende.exec(text)) {
    const bis = m.index + m[0].length;
    if (text.slice(0, bis).trim().length > max) break;
    schnitt = bis;
  }
  return text.slice(0, schnitt).trim();
}

/** Stellt den Lauf zusammen: zuerst, was im Korpus am wenigsten vorkommt. */
export function planeLauf(q: LaufQuellen, seed: string): Schritt[] {
  const wuerfel = zufall(seed);
  const lebend = q.eintraege.filter(e => e.status !== "rejected");
  const ankerZahl = new Map<string, number>();
  const begriffZahl = new Map<string, number>(q.begriffe.map(b => [b.id, 0]));
  for (const e of lebend) {
    ankerZahl.set(e.anchor, (ankerZahl.get(e.anchor) ?? 0) + 1);
    // Zwischenstationen eines Pfads hat niemand gewählt (vgl. toOccasions).
    if (e.endpoint === "path-analyse") continue;
    for (const id of e.nodeIds ?? []) if (begriffZahl.has(id)) begriffZahl.set(id, (begriffZahl.get(id) ?? 0) + 1);
  }
  const vergeben = new Set(q.eintraege.map(e => e.anchor));
  const label = new Map(q.begriffe.map(b => [b.id, b]));
  const zeige = (id: string) => `${label.get(id)?.fullLabel ?? id}: ${label.get(id)?.description ?? ""}`;

  /** Seltenste zuerst; bei Gleichstand entscheidet der Würfel. */
  const seltenste = <T>(liste: T[], zahl: (x: T) => number): T[] =>
    liste.map(x => ({ x, z: zahl(x), w: wuerfel() })).sort((a, b) => a.z - b.z || a.w - b.w).map(o => o.x);
  const mischen = <T>(liste: T[]): T[] => seltenste(liste, () => 0);

  // Jeder Begriff kommt höchstens einmal pro Lauf in eine gewählte Gruppe.
  let vorrat = seltenste(q.begriffe.map(b => b.id), id => begriffZahl.get(id) ?? 0);
  /** Ein seltener Begriff plus zufällige Partner. Der Anker ist immer neu. */
  const gruppe = (groesse: number, art: string): string[] | null => {
    const kopf = vorrat[0];
    if (!kopf) return null;
    for (let versuch = 0; versuch < 50; versuch++) {
      const ids = [kopf, ...mischen(vorrat.slice(1)).slice(0, groesse - 1)].sort();
      if (ids.length < groesse) return null;
      if (vergeben.has(`${art}:${ids.join("+")}`)) continue;
      vorrat = vorrat.filter(id => !ids.includes(id));
      return ids;
    }
    vorrat = vorrat.slice(1);
    return null;
  };

  const schritte: Schritt[] = [];
  const dazu = (s: Omit<Schritt, "id">) => schritte.push({ id: `s${schritte.length + 1}`, ...s });
  const rollen = mischen([...ROLLEN]);
  let r = 0;
  const rolle = () => rollen[r++ % rollen.length];

  for (const groesse of [...Array<number>(ANZAHL.paare).fill(2), ...Array<number>(ANZAHL.triaden).fill(3)]) {
    const ids = gruppe(groesse, "analyse");
    if (ids) dazu({ art: "analyse", route: "/api/analyse-cluster", anker: `analyse:${ids.join("+")}`, body: { nodes: ids.map(id => ({ id })) } });
  }

  let pfade = 0;
  for (const von of [...vorrat]) {
    if (pfade >= ANZAHL.pfade) break;
    if (!vorrat.includes(von)) continue;
    for (const nach of mischen(vorrat.filter(id => id !== von))) {
      const anker = `path-analyse:${[von, nach].sort().join("+")}`;
      if (vergeben.has(anker)) continue;
      const wege = pfadPaar(q.kanten, von, nach);
      if (!wege) continue;
      dazu({ art: "pfad", route: "/api/analyse-path", anker, body: { ...wege, from: von, to: nach } });
      vorrat = vorrat.filter(id => id !== von && id !== nach);
      pfade++;
      break;
    }
  }

  // Echte offene Fragen vor Anschlussfragen, ältere vor jüngeren.
  const offen = q.fragen
    .filter(f => !f.answered)
    .sort((a, b) => Number(a.followUp ?? false) - Number(b.followUp ?? false) || (a.ts ?? "").localeCompare(b.ts ?? ""));
  const dialogAnker = new Set<string>();
  for (const f of offen) {
    if (dialogAnker.size >= ANZAHL.dialog) break;
    const teile = f.anchor.slice(f.anchor.indexOf(":") + 1).split("+");
    if (!f.anchor.includes(":") || !teile.every(id => label.has(id))) continue;
    const anker = `dialog:${teile.join("+")}`;
    if (dialogAnker.has(anker) || (ankerZahl.get(anker) ?? 0) >= DIALOG_ANKER_MAX) continue;
    dialogAnker.add(anker);
    // „Welche der beiden Routen …“ versteht ohne den Ausgangstext niemand,
    // weder das Schreibmodell noch der Server. Er geht als Faden mit.
    const quelle = f.sourceId ? lebend.find(e => e.id === f.sourceId) : undefined;
    const thread = quelle?.prompt && quelle.response
      ? [{ role: "frage", text: quelle.prompt }, { role: "antwort", text: quelle.response }]
      : [];
    dazu({
      art: "dialog", route: "/api/weiterdenken", anker,
      body: { question: f.question, focus: teile.join("+"), focusedNodeIds: teile, thread },
      rolle: rolle(), stoff: `${thread.length > 0 ? `Vorausgegangen:\n${quelle?.prompt?.slice(0, 400)}\n…${quelle?.response?.slice(-1200)}\n\n` : ""}Offene Frage:\n${f.question}`,
    });
  }

  for (let i = 0; i < ANZAHL.graphChat; i++) {
    const ids = vorrat.splice(0, 2);
    if (ids.length < 2) break;
    dazu({ art: "graph-chat", route: "/api/graph-chat", anker: "graph", body: {}, rolle: rolle(), stoff: ids.map(zeige).join("\n") });
  }

  const erzaehlt = q.stellen.filter(s => /^(band\d-(kap\d+|prolog|epilog)|teil\d+)$/.test(s.chapter));
  const kapitel = seltenste(Array.from(new Set(erzaehlt.map(s => s.chapter))), id => ankerZahl.get(`chapter:${id}`) ?? 0)[0];
  if (kapitel) {
    const text = erzaehlt.filter(s => s.chapter === kapitel);
    dazu({
      art: "kapitel", route: "/api/ask", anker: `chapter:${kapitel}`, body: { chapterId: kapitel },
      // Der Server legt der Antwort den Kapitelanfang zugrunde, also auch hier.
      rolle: rolle(), stoff: `Kapitel „${text[0].chapterTitle}“, Anfang:\n${text.map(s => s.text).join(" ").slice(0, 2500)}`,
    });
  }

  const stelle = seltenste(
    erzaehlt.filter(s => s.chapter !== kapitel && ersteSaetze(s.text, 480).length >= 80),
    s => ankerZahl.get(`passage:${s.id.slice(0, 8)}`) ?? 0,
  )[0];
  if (stelle) {
    const markiert = ersteSaetze(stelle.text, 480);
    dazu({
      art: "passage", route: "/api/passage-resonanz", anker: `passage:${stelle.id.slice(0, 8)}`,
      body: { chunkId: stelle.id, selectedText: markiert, mode: "frei" },
      rolle: rolle(), stoff: `Markierte Stelle aus „${stelle.chapterTitle}“:\n${markiert}`,
    });
  }

  const thema = vorrat[0] ?? q.begriffe[0]?.id;
  if (thema) dazu({ art: "enkidu", route: "/api/enkidu", anker: "enkidu", body: {}, rolle: rolle(), stoff: zeige(thema) });
  return schritte;
}

/** Fertige Anfrage. Wirft, wenn ein Lesertext fehlt: so geht nichts leer hinaus. */
export function anfrage(s: Schritt, text?: string): Record<string, unknown> {
  if (s.art === "analyse" || s.art === "pfad") return s.body;
  if (!text) throw new Error(`${s.id} (${s.art}): Lesertext fehlt`);
  switch (s.art) {
    case "dialog": return { ...s.body, userAnswer: text };
    case "graph-chat": return { message: text };
    case "kapitel": return { ...s.body, question: text };
    case "passage": return { ...s.body, userPrompt: text };
    case "enkidu": return { messages: [{ role: "user", content: text }] };
  }
}

const AUFGABE: Record<Exclude<SchrittArt, "analyse" | "pfad">, string> = {
  dialog: "Antworte auf die offene Frage mit einem eigenen Standpunkt aus deinem Alltag, zwei bis vier Sätze. Widersprich, wo du anderer Meinung bist. Stelle keine Gegenfrage.",
  "graph-chat": "Stelle eine Frage dazu, wie das Werk diese Begriffe unterscheidet oder verbindet, ein bis drei Sätze, am Ende ein Fragezeichen.",
  kapitel: "Stelle eine Frage zu diesem Kapitel, die dich in deinem Beruf oder Leben wirklich betrifft, zwei bis drei Sätze, am Ende ein Fragezeichen.",
  passage: `Stelle eine Frage zu genau dieser Stelle, am Ende ein Fragezeichen. Höchstens ${PASSAGE_TEXT_MAX} Zeichen, Leerzeichen mitgezählt.`,
  enkidu: "Sprich die Figur Enkidu, eine KI, mit Du an und stelle ihr eine persönliche Frage, die das Thema berührt, ein bis drei Sätze, am Ende ein Fragezeichen.",
};

export const SCHREIB_SYSTEM = `Du schreibst, was Leser eines philosophischen Werks über Mensch und Maschine in ein Eingabefeld tippen würden. Zu jeder Aufgabe bekommst du eine Rolle und den Stoff.

Regeln:
- Deutsch, natürliche Sprache, aus der Rolle heraus. Die Rolle prägt Blick und Beispiel und wird höchstens beiläufig genannt.
- Ein konkreter Anlass statt allgemeiner Betrachtung. Einfache Wörter, keine Nachahmung des Werktons.
- Kein Lob, keine Anrede, keine Einleitung wie „Zu Ihrer Frage“. Wiederhole den Stoff nicht.
- Nenne keine echten Personen, Firmen oder Zahlen und erfinde keine Zitate aus dem Werk.
- Jeder Text beginnt anders und endet mit einem vollständigen Satz.

${UNTRUSTED_RULE}

Antworte nur mit einem JSON-Array: [{"id": "s1", "text": "…"}, …]. Eine Zeile pro Aufgabe, keine weiteren Felder.`;

export function schreibAuftrag(schritte: Schritt[], zuletztGefragt: string[], maengel: Map<string, string> = new Map()): string {
  const bloecke = schritte.map(s => [
    `AUFGABE ${s.id}`,
    `Rolle: ${s.rolle}`,
    AUFGABE[s.art as keyof typeof AUFGABE],
    ...(maengel.has(s.id) ? [`Dein letzter Text wurde abgelehnt: ${maengel.get(s.id)}. Schreibe ihn neu.`] : []),
    wrapUntrusted(s.stoff ?? ""),
  ].join("\n"));
  const alt = zuletztGefragt.length > 0
    ? `Diese Fragen gab es schon. Wiederhole keine davon:\n${wrapUntrusted(zuletztGefragt.map(f => `- ${f.replace(/\s+/g, " ").slice(0, 200)}`).join("\n"))}\n\n`
    : "";
  return `${alt}${bloecke.join("\n\n")}`;
}

/** Grund der Ablehnung oder null. */
export function textMangel(art: SchrittArt, text: string): string | null {
  const max = art === "passage" ? PASSAGE_TEXT_MAX : TEXT_MAX;
  if (text.length < TEXT_MIN) return `zu kurz, mindestens ${TEXT_MIN} Zeichen`;
  if (text.length > max) return `zu lang, ${text.length} statt höchstens ${max} Zeichen`;
  if (/^zu (ihrer|deiner) frage/i.test(text)) return "beginnt mit „Zu Ihrer Frage“";
  if (art === "dialog") return /[.!]["“”]?$/.test(text) ? null : "endet nicht mit einem Aussagesatz";
  return text.endsWith("?") ? null : "endet nicht mit einem Fragezeichen";
}

/** Liest die Modellantwort. Was fehlt oder durchfällt, steht mit Grund in maengel. */
export function leseTexte(antwort: string, schritte: Schritt[]): { texte: Map<string, string>; maengel: Map<string, string> } {
  const texte = new Map<string, string>();
  const maengel = new Map<string, string>();
  const gefunden = new Map<string, string>();
  try {
    const liste: unknown = JSON.parse(antwort.slice(antwort.indexOf("["), antwort.lastIndexOf("]") + 1));
    if (Array.isArray(liste)) {
      for (const x of liste as Array<{ id?: unknown; text?: unknown } | null>) {
        if (typeof x?.id === "string" && typeof x.text === "string") gefunden.set(x.id, x.text.trim());
      }
    }
  } catch { /* alle Schritte fehlen dann, mit Grund */ }
  for (const s of schritte) {
    const text = gefunden.get(s.id);
    const mangel = text === undefined ? "fehlt oder ist kein gültiges JSON" : textMangel(s.art, text);
    if (mangel) maengel.set(s.id, mangel);
    else texte.set(s.id, text as string);
  }
  return { texte, maengel };
}
