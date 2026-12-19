/**
 * kohaerenz.ts — S6 Kohärenzprüfung (M6).
 *
 * Deterministische Heuristik gegen das Grundwerk und den kuratierten
 * Korpus (approved/published, niemals raw). Live: zwei Anbieter in der
 * Richter-Rolle, Übereinstimmung wird protokolliert. Jeder Kandidat
 * bleibt `ergebnis: offen`. Markus entscheidet.
 */
import crypto from "node:crypto";
import type { PromptTemplate, SpannungenSpec } from "../lib/spec.js";
import { versionsRef, hashBefund, type BefundRecord, type KohaerenzAnhang, type TheseRecord } from "./schema.js";
import { EXTRAKTION_ACTOR } from "./extraktion.js";
import { normZitat } from "./zitat.js";

export const KOHAERENZ_WERKZEUG = "apparat-kohaerenz";
export const KOHAERENZ_WERKZEUG_VERSION = "1";
export const MAX_KANDIDATEN = 12;
const MIN_GEMEINSAM = 3;
const MIN_WORT = 5;

const STOP = new Set([
  "dieser", "diese", "dieses", "einem", "einer", "eines", "nicht", "keine",
  "sondern", "durch", "gegen", "unter", "zwischen", "werden", "wurde",
  "haben", "hatte", "seine", "ihrer", "ihren", "einem", "einer",
]);

const NEGATION = /\b(nicht|kein|keine|keinen|keiner|keines|ohne|niemals|nie)\b/i;
const FUELLER = new Set([
  "einfach", "eine", "einer", "eines", "einem", "einen", "der", "die", "das",
  "dem", "den", "des", "ein", "nur", "auch", "schon", "noch", "sehr",
]);

export interface WerkStelle {
  id: string;
  text: string;
}

export interface KuratierterEintrag {
  id: string;
  status: string;
  prompt: string;
  response: string;
}

export interface KohaerenzKandidat {
  these: string;
  art: "werk" | "korpus" | "these";
  gegen: string;
  these_satz: string;
  gegen_satz: string;
  hinweis: string;
  uebereinstimmung: KohaerenzAnhang["uebereinstimmung"];
}

export interface RichterStimme {
  anbieter: "gemini" | "claude";
  modell: string;
  kandidaten: KohaerenzKandidat[];
  fehler?: string;
}

export interface KohaerenzProtokoll {
  modus: "heuristik" | "live";
  gemini: RichterStimme | null;
  claude: RichterStimme | null;
  uebereinstimmung: Array<{ schluessel: string; stimmen: string[] }>;
  nurEiner: Array<{ schluessel: string; stimmen: string[] }>;
}

export interface KohaerenzErgebnis {
  kandidaten: KohaerenzKandidat[];
  befunde: BefundRecord[];
  protokoll: KohaerenzProtokoll;
  eingabeHash: string;
}

export type ModellRuf = (
  system: string,
  user: string
) => Promise<{ text: string; model: string } | { error: string }>;

export function istKuratiert(status: string): boolean {
  return status === "approved" || status === "published";
}

/** raw, rejected und alles andere fallen raus. translate ebenfalls. */
export function nurKuratiert(
  eintraege: Array<KuratierterEintrag & { endpoint?: string }>
): KuratierterEintrag[] {
  return eintraege.filter(
    e => istKuratiert(e.status) && e.endpoint !== "translate"
  );
}

export function saetze(text: string): string[] {
  return normZitat(text)
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length >= 20);
}

export function inhaltswoerter(text: string): Set<string> {
  const out = new Set<string>();
  for (const roh of normZitat(text).toLowerCase().split(/[^a-zäöüß0-9-]+/i)) {
    if (roh.length >= MIN_WORT && !STOP.has(roh)) out.add(roh);
  }
  return out;
}

function gemeinsam(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n += 1;
  return n;
}

function tokens(text: string): string[] {
  return normZitat(text)
    .toLowerCase()
    .split(/[^a-zäöüß0-9-]+/i)
    .filter(Boolean);
}

function istNegation(w: string): boolean {
  return /^(nicht|kein|keine|keinen|keiner|keines|ohne|niemals|nie)$/i.test(w);
}

/**
 * Das erste Inhaltswort nach einer Negation, Füllwörter übersprungen.
 * „nicht einfach eine Eigenschaft einer Beziehung“ trifft Eigenschaft,
 * nicht Beziehung.
 */
