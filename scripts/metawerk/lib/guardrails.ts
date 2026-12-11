/**
 * guardrails.ts — Form-Schutzwälle des Metawerks (reine Funktionen, ohne IO).
 *
 * Übersetzt die verbindlichen Formprinzipien (prompts/metawerk/formprinzipien.md)
 * in prüfbare Regeln. Jede Regel trägt den Namen des Prinzips, das sie schützt,
 * damit ein Befund im Review sofort lesbar ist. Ein `fehler` verhindert das
 * Schreiben bzw. färbt den Validator rot; eine `warnung` wird nur vermerkt.
 *
 * Grenzen: Maschinelle Prüfung ersetzt kein Lesen. Sie fängt die Schließungs-
 * formen, die sich an der Oberfläche zeigen (Listen, Fazit-Vokabular,
 * Belegstil, Selbstbezug, Erlebenszuschreibung an die Maschine). Ob ein Satz
 * sich wirklich faltet und wieder öffnet, entscheidet der Mensch im Review.
 */

export type Schwere = "fehler" | "warnung";

export interface Befund {
  regel: string;
  prinzip: string;
  schwere: Schwere;
  detail: string;
}

export type TextArt = "resonanz" | "bestimmung";

export interface FormLimits {
  minZeichen: number;
  maxZeichen: number;
  minAbsaetze: number;
  maxAbsaetze: number;
  /** Mindest-Durchschnitt Wörter pro Satz (gefaltete Sätze). */
  minSatzWoerterSchnitt: number;
  /** Sätze unter dieser Wortzahl gelten als kurz. */
  kurzsatzWoerter: number;
  /** Höchstanteil kurzer Sätze. */
  maxKurzsatzAnteil: number;
  /** Mindestzahl an Vorläufigkeitsmarkern. */
  minVorlaeufigkeit: number;
  maxAnker: number;
  maxVorbemerkung: number;
  /** Höchstzahl an Nennungen von Namen der Tradition im Fließtext. */
  maxTraditionsNennungen: number;
}

export const LIMITS: Record<TextArt, FormLimits> = {
  resonanz: {
    minZeichen: 1200,
    maxZeichen: 4800,
    minAbsaetze: 2,
    maxAbsaetze: 6,
    minSatzWoerterSchnitt: 22,
    kurzsatzWoerter: 10,
    maxKurzsatzAnteil: 0.15,
    minVorlaeufigkeit: 2,
    maxAnker: 6,
    maxVorbemerkung: 320,
    maxTraditionsNennungen: 3,
  },
  bestimmung: {
    minZeichen: 1800,
    maxZeichen: 6500,
    minAbsaetze: 3,
    maxAbsaetze: 8,
    minSatzWoerterSchnitt: 24,
    kurzsatzWoerter: 10,
    maxKurzsatzAnteil: 0.12,
    minVorlaeufigkeit: 3,
    maxAnker: 8,
    maxVorbemerkung: 320,
    maxTraditionsNennungen: 4,
  },
};

// ─── Prinzipien-Namen (für lesbare Befunde) ─────────────────────────────────
export const P = {
  falte: "1 gefaltete Prosa",
  vorlaeufig: "2 sichtbare Vorläufigkeit",
  ohneAufhebung: "3 Bewegung ohne Aufhebung",
  genealogie: "4 sparsame Genealogie",
  herkunft: "5 begrenzte Herkunftsmarkierung",
  schliessung: "6 Verzicht auf Schließungsformen",
  asymmetrie: "Spannung 5: Asymmetrie (Mensch erlebt, Maschine prozessiert)",
  stimme: "keine reine Autorenstimme",
  destruktion: "keine Destruktion",
  system: "keine Systemarchitektur",
  spannungen: "bestimmende Spannungen sichtbar",
} as const;

// ─── Satz- und Absatzzerlegung ──────────────────────────────────────────────

const ABBREV = ["z. B.", "z.B.", "d. h.", "d.h.", "u. a.", "u.a.", "vgl.", "bzw.", "ca.", "etc.", "S.", "Nr.", "Abs.", "Jh.", "ggf.", "usw.", "s. o.", "s. u."];

export function paragraphs(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
}