function negierteWoerter(text: string): Set<string> {
  const out = new Set<string>();
  const t = tokens(text);
  for (let i = 0; i < t.length; i++) {
    if (!istNegation(t[i]!)) continue;
    for (let j = i + 1; j < t.length; j++) {
      const w = t[j]!;
      if (istNegation(w)) break;
      if (FUELLER.has(w) || w.length < MIN_WORT || STOP.has(w)) continue;
      out.add(w);
      break;
    }
  }
  return out;
}

function bejahteWoerter(text: string): Set<string> {
  const neg = negierteWoerter(text);
  const out = new Set<string>();
  for (const w of inhaltswoerter(text)) if (!neg.has(w)) out.add(w);
  return out;
}

function trifft(a: Set<string>, b: Set<string>): boolean {
  for (const w of a) if (b.has(w)) return true;
  return false;
}

/**
 * Widerspruch: mindestens MIN_GEMEINSAM Inhaltswörter, und eine Seite
 * verneint ein Wort, das die andere bejaht. Ein bloßes „nicht“ irgendwo
 * im Satz reicht nicht.
 */
export function polaritaetsWiderspruch(a: string, b: string): boolean {
  const ga = inhaltswoerter(a);
  const gb = inhaltswoerter(b);
  if (gemeinsam(ga, gb) < MIN_GEMEINSAM) return false;
  if (!NEGATION.test(a) && !NEGATION.test(b)) return false;
  return trifft(negierteWoerter(a), bejahteWoerter(b)) || trifft(negierteWoerter(b), bejahteWoerter(a));
}

function theseSchluessel(t: TheseRecord): string {
  return versionsRef(t.id, t.version);
}

function kandidatSchluessel(k: Pick<KohaerenzKandidat, "these" | "art" | "gegen" | "gegen_satz">): string {
  return `${k.these}|${k.art}|${k.gegen}|${normZitat(k.gegen_satz)}`;
}

function schonImZitat(these: TheseRecord, satz: string): boolean {
  const z = normZitat(these.zitat);
  const s = normZitat(satz);
  return Boolean(z) && (s.includes(z) || z.includes(s));
}

export function heuristischeKandidaten(opts: {
  thesen: TheseRecord[];
  werk: WerkStelle[];
  korpus: KuratierterEintrag[];
}): KohaerenzKandidat[] {
  const thesen = opts.thesen.filter(t => t.status !== "verworfen");
  const korpus = nurKuratiert(opts.korpus);
  const out: KohaerenzKandidat[] = [];
  const gesehen = new Set<string>();

  const merke = (k: KohaerenzKandidat) => {
    const s = kandidatSchluessel(k);
    if (gesehen.has(s)) return;
    gesehen.add(s);
    out.push(k);
  };

  for (const these of thesen) {
    const satz = these.satz;
    for (const chunk of opts.werk) {
      for (const gegen of saetze(chunk.text)) {
        if (schonImZitat(these, gegen)) continue;
        if (!polaritaetsWiderspruch(satz, gegen)) continue;
        merke({
          these: theseSchluessel(these),
          art: "werk",
          gegen: chunk.id,
          these_satz: satz,
          gegen_satz: gegen,
          hinweis: "Polaritätswechsel zwischen These und Grundwerk. Unentschieden.",
          uebereinstimmung: "heuristik",
        });
      }
    }
    for (const e of korpus) {
      const text = `${e.prompt}\n${e.response}`;
      for (const gegen of saetze(text)) {
        if (gegen.endsWith("?")) continue;
        if (schonImZitat(these, gegen)) continue;
        if (!polaritaetsWiderspruch(satz, gegen)) continue;
        merke({
          these: theseSchluessel(these),
          art: "korpus",
          gegen: e.id,
          these_satz: satz,
          gegen_satz: gegen,
          hinweis: "Polaritätswechsel zwischen These und kuratiertem Korpus. Unentschieden.",
          uebereinstimmung: "heuristik",
        });
      }
    }
  }

  for (let i = 0; i < thesen.length; i++) {
    for (let j = i + 1; j < thesen.length; j++) {
      const a = thesen[i]!;
      const b = thesen[j]!;
      const teilen = a.spannungen.some(s => b.spannungen.includes(s));
      if (!teilen) continue;
      if (!polaritaetsWiderspruch(a.satz, b.satz)) continue;
      merke({
        these: theseSchluessel(a),
        art: "these",
        gegen: theseSchluessel(b),
        these_satz: a.satz,
        gegen_satz: b.satz,
        hinweis: "Polaritätswechsel zwischen zwei Thesen derselben Spannung. Unentschieden.",
        uebereinstimmung: "heuristik",
      });
    }
  }

  const rang = { werk: 0, these: 1, korpus: 2 };
  return out
    .sort(
      (a, b) =>
        rang[a.art] - rang[b.art] ||
        kandidatSchluessel(a).localeCompare(kandidatSchluessel(b))
    )
    .slice(0, MAX_KANDIDATEN);
}