export function sentences(text: string): string[] {
  let t = text.replace(/\s+/g, " ").trim();
  ABBREV.forEach((a, i) => { t = t.split(a).join(`\u0000${i}\u0000`); });
  const parts = t.split(/(?<=[.!?…])["“”»«']?\s+(?=["„»«']?[A-ZÄÖÜ0-9])/);
  return parts
    .map(s => s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => ABBREV[Number(i)]).trim())
    .filter(s => s.length > 0);
}

export function wordCount(s: string): number {
  return s.split(/\s+/).filter(w => /[A-Za-zÄÖÜäöüß0-9]/.test(w)).length;
}

// ─── Wortlisten ─────────────────────────────────────────────────────────────

/** Marker sichtbarer Vorläufigkeit (Prinzip 2). Case-insensitiv. */
export const VORLAEUFIGKEIT: RegExp[] = [
  /zeigt sich/i, /bleibt offen/i, /bleibt (?:die |eine |diese )?Bestimmung offen/i, /offen bleibt/i, /offen\s+(?:zu\s+)?halten/i, /entzieht sich/i, /was sich entzieht/i,
  /sich (?:noch )?nicht (?:ab)?schließ/i, /vorläufig/i, /noch nicht/i, /unabgeschlossen/i, /unentschieden/i,
  /in der schwebe/i, /ließe sich/i, /wäre zu fragen/i, /bleibt zu (?:denken|fragen)/i, /nicht (?:ganz|restlos|vollständig) (?:fassen|einholen|bestimmen)/i,
  /tastend/i, /andeutet/i, /deutet sich an/i, /öffnet sich/i, /wieder öffnet/i, /offen lässt/i, /lässt offen/i,
];

/** Schließungs- und Aufhebungsvokabular (Prinzip 3 und 6). */
const SCHLIESSUNG: Array<{ re: RegExp; prinzip: string; negierbar?: boolean; schwere?: Schwere; regel?: string }> = [
  { re: /\bSynthes\w*/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\bsynthetisier\w*/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\baufgehoben\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\bAufhebung\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\bVollendung\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  // nur architektonisches Vollenden, nicht z. B. „vollendete Entitäten“ in einer Abgrenzung
  { re: /\bist vollendet\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\bwird vollendet\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\bvollendet (?:die|das|unsere|ein|eine)\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\bvollendete[sn]? (?:Werk|System|Bestimmung|Architektur|Lehre)\b/i, prinzip: P.ohneAufhebung, negierbar: true },
  { re: /\babschließend\w*/i, prinzip: P.schliessung, negierbar: true },
  { re: /\bzusammenfassend\b/i, prinzip: P.schliessung },
  { re: /\bzusammengefasst\b/i, prinzip: P.schliessung },
  { re: /\bsomit ist\b/i, prinzip: P.schliessung },
  { re: /\bletztlich\b/i, prinzip: P.schliessung },
  { re: /\bletzten Endes\b/i, prinzip: P.schliessung },
  { re: /\bschlussendlich\b/i, prinzip: P.schliessung },
  { re: /\bFazit\b/i, prinzip: P.schliessung },
  { re: /\bKernaussage\w*/i, prinzip: P.schliessung },
  { re: /\bMerke\b/, prinzip: P.schliessung },
  { re: /\bMerksatz\w*/i, prinzip: P.schliessung },
  { re: /festzuhalten (?:bleibt|ist)/i, prinzip: P.schliessung },
  { re: /lässt sich festhalten/i, prinzip: P.schliessung },
  { re: /\bim Ergebnis\b/i, prinzip: P.schliessung },
  { re: /\bkurz gesagt\b/i, prinzip: P.schliessung },
  { re: /\bmit anderen Worten\b/i, prinzip: P.schliessung },
  { re: /\bim Kern\b/i, prinzip: P.schliessung },
  { re: /\binsgesamt\b/i, prinzip: P.schliessung },
  // Glättung durch Gewissheit
  { re: /\bzweifellos\b/i, prinzip: P.vorlaeufig },
  { re: /\bohne Zweifel\b/i, prinzip: P.vorlaeufig },
  { re: /\boffensichtlich\b/i, prinzip: P.vorlaeufig },
  { re: /\beindeutig\b/i, prinzip: P.vorlaeufig, negierbar: true },
  { re: /es ist wichtig zu betonen/i, prinzip: P.schliessung },
  // Stimm-Floskeln aus OUTPUT_VOICE_RULE (server/lib/promptSafety.ts)
  { re: /\btiefgründig\w*/i, prinzip: P.falte },
  { re: /\bBegriffsraum\w*/i, prinzip: P.falte },
  // unverneintes „dialektisch*“ tendiert zur Aufhebung (nur Warnung)
  { re: /\bDialektik\b/i, prinzip: P.ohneAufhebung, negierbar: true, schwere: "warnung", regel: "dialektik" },
  { re: /\bdialektisch\w*/i, prinzip: P.ohneAufhebung, negierbar: true, schwere: "warnung", regel: "dialektik" },
];

const NEGATION_VOR = /(?:\bohne|\bnicht|\bkein\w*|\bnie|\bniemals|\bweder|\bnoch)(?:\s+(?:\S+\s+){0,3}|-)$/i;
/** „ohne dass …“ verneint den ganzen Nebensatz (bis Satzzeichen), nicht nur die drei folgenden Wörter. */
const OHNE_DASS = /\bohne\s+dass\b[^.!?;:]*$/i;

/** Steht der Treffer an `idx` in verneinter Verwendung („ohne“, „nicht“, „ohne dass …“)? */
function istVerneint(t: string, idx: number): boolean {
  if (NEGATION_VOR.test(t.slice(Math.max(0, idx - 40), idx))) return true;
  return OHNE_DASS.test(t.slice(Math.max(0, idx - 160), idx));
}

/** Belegstil statt Spannungsmoment (Prinzip 4). */
const BELEG: RegExp[] = [
  /\bvgl\./i, /\bsiehe\b/i, /\bwie\s+(?:\S+\s+){0,5}?(?:zeigt|gezeigt hat|belegt|nachweist|nachgewiesen hat|darlegt)\b/i,
  /\b(?:Abschnitt|Kapitel)\s+[\dIVX]/, /\bTeil\s+(?:I{1,3}|IV|V|VI|VII)\b/, /\bS\.\s*\d/, /\blaut\s+[A-ZÄÖÜ]/,
  /\b(?:werk|begriff|korpus|erk|rst):[A-Za-z0-9]/, /\bzitiert\b/i, /\bheißt es\b/i,
];

/** Namen der Tradition — sparsam (Prinzip 4). */
const TRADITION = /\b(Kant|Hegel|Heidegger|Nietzsche|Rosa|Levinas|Buber|Blumenberg|Merleau-Ponty|Peirce|Winnicott|Nancy|Gunkel|Coeckelbergh|Aristoteles|Descartes|Platon|Husserl|Adorno|Habermas|Zuboff|Gilgamesch)\b/g;

/** Verfahrensherkunft im Fließtext (Prinzip 5). */
const HERKUNFT: RegExp[] = [
  /\bKI\b/, /künstliche[nrs]? Intelligenz/i, /\bModell(?:e|s|en)?\b/, /\bSprachmodell\w*/i, /\bGemini\b/i, /\bClaude\b/i,
  /\bGPT\b/i, /\bLLM\w*/i, /\bPrompt\w*/i, /\bgeneriert\w*/i, /\bVerfahren\w*/i, /\bdiese[rs]? (?:Text|Resonanz|Bestimmung) (?:wurde|ist entstanden)/i,
];

/** Aufzählungen und Strukturmarkup (Prinzip 6, keine Systemarchitektur). */
const LISTE_ZEILE = /^\s*(?:[-*•–]\s+|\d+[.)]\s+|[a-z][.)]\s+)/m;
const ZAEHLWORT = /\b(?:Erstens|Zweitens|Drittens|Viertens|Fünftens)\b/;
const UEBERSCHRIFT = /^\s*#{1,6}\s/m;
const ETIKETT = /\*\*[^*\n]{1,60}:\*\*|\*\*[^*\n]{1,60}\*\*\s*:/;

/** Schlussgesten im letzten Absatz (Prinzip 3). */
const SCHLUSSGESTE = /^(?:So\b|Damit\b|Somit\b|Also\b|Insgesamt\b|Am Ende\b|Schließlich\b|Folglich\b)/;

/** Maschine als Subjekt + Erlebens-/Absichtsverb (Spannung 5). */
const MASCHINE = /\b(?:die Maschine|der Maschine|Maschinen|das System|die Systeme|der Algorithmus|die Algorithmen|das maschinelle Gegenüber|die maschinelle Antwort)\b/i;
const ERLEBEN = /\b(?:erlebt|erleben|fühlt|fühlen|empfindet|empfinden|spürt|spüren|will|wollen|möchte|möchten|meint|meinen|versteht|verstehen|weiß|wissen|glaubt|glauben|hofft|hoffen|beabsichtigt|wünscht|leidet|leiden|sehnt|liebt|fürchtet|erinnert sich|staunt|zweifelt)\b/i;
const ERLEBEN_NOMEN = /\b(?:maschinelle[sn]?|der Maschine eigene[sn]?)\s+(?:Erleben|Erlebnis|Bewusstsein|Empfinden|Fühlen|Wollen|Absicht|Intention|Innenleben|Verstehen)\b|\b(?:Absicht|Intention|Erleben|Bewusstsein|Gefühl|Wille)\s+der Maschine\b/i;
const NEGATION = /\b(?:nicht|kein\w*|ohne|weder|nie|niemals|nichts)\b/i;