export function eingabeHash(opts: {
  thesen: TheseRecord[];
  werk: WerkStelle[];
  korpus: KuratierterEintrag[];
}): string {
  const zeilen = [
    "kohaerenz",
    ...opts.thesen
      .map(t => `${theseSchluessel(t)}\t${normZitat(t.satz)}`)
      .sort(),
    "werk",
    ...opts.werk.map(w => `${w.id}\t${normZitat(w.text)}`).sort(),
    "korpus",
    ...nurKuratiert(opts.korpus)
      .map(e => `${e.id}\t${e.status}\t${normZitat(e.prompt)}\t${normZitat(e.response)}`)
      .sort(),
  ];
  return crypto.createHash("sha256").update(zeilen.join("\n"), "utf8").digest("hex").slice(0, 16);
}

export function parseRichterJson(text: string): KohaerenzKandidat[] | null {
  const roh = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const o = JSON.parse(roh) as { kandidaten?: unknown };
    if (!Array.isArray(o.kandidaten)) return null;
    const out: KohaerenzKandidat[] = [];
    for (const eintrag of o.kandidaten) {
      if (!eintrag || typeof eintrag !== "object" || Array.isArray(eintrag)) continue;
      const e = eintrag as Record<string, unknown>;
      if (typeof e.these !== "string" || typeof e.gegen !== "string") continue;
      if (e.art !== "werk" && e.art !== "korpus" && e.art !== "these") continue;
      if (typeof e.these_satz !== "string" || typeof e.gegen_satz !== "string") continue;
      out.push({
        these: e.these,
        art: e.art,
        gegen: e.gegen,
        these_satz: e.these_satz,
        gegen_satz: e.gegen_satz,
        hinweis: typeof e.hinweis === "string" ? e.hinweis : "Richter-Vorschlag. Unentschieden.",
        uebereinstimmung: "einer",
      });
    }
    return out.slice(0, MAX_KANDIDATEN);
  } catch {
    return null;
  }
}

export function montiereRichterPrompt(
  prompt: PromptTemplate,
  opts: {
    prinzipienVersion: number;
    prinzipienText: string;
    thesen: TheseRecord[];
    werk: WerkStelle[];
    korpus: KuratierterEintrag[];
  }
): { system: string; user: string } {
  const thesen = opts.thesen
    .map(t => `- ${theseSchluessel(t)} [${t.spannungen.join(", ")}]: ${t.satz}`)
    .join("\n");
  const werk = opts.werk.map(w => `- ${w.id}: ${normZitat(w.text).slice(0, 400)}`).join("\n");
  const korpus = nurKuratiert(opts.korpus)
    .slice(0, 40)
    .map(e => `- ${e.id} (${e.status}): ${normZitat(`${e.prompt} ${e.response}`).slice(0, 280)}`)
    .join("\n");
  const fuelle = (s: string) =>
    s
      .replaceAll("{{APPARATPRINZIPIEN_VERSION}}", String(opts.prinzipienVersion))
      .replaceAll("{{APPARATPRINZIPIEN}}", opts.prinzipienText)
      .replaceAll("{{THESEN}}", thesen || "—")
      .replaceAll("{{WERK}}", werk || "—")
      .replaceAll("{{KORPUS}}", korpus || "—")
      .replaceAll("{{MAX_KANDIDATEN}}", String(MAX_KANDIDATEN));
  return { system: fuelle(prompt.system), user: fuelle(prompt.user) };
}