/** Autorenstimme (keine reine Autorenstimme; OUTPUT_VOICE_RULE). */
const STIMME: RegExp[] = [
  /\bich\b/, /(?:^|[.!?]\s+)Ich\s(?!-)/, /meines Erachtens/i, /meiner (?:Ansicht|Meinung|Überzeugung)/i,
  /\bOehring\b/, /\bder Autor\b/i, /\bwir sehen also\b/i,
];

/** Destruktion und Polemik. */
const DESTRUKTION: RegExp[] = [/\bwiderleg\w*/i, /\bDestruktion\b/i, /\bdestruier\w*/i, /\bzerschl\w*/i, /\bist erledigt\b/i, /\berledigt sich\b/i, /\bIrrtum\b/i];

/** Systemarchitektur. */
const SYSTEM: RegExp[] = [/\bArchitektonik\b/i, /\bSystem der Resonanzvernunft\b/i, /\bvollständige[nr]? Architektur\b/i, /\bLehrgebäude\b/i, /\bLehrsatz\b/i];

// ─── Prüfungen ──────────────────────────────────────────────────────────────

function push(out: Befund[], regel: string, prinzip: string, detail: string, schwere: Schwere = "fehler"): void {
  out.push({ regel, prinzip, schwere, detail });
}

function excerpt(text: string, idx: number, len = 60): string {
  return text.slice(Math.max(0, idx - 20), idx + len).replace(/\s+/g, " ").trim();
}

/** Zählt Vorläufigkeitsmarker im Text. */
export function countVorlaeufigkeit(text: string): number {
  return VORLAEUFIGKEIT.reduce((n, re) => n + (text.match(new RegExp(re.source, "gi"))?.length ?? 0), 0);
}

/** true, wenn der Absatz eine Öffnung trägt (Marker oder Frage). */
export function opensAtEnd(paragraph: string): boolean {
  return /\?\s*$/.test(paragraph.trim()) || countVorlaeufigkeit(paragraph) > 0;
}

/** Eine charakteristische Bewegung einer Spannung (Wortfamilie). */
export interface SpannungBewegung { id: string; titel: string; woerter: string[] }

export interface ProseOptions {
  /** Wenn gesetzt, ersetzt die Bewegungsprüfung die flache Schlüsselwortliste für diese Spannung. */
  bewegungen?: Record<string, SpannungBewegung[]>;
  /** Tokens, die als Fugenwort (Klein+Groß) erlaubt sind, etwa Begriffsnetz-Bezeichnungen. */
  fugenAusnahmen?: Iterable<string>;
}

/**
 * Prüft den Fließtext (TEXT-Abschnitt) gegen die Formprinzipien.
 * `spannungKeywords`: pro deklarierter Spannung die Schlüsselwörter.
 */
export function checkProse(
  text: string,
  art: TextArt,
  spannungKeywords: Record<string, string[]> = {},
  opts: ProseOptions = {},
): Befund[] {
  const L = LIMITS[art];
  const out: Befund[] = [];
  const t = text.trim();
  if (!t) { push(out, "leer", P.falte, "Fließtext fehlt"); return out; }

  // Länge und Absätze
  if (t.length < L.minZeichen) push(out, "laenge", P.falte, `${t.length} Zeichen < ${L.minZeichen}`);
  if (t.length > L.maxZeichen) push(out, "laenge", P.schliessung, `${t.length} Zeichen > ${L.maxZeichen}`);
  const paras = paragraphs(t);
  if (paras.length < L.minAbsaetze) push(out, "absaetze", P.falte, `${paras.length} Absätze < ${L.minAbsaetze}`);
  if (paras.length > L.maxAbsaetze) push(out, "absaetze", P.schliessung, `${paras.length} Absätze > ${L.maxAbsaetze}`);

  // Prinzip 1: gefaltete Sätze
  const sents = sentences(t);
  const words = sents.map(wordCount);
  const avg = words.length ? words.reduce((a, b) => a + b, 0) / words.length : 0;
  if (avg < L.minSatzWoerterSchnitt) push(out, "satzlaenge", P.falte, `Ø ${avg.toFixed(1)} Wörter/Satz < ${L.minSatzWoerterSchnitt}`);
  const kurz = words.filter(w => w < L.kurzsatzWoerter).length;
  const anteil = words.length ? kurz / words.length : 0;
  if (anteil > L.maxKurzsatzAnteil) push(out, "kurzsaetze", P.falte, `${kurz} von ${words.length} Sätzen unter ${L.kurzsatzWoerter} Wörtern (${Math.round(anteil * 100)} %)`);
  for (const p of paras) {
    const ps = sentences(p);
    if (ps.length === 1 && wordCount(ps[0]) < 18) push(out, "aphorismus", P.schliessung, `Einzelsatz-Absatz als Merksatz: „${excerpt(p, 0, 80)}“`);
  }

  // Prinzip 2: sichtbare Vorläufigkeit
  const marker = countVorlaeufigkeit(t);
  if (marker < L.minVorlaeufigkeit) push(out, "vorlaeufigkeit", P.vorlaeufig, `${marker} Vorläufigkeitsmarker < ${L.minVorlaeufigkeit}`);

  // Prinzip 3 + 6: Schließungsvokabular
  for (const { re, prinzip, negierbar, schwere, regel } of SCHLIESSUNG) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of t.matchAll(g)) {
      const idx = m.index ?? 0;
      if (negierbar && istVerneint(t, idx)) continue;
      const hinweis = regel === "dialektik"
        ? " — unverneint weist das auf eine Aufhebung hin; verneinen oder die Spannung offen halten"
        : "";
      push(out, regel ?? "schliessung", prinzip, `„${m[0]}“ in „${excerpt(t, idx)}“${hinweis}`, schwere ?? "fehler");
    }
  }

  // Prinzip 3: der letzte Absatz schließt nicht.
  // „Damit bleibt die Bestimmung offen…“ beginnt mit So/Damit, öffnet aber; nur
  // Schlussgesten ohne Öffnung (oder harte Schließer) sind ein Fehler.
  const last = paras[paras.length - 1] ?? "";
  const lastOpens = last ? opensAtEnd(last) : false;
  if (SCHLUSSGESTE.test(last) && !lastOpens) {
    push(out, "schlussabsatz", P.ohneAufhebung, `letzter Absatz beginnt mit Schlussgeste: „${excerpt(last, 0, 40)}“`);
  }
  if (last && !lastOpens) push(out, "schlussabsatz", P.ohneAufhebung, "letzter Absatz trägt keine Öffnung (kein Vorläufigkeitsmarker, keine Frage)");

  // Prinzip 6: Aufzählungen, Überschriften, Etiketten
  if (LISTE_ZEILE.test(t)) push(out, "aufzaehlung", P.schliessung, "Listen- oder Nummerierungszeile im Fließtext");
  const zw = t.match(ZAEHLWORT);
  if (zw) push(out, "aufzaehlung", P.system, `Zählwort „${zw[0]}“ gliedert wie ein System`);
  if (UEBERSCHRIFT.test(t)) push(out, "ueberschrift", P.schliessung, "Überschrift im Fließtext");
  if (ETIKETT.test(t)) push(out, "ueberschrift", P.schliessung, "fett gesetztes Etikett mit Doppelpunkt");

  // Prinzip 4: Belegstil und sparsame Genealogie
  for (const re of BELEG) {
    const m = t.match(re);
    if (m) push(out, "beleg", P.genealogie, `Belegstil „${m[0]}“`);
  }
  const namen = [...t.matchAll(TRADITION)].map(m => m[1]);
  if (namen.length > L.maxTraditionsNennungen) push(out, "genealogie", P.genealogie, `${namen.length} Nennungen der Tradition > ${L.maxTraditionsNennungen} (${[...new Set(namen)].join(", ")})`);

  // Prinzip 5: keine Verfahrensherkunft im Fließtext
  for (const re of HERKUNFT) {
    const m = t.match(re);
    if (m) push(out, "herkunft-im-text", P.herkunft, `„${m[0]}“ gehört höchstens in die Vorbemerkung`);
  }

  // Spannung 5: Asymmetrie — Negation zählt nur nah am Verb („die Maschine versteht nicht“)
  for (const s of sents) {
    for (const mm of s.matchAll(new RegExp(MASCHINE.source, "gi"))) {
      const from = (mm.index ?? 0) + mm[0].length;
      const after = s.slice(from, from + 70);
      const v = after.match(ERLEBEN);
      if (!v) continue;
      const vEnd = (v.index ?? 0) + v[0].length;
      const window = after.slice(0, vEnd + 25);
      if (NEGATION.test(window)) continue;
      push(out, "asymmetrie", P.asymmetrie, `Erleben/Absicht der Maschine zugeschrieben: „${mm[0]}${after.slice(0, vEnd)}“`);
    }
    const n = s.match(ERLEBEN_NOMEN);
    if (n && !NEGATION.test(s.slice(Math.max(0, (n.index ?? 0) - 25), n.index ?? 0))) push(out, "asymmetrie", P.asymmetrie, `„${n[0]}“`);
  }

  // Stimme, Destruktion, System
  for (const re of STIMME) { const m = t.match(re); if (m) push(out, "autorenstimme", P.stimme, `„${m[0].trim()}“`); }
  for (const re of DESTRUKTION) { const m = t.match(re); if (m) push(out, "destruktion", P.destruktion, `„${m[0]}“`); }
  for (const re of SYSTEM) { const m = t.match(re); if (m) push(out, "systemarchitektur", P.system, `„${m[0]}“`); }

  // Zusammengezogene Wörter (dasEcho): Kleinbuchstabe unmittelbar vor Großbuchstabe im Token
  const ausnahmen = new Set(opts.fugenAusnahmen ?? []);
  for (const m of t.matchAll(/[A-Za-zÄÖÜäöüß]*[a-zäöü][A-ZÄÖÜ][A-Za-zÄÖÜäöüß]*/g)) {
    if (ausnahmen.has(m[0])) continue;
    push(out, "fugenwort", P.falte, `zusammengezogenes Wort „${m[0]}“ in „${excerpt(t, m.index ?? 0)}“ (Worttrennung fehlt)`);
  }

  // Rosa höchstens einmal (sparsame Genealogie der Wendung)
  const rosa = t.match(/\bRosas?\b/g) ?? [];
  if (rosa.length > 1) {
    push(out, "rosa-genealogie", P.genealogie, `Rosa ${rosa.length}× genannt, höchstens einmal (sparsame Genealogie)`);
  }

  // Bestimmende Spannungen im Text sichtbar
  const lower = t.toLowerCase();
  for (const [id, kws] of Object.entries(spannungKeywords)) {
    const fams = opts.bewegungen?.[id];
    if (fams && fams.length) {
      const hit = fams.some(f => f.woerter.some(w => lower.includes(w.toLowerCase())));
      if (!hit) {
        push(out, "spannung-bewegung", P.spannungen, `Spannung „${id}“ deklariert, aber keine ihrer charakteristischen Bewegungen hörbar (${fams.map(f => f.titel).join(" / ")})`);
      }
      continue;
    }
    if (!kws.some(k => lower.includes(k.toLowerCase()))) {
      push(out, "spannung-unsichtbar", P.spannungen, `Spannung „${id}“ deklariert, im Text aber nicht sichtbar (keins von: ${kws.slice(0, 4).join(", ")} …)`);
    }
  }
  return out;
}