function mergeLive(
  heuristik: KohaerenzKandidat[],
  gemini: KohaerenzKandidat[],
  claude: KohaerenzKandidat[]
): { kandidaten: KohaerenzKandidat[]; protokoll: Pick<KohaerenzProtokoll, "uebereinstimmung" | "nurEiner"> } {
  const g = new Map(gemini.map(k => [kandidatSchluessel(k), k]));
  const c = new Map(claude.map(k => [kandidatSchluessel(k), k]));
  const h = new Map(heuristik.map(k => [kandidatSchluessel(k), k]));
  const keys = new Set([...h.keys(), ...g.keys(), ...c.keys()]);
  const kandidaten: KohaerenzKandidat[] = [];
  const uebereinstimmung: KohaerenzProtokoll["uebereinstimmung"] = [];
  const nurEiner: KohaerenzProtokoll["nurEiner"] = [];

  for (const key of [...keys].sort()) {
    const stimmen: string[] = [];
    if (h.has(key)) stimmen.push("heuristik");
    if (g.has(key)) stimmen.push("gemini");
    if (c.has(key)) stimmen.push("claude");
    const basis = h.get(key) ?? g.get(key) ?? c.get(key)!;
    const beideModelle = g.has(key) && c.has(key);
    const einModell = g.has(key) !== c.has(key);
    let mark: KohaerenzKandidat["uebereinstimmung"] = "heuristik";
    if (beideModelle) mark = "beide";
    else if (einModell && (g.size > 0 || c.size > 0)) mark = "einer";
    else if (!h.has(key)) mark = "keine";
    kandidaten.push({ ...basis, uebereinstimmung: mark });
    if (beideModelle || (stimmen.includes("heuristik") && stimmen.length > 1)) {
      uebereinstimmung.push({ schluessel: key, stimmen });
    } else if (einModell) {
      nurEiner.push({ schluessel: key, stimmen });
    }
  }
  return {
    kandidaten: kandidaten.slice(0, MAX_KANDIDATEN),
    protokoll: { uebereinstimmung, nurEiner },
  };
}

export function baueKohaerenzBefund(opts: {
  kandidat: KohaerenzKandidat;
  jetzt: string;
  prinzipienVersion: number;
  eingabeHash: string;
}): BefundRecord {
  const hashTeil = crypto
    .createHash("sha256")
    .update(kandidatSchluessel(opts.kandidat), "utf8")
    .digest("hex")
    .slice(0, 6);
  const stempel = opts.jetzt.replace(/\D/g, "").slice(0, 17) || "0";
  const id = `PRF-kohaerenz-${stempel}-${hashTeil}`;
  const kern = {
    pruefart: "kohaerenz",
    ergebnis: "offen",
    werkzeug: KOHAERENZ_WERKZEUG,
    werkzeug_version: KOHAERENZ_WERKZEUG_VERSION,
    eingabe_hash: opts.eingabeHash,
    ziel: opts.kandidat.these,
  };
  const content_hash = hashBefund(kern);
  return {
    kind: "befund",
    id,
    ...kern,
    reproduzierbar: true,
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "meta-rekonstruktion",
    model: "keines",
    status: "raw",
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [
      {
        event: "created",
        ts: opts.jetzt,
        actor: EXTRAKTION_ACTOR,
        content_hash,
        notiz: "M6 Kohärenz, Widerspruchskandidat, unentschieden",
      },
    ],
    kohaerenz: {
      art: opts.kandidat.art,
      gegen: opts.kandidat.gegen,
      these_satz: opts.kandidat.these_satz,
      gegen_satz: opts.kandidat.gegen_satz,
      hinweis: opts.kandidat.hinweis,
      uebereinstimmung: opts.kandidat.uebereinstimmung,
    },
  };
}