/** Vorbemerkung: knapp, markiert die Herkunft, ist nicht der Ort der Prosa. */
export function checkVorbemerkung(v: string, art: TextArt): Befund[] {
  const out: Befund[] = [];
  const t = v.trim();
  if (!t) push(out, "vorbemerkung", P.herkunft, "Vorbemerkung fehlt (Herkunft muss knapp markiert sein)");
  else {
    if (t.length > LIMITS[art].maxVorbemerkung) push(out, "vorbemerkung", P.herkunft, `${t.length} Zeichen > ${LIMITS[art].maxVorbemerkung}`);
    if (!/maschinell|Maschine|Meta-Verarbeitung|automatisch/i.test(t)) push(out, "vorbemerkung", P.herkunft, "Vorbemerkung benennt die maschinelle Herkunft nicht");
    if (paragraphs(t).length > 1) push(out, "vorbemerkung", P.herkunft, "Vorbemerkung hat mehr als einen Absatz");
  }
  return out;
}

export function hasFehler(b: Befund[]): boolean {
  return b.some(x => x.schwere === "fehler");
}

/** Kompakte Rückmeldung für den Korrekturlauf im Prompt. */
/** Schlüssel einer Verletzung: Prinzip + Regel, ohne den wechselnden Detailtext. */
const regelSchluessel = (b: Befund): string => `${b.prinzip}|${b.regel}`;

/**
 * Sammelt Befunde über Versuche hinweg. Eine einmal verletzte Regel bleibt in
 * der Liste, auch wenn der nächste Entwurf sie einhält — sonst fällt sie aus
 * der Korrektur und der Entwurf danach verletzt sie wieder. Genau das war am
 * 05.12.2026 im Metawerk-Lauf zu sehen: Versuch 1 riss `vorlaeufigkeit`,
 * Versuch 2 hielt sie und riss `schliessung` + `genealogie`, Versuch 3 hielt
 * `schliessung` und riss `vorlaeufigkeit` wieder. Der jüngste Detailtext
 * gewinnt, damit die genannten Zahlen aktuell sind.
 */
export function sammleBefunde(bisher: readonly Befund[], neu: readonly Befund[]): Befund[] {
  const out = bisher.slice();
  for (const b of neu) {
    const i = out.findIndex(x => regelSchluessel(x) === regelSchluessel(b));
    if (i >= 0) out[i] = b; else out.push(b);
  }
  return out;
}

/**
 * Korrekturtext für den nächsten Versuch. `aktuell` sind die Befunde des
 * letzten Entwurfs, `frueher` die gesammelten aller Versuche (sammleBefunde).
 * Regeln, die nur früher verletzt waren, erscheinen als Halte-Liste: der
 * letzte Entwurf hat sie eingehalten und soll das weiter tun.
 */
export function befundeAlsKorrektur(aktuell: readonly Befund[], frueher: readonly Befund[] = []): string {
  const f = aktuell.filter(x => x.schwere === "fehler");
  const w = aktuell.filter(x => x.schwere === "warnung");
  if (!f.length) return "";
  const jetzt = new Set(aktuell.map(regelSchluessel));
  const gehalten = frueher.filter(x => x.schwere === "fehler" && !jetzt.has(regelSchluessel(x)));
  const lines = [
    "KORREKTUR: Der vorige Entwurf verletzte die Formprinzipien. Schreibe ihn neu und vermeide genau diese Befunde:",
    ...f.map(x => `- [${x.prinzip}] ${x.regel}: ${x.detail}`),
  ];
  if (w.length) {
    lines.push("Außerdem lagen Warnungen vor (allein kein Ablehnungsgrund, bitte trotzdem beheben):");
    lines.push(...w.map(x => `- [${x.prinzip}] ${x.regel}: ${x.detail}`));
  }
  if (aktuell.some(x => x.regel.startsWith("fortschreibung-"))) {
    lines.push("FORTSCHREIBUNG: Schreibe fort statt zu wiederholen. Übernimm nichts aus der Vorgängerfassung wörtlich, auch den Schlussabsatz nicht; nimm die offene Frage der Vorgängerfassung auf und verschiebe sie an eine neue Stelle (sie bleibt offen).");
  }
  if (gehalten.length) {
    lines.push("Diese Regeln hielt der vorige Entwurf ein, frühere Entwürfe verletzten sie — halte sie weiter ein:");
    lines.push(...gehalten.map(x => `- [${x.prinzip}] ${x.regel}`));
  }
  return lines.join("\n");
}