export async function pruefeKohaerenz(opts: {
  thesen: TheseRecord[];
  werk: WerkStelle[];
  korpus: Array<KuratierterEintrag & { endpoint?: string }>;
  nurSpannung?: string;
  jetzt: string;
  prinzipienVersion: number;
  live: boolean;
  prompt?: PromptTemplate;
  prinzipienText?: string;
  rufeGemini?: ModellRuf;
  rufeClaude?: ModellRuf;
}): Promise<KohaerenzErgebnis> {
  let thesen = opts.thesen.filter(t => t.status !== "verworfen");
  if (opts.nurSpannung) thesen = thesen.filter(t => t.spannungen.includes(opts.nurSpannung!));
  const werk = opts.werk;
  const korpus = nurKuratiert(opts.korpus);
  const hash = eingabeHash({ thesen, werk, korpus });
  const heuristik = heuristischeKandidaten({ thesen, werk, korpus });

  let kandidaten = heuristik;
  let gemini: RichterStimme | null = null;
  let claude: RichterStimme | null = null;
  let mergeProtokoll: Pick<KohaerenzProtokoll, "uebereinstimmung" | "nurEiner"> = {
    uebereinstimmung: heuristik.map(k => ({
      schluessel: kandidatSchluessel(k),
      stimmen: ["heuristik"],
    })),
    nurEiner: [],
  };

  if (opts.live && opts.prompt && (opts.rufeGemini || opts.rufeClaude)) {
    const montiert = montiereRichterPrompt(opts.prompt, {
      prinzipienVersion: opts.prinzipienVersion,
      prinzipienText: opts.prinzipienText ?? "",
      thesen,
      werk,
      korpus,
    });
    if (opts.rufeGemini) {
      const r = await opts.rufeGemini(montiert.system, montiert.user);
      if ("error" in r) gemini = { anbieter: "gemini", modell: "gemini", kandidaten: [], fehler: r.error };
      else {
        const parsed = parseRichterJson(r.text) ?? [];
        gemini = { anbieter: "gemini", modell: r.model, kandidaten: parsed };
      }
    }
    if (opts.rufeClaude) {
      const r = await opts.rufeClaude(montiert.system, montiert.user);
      if ("error" in r) claude = { anbieter: "claude", modell: "claude", kandidaten: [], fehler: r.error };
      else {
        const parsed = parseRichterJson(r.text) ?? [];
        claude = { anbieter: "claude", modell: r.model, kandidaten: parsed };
      }
    }
    const merged = mergeLive(heuristik, gemini?.kandidaten ?? [], claude?.kandidaten ?? []);
    kandidaten = merged.kandidaten;
    mergeProtokoll = merged.protokoll;
  }

  const theseRefs = new Set(thesen.map(theseSchluessel));
  kandidaten = kandidaten.filter(k => theseRefs.has(k.these));

  const befunde = kandidaten.map(k =>
    baueKohaerenzBefund({
      kandidat: k,
      jetzt: opts.jetzt,
      prinzipienVersion: opts.prinzipienVersion,
      eingabeHash: hash,
    })
  );

  return {
    kandidaten,
    befunde,
    eingabeHash: hash,
    protokoll: {
      modus: opts.live && (opts.rufeGemini || opts.rufeClaude) ? "live" : "heuristik",
      gemini,
      claude,
      ...mergeProtokoll,
    },
  };
}

export function kohaerenzText(e: KohaerenzErgebnis): string {
  const zeilen = [
    `Kohärenzprüfung — ${e.kandidaten.length} Widerspruchskandidaten, alle unentschieden`,
    `Modus: ${e.protokoll.modus} · Eingabe-Hash ${e.eingabeHash}`,
    "raw-Korpus ist keine Rückkopplung. Markus entscheidet.",
    "",
  ];
  if (e.protokoll.gemini) {
    zeilen.push(
      `Gemini: ${e.protokoll.gemini.fehler ?? `${e.protokoll.gemini.kandidaten.length} Kandidaten (${e.protokoll.gemini.modell})`}`
    );
  }
  if (e.protokoll.claude) {
    zeilen.push(
      `Claude: ${e.protokoll.claude.fehler ?? `${e.protokoll.claude.kandidaten.length} Kandidaten (${e.protokoll.claude.modell})`}`
    );
  }
  if (e.protokoll.modus === "live") {
    zeilen.push(`Übereinstimmung: ${e.protokoll.uebereinstimmung.length}`);
    zeilen.push(`Nur eine Stimme: ${e.protokoll.nurEiner.length}`);
  }
  zeilen.push("");
  for (const k of e.kandidaten) {
    zeilen.push(`- ${k.these} ↔ ${k.art}:${k.gegen} [${k.uebereinstimmung}]`);
    zeilen.push(`    These: ${k.these_satz}`);
    zeilen.push(`    Gegen: ${k.gegen_satz}`);
  }
  if (!e.kandidaten.length) zeilen.push("Keine Kandidaten.");
  return zeilen.join("\n");
}

export function kohaerenzJson(e: KohaerenzErgebnis): string {
  return `${JSON.stringify({
    art: "kohaerenz",
    fassung: 1,
    eingabeHash: e.eingabeHash,
    kandidaten: e.kandidaten,
    protokoll: e.protokoll,
  }, null, 2)}\n`;
}

/** Werkstellen, die zu den Spannungen der Thesen gehören, plus alle Chunks der Thesen-Anker. */
export function werkFuerKohaerenz(
  werk: WerkStelle[],
  thesen: TheseRecord[],
  spannungen: SpannungenSpec,
  nurSpannung?: string
): WerkStelle[] {
  const ids = new Set<string>();
  for (const t of thesen) {
    if (t.werk_anker?.startsWith("werk:")) ids.add(t.werk_anker.slice(5));
  }
  for (const s of spannungen.spannungen) {
    if (nurSpannung && s.id !== nurSpannung) continue;
    for (const w of s.werkAnker) ids.add(w.chunk);
  }
  const nachId = new Map(werk.map(w => [w.id, w]));
  return [...ids].sort().flatMap(id => {
    const c = nachId.get(id);
    return c ? [c] : [];
  });
}
