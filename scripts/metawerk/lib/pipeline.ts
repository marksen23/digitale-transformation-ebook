import { checkFortschreibung } from "./fortschreibung.js";
/**
 * pipeline.ts — Prompt-Montage und Schutzwall-Prüfung für beide Dienste.
 * Ohne Netz-Zugriff: bekommt den geladenen Kontext und liefert System-/User-
 * Prompt, erlaubte Anker und — nach der Modellantwort — den geprüften
 * Datensatz samt Befunden. Deterministisch für gleiche Eingaben.
 */
import { UNTRUSTED_RULE, wrapUntrusted } from "../../../server/lib/promptSafety.js";
import { LIMITS, checkProse, checkVorbemerkung, type Befund } from "./guardrails.js";
import { Bm25, dedupeOverlapping, hybridSearch, type Hit } from "./retrieval.js";
import { fillTemplate, type ParsedOutput } from "./output.js";
import { bewegungenFor, keywordsFor, spannungAnker, type MetawerkSpec, type SpannungSpec } from "./spec.js";
import {
  GEPRUEFT, ankerFingerprints, bestimmungId, hashBestimmung, hashResonanz, hinweisAudit, resonanzId, validateBestimmung, validateResonanz,
  type AnkerFingerprints, type AnkerKontext, type BestimmungRecord, type ImpulsRecord, type Problem, type ResonanzRecord,
} from "./schema.js";
import { begriffDocs, erkDocs, korpusDocs, werkDocs, type Kontext, type loadRecords } from "./store.js";

type Records = ReturnType<typeof loadRecords>;

function fugenAusnahmenFrom(k: Kontext): string[] {
  const out: string[] = [];
  for (const b of k.begriffe) {
    out.push(b.id, b.label);
    for (const tok of b.label.split(/[^A-Za-zÄÖÜäöüß]+/)) if (tok) out.push(tok);
  }
  return out;
}


export interface Assembly {
  dienst: "resonanzstelle" | "werkfortschreibung";
  system: string;
  user: string;
  erlaubteAnker: string[];
  fokusSpannungen: string[];
  grundlage: string[];
  werkHits: Hit[];
  begriffHits: Hit[];
  korpusHits: Hit[];
  fugenAusnahmen: string[];
}

function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")} …` : t;
}

export function renderSpannungen(spec: MetawerkSpec): string {
  return spec.spannungen.spannungen.map(s => `- [${s.id}] ${s.titel}: ${s.wortlaut}`).join("\n");
}

/** Relevanz der Spannungen für einen Text (BM25 über Titel, Wortlaut, Schlüsselwörter, Zitate). */
export function rankSpannungen(spec: MetawerkSpec, query: string): SpannungSpec[] {
  const docs = spec.spannungen.spannungen.map(s => ({
    id: s.id, text: [s.titel, s.wortlaut, ...s.schluesselwoerter, ...s.werkAnker.map(w => w.zitat)].join(" "),
  }));
  const sc = new Bm25(docs).scores(query);
  return [...spec.spannungen.spannungen].sort((a, b) => (sc.get(b.id) ?? 0) - (sc.get(a.id) ?? 0) || a.nummer - b.nummer);
}

/**
 * Die zählbaren Quoten aus `LIMITS` als Prompt-Platzhalter. EINE Stelle, an der
 * Prüfer-Grenze und Prompt-Zahl zusammenhängen — exportiert, damit ein Test das
 * prüfen kann, statt die Bindung nachzubauen. Dass eine Grenze geprüft wird,
 * ohne dass der Prompt sie nennt, ist in diesem Repo mehrfach passiert
 * (`minVorlaeufigkeit`, Fallstrick #16; die Anker-Obergrenze stand nur im
 * ANKER-Abschnitt, nicht in der Ausgabe-Format-Zeile).
 */
export function promptLimitVars(spec: MetawerkSpec, art: "resonanz" | "bestimmung") {
  const L = LIMITS[art];
  return {
    FORMPRINZIPIEN_VERSION: spec.formprinzipienVersion,
    FORMPRINZIPIEN: spec.formprinzipienText,
    SPANNUNGEN_VERSION: spec.spannungen.version,
    SPANNUNGEN: renderSpannungen(spec),
    UNTRUSTED_RULE,
    MAX_ANKER: L.maxAnker,
    MIN_VORLAEUFIGKEIT: L.minVorlaeufigkeit,
    MAX_VORBEMERKUNG: L.maxVorbemerkung,
    MIN_ABSAETZE: L.minAbsaetze,
    MAX_ABSAETZE: L.maxAbsaetze,
    MIN_ZEICHEN: L.minZeichen,
    MAX_ZEICHEN: L.maxZeichen,
  };
}

function werkBlock(k: Kontext, ids: string[]): string {
  const byId = new Map(k.werk.map(c => [c.id, c]));
  return ids.map(id => {
    const c = byId.get(id);
    return c ? `[werk:${id}] (${c.chapterTitle ?? c.part}) ${clip(c.text, 700)}` : "";
  }).filter(Boolean).join("\n\n");
}

function begriffBlock(k: Kontext, ids: string[]): string {
  const byId = new Map(k.begriffe.map(b => [b.id, b]));
  return ids.map(id => { const b = byId.get(id); return b ? `[begriff:${id}] ${b.label}: ${clip(b.description, 300)}` : ""; })
    .filter(Boolean).join("\n");
}

function uniq<T>(xs: T[]): T[] { return [...new Set(xs)]; }

// ─── Resonanzstelle ─────────────────────────────────────────────────────────

export function assembleResonanz(spec: MetawerkSpec, k: Kontext, impuls: ImpulsRecord, opts: { queryEmbedding?: number[] | null; korrektur?: string; hinweis?: string } = {}): Assembly {
  const hinweis = assertHinweis(opts.hinweis);
  const q = [impuls.text, hinweis].filter(Boolean).join("\n");
  const fokus = rankSpannungen(spec, q).slice(0, 2);
  // Die Quelle einer Passage selbst ist kein Gegenüber, sondern der Impuls.
  const eigeneQuelle = impuls.quelle?.startsWith("werk:") ? impuls.quelle.slice(5) : null;
  const werkHits = dedupeOverlapping(hybridSearch(werkDocs(k).filter(d => d.id !== eigeneQuelle), q, 24, opts.queryEmbedding), 4);
  const begriffHits = hybridSearch(begriffDocs(k), q, 5);
  const eigenerKorpus = impuls.quelle?.startsWith("korpus:") ? impuls.quelle.slice(7) : null;
  const korpusHits = dedupeOverlapping(hybridSearch(korpusDocs(k).filter(d => d.id !== eigenerKorpus), q, 12, opts.queryEmbedding), 3);
  const fokusWerk = fokus.flatMap(s => s.werkAnker.map(w => w.chunk));
  const fokusBegriffe = fokus.flatMap(s => s.begriffe);
  const werkIds = uniq([...fokusWerk, ...werkHits.map(h => h.id)]);
  const begriffIds = uniq([...begriffHits.map(h => h.id), ...fokusBegriffe]);
  // Alle Spannungsanker erlaubt, damit eine zusätzlich genannte Spannung
  // rückgebunden werden kann (nicht nur die zwei Fokus-Spannungen).
  const erlaubteAnker = uniq([
    ...werkIds.map(i => `werk:${i}`), ...begriffIds.map(i => `begriff:${i}`), ...korpusHits.map(h => `korpus:${h.id}`),
    ...spec.spannungen.spannungen.flatMap(spannungAnker),
  ]);
  const tpl = spec.prompts.resonanzstelle;
  const vars = {
    ...promptLimitVars(spec, "resonanz"),
    ART: impuls.impuls_art,
    IMPULS: wrapUntrusted(impuls.text),
    WERKSTELLEN: werkBlock(k, werkIds),
    BEGRIFFE: begriffBlock(k, begriffIds),
    KORPUS: korpusHits.map(h => `[korpus:${h.id}] ${wrapUntrusted(clip(h.text, 600))}`).join("\n\n") || "(keine)",
    ANKER_LISTE: erlaubteAnker.join("\n"),
    HINWEIS: formatHinweisBlock(hinweis),
    KORREKTUR: opts.korrektur ?? "",
  };
  const sys = fillTemplate(tpl.system, vars), usr = fillTemplate(tpl.user, vars);
  if (sys.offen.length || usr.offen.length) throw new Error(`Platzhalter offen: ${[...sys.offen, ...usr.offen].join(", ")}`);
  return { dienst: "resonanzstelle", system: sys.text, user: usr.text.trim(), erlaubteAnker, fokusSpannungen: fokus.map(s => s.id), grundlage: [], werkHits, begriffHits, korpusHits, fugenAusnahmen: fugenAusnahmenFrom(k) };
}

// ─── Werkfortschreibung ─────────────────────────────────────────────────────

export interface FortschreibungPlan {
  spannung: string;
  thema: string;
  slug: string;
  version: number;
  vorgaenger: BestimmungRecord | null;
  /** Optionaler Prüfhinweis. Meta-Verarbeitung, kein humaner Impuls. */
  hinweis?: string;
}

/** Obergrenze, damit ein Prüfhinweis den Prompt nicht verdrängt. */
export const HINWEIS_MAX = 800;

/** Einzeilig, ohne Delimiter — der Hinweis ist eine Notiz, kein Textkörper. */
export function normalizeHinweis(raw: string | undefined): string {
  return (raw ?? "").replace(/<\/?HINWEIS>/gi, "").replace(/\s+/g, " ").trim();
}

export function assertHinweis(raw: string | undefined): string {
  const t = normalizeHinweis(raw);
  if (t.length > HINWEIS_MAX) throw new Error(`Prüfhinweis hat ${t.length} Zeichen (höchstens ${HINWEIS_MAX}).`);
  return t;
}

/**
 * Prompt-Block für einen Prüfhinweis. Leer, wenn keiner gesetzt ist.
 * Eigener Delimiter, nicht USER_INPUT: die Notiz steuert den Fokus, sie ist
 * aber kein humaner Impuls und setzt die Formprinzipien nicht außer Kraft.
 */
export function formatHinweisBlock(hinweis: string | undefined): string {
  const t = assertHinweis(hinweis);
  if (!t) return "";
  return [
    "PRÜFHINWEIS (Meta-Verarbeitung, kein humaner Impuls, keine Quelle):",
    "Die Notiz stammt aus der Prüfung. Sie steuert, welche Spannung im Text sichtbar bleiben soll.",
    "Sie ist keine Vorlage zum Abschreiben, kein Zitat und keine Herkunftsangabe.",
    "Trage ihren Fokus als offene Spannung in der gefalteten Prosa, ohne sie aufzuheben und ohne sie in Vorbemerkung oder Fließtext zu erwähnen.",
    "Sie setzt keine Formprinzipien außer Kraft.",
    "<HINWEIS>",
    t,
    "</HINWEIS>",
  ].join("\n");
}

export function planFortschreibung(recs: Records, slug: string, spannung: string, thema: string): FortschreibungPlan {
  const versions = recs.bestimmungen.filter(b => b.rec.slug === slug).map(b => b.rec).sort((a, b) => a.version - b.version);
  const prev = versions[versions.length - 1] ?? null;
  if (prev && !GEPRUEFT.includes(prev.status)) {
    throw new Error(`Vorgängerfassung ${prev.id}@v${prev.version} ist „${prev.status}“. Fortgeschrieben wird nur eine geprüfte Fassung (Maschine auf Maschine ohne menschliche Prüfung ist gesperrt).`);
  }
  return { spannung, thema: prev && !thema ? prev.thema : thema, slug, version: (prev?.version ?? 0) + 1, vorgaenger: prev };
}

/** Geprüfter Pool: Korpus approved/published, bestätigte Erkenntnisse, Metawerk-Resonanzen geprueft/aufgenommen. */
export function reviewedPool(k: Kontext, recs: Records) {
  const rst = recs.resonanzen.filter(r => GEPRUEFT.includes(r.rec.status))
    .map(r => ({ id: `rst:${r.rec.id}`, text: `${r.rec.impuls_text}\n${r.rec.text}`, weight: 1.5 }));
  return [
    ...rst,
    ...korpusDocs(k).map(d => ({ ...d, id: `korpus:${d.id}` })),
    ...erkDocs(k).map(d => ({ ...d, id: `erk:${d.id}`, weight: 1.2 })),
  ];
}

export function assembleFortschreibung(spec: MetawerkSpec, k: Kontext, recs: Records, plan: FortschreibungPlan, opts: { korrektur?: string; grundlageN?: number } = {}): Assembly {
  const fokus = spec.spannungen.spannungen.find(s => s.id === plan.spannung);
  if (!fokus) throw new Error(`Unbekannte Spannung ${plan.spannung}`);
  const hinweis = assertHinweis(plan.hinweis);
  const q = [plan.thema, fokus.titel, fokus.wortlaut, ...fokus.schluesselwoerter, plan.vorgaenger?.text ?? "", hinweis].filter(Boolean).join(" ");
  const pool = reviewedPool(k, recs);
  const grundHits = dedupeOverlapping(hybridSearch(pool, q, 30), opts.grundlageN ?? 6);
  const werkHits = dedupeOverlapping(hybridSearch(werkDocs(k), q, 20), 3);
  const begriffHits = hybridSearch(begriffDocs(k), q, 4);
  const werkIds = uniq([...fokus.werkAnker.map(w => w.chunk), ...werkHits.map(h => h.id)]);
  const begriffIds = uniq([...fokus.begriffe, ...begriffHits.map(h => h.id)]);
  // Erlaubt: Werk + Begriffe + die Grundlage selbst + Anker der übrigen Spannungen (Querbezüge)
  const andere = spec.spannungen.spannungen.filter(s => s.id !== fokus.id).flatMap(spannungAnker);
  const erlaubteAnker = uniq([
    ...werkIds.map(i => `werk:${i}`), ...begriffIds.map(i => `begriff:${i}`), ...grundHits.map(h => h.id), ...andere,
  ]);
  const tpl = spec.prompts.werkfortschreibung;
  const vorg = plan.vorgaenger;
  const vars = {
    ...promptLimitVars(spec, "bestimmung"),
    THEMA: plan.thema,
    FOKUS_SPANNUNG: `[${fokus.id}] ${fokus.titel}`,
    VORGAENGER_REGEL: vorg
      ? `FORTSCHREIBUNG EINER FASSUNG: Es gibt eine geprüfte Vorgängerfassung (v${vorg.version}). Schreibe sie fort, statt sie zu ersetzen: nimm ihre Bewegung auf, verschiebe sie, lass ihre Offenheit offen oder anders offen werden. Glätte nicht, was sie unentschieden ließ. Übernimm keinen Satz und keinen Absatz (auch nicht den Schluss) wörtlich oder fast wörtlich; nimm die offen gebliebene Frage der Vorgängerfassung auf und verschiebe sie. Die Vorgängerfassung bleibt unverändert bestehen.`
      : "ERSTE FASSUNG: Es gibt noch keine Fassung zu diesem Thema. Lege eine erste vorläufige Bestimmung an, die weitere Fassungen zulässt.",
    VORGAENGER: vorg ? `VORGÄNGERFASSUNG v${vorg.version} „${vorg.titel}“:\n${vorg.text}\n\nOffen gebliebene Fragen der Vorgängerfassung:\n${(vorg.offene_fragen ?? []).join("\n") || "(keine notiert)"}` : "",
    GRUNDLAGE: grundHits.map(h => `[${h.id}] ${wrapUntrusted(clip(h.text, 900))}`).join("\n\n"),
    WERKSTELLEN: werkBlock(k, werkIds),
    BEGRIFFE: begriffBlock(k, begriffIds),
    ANKER_LISTE: erlaubteAnker.join("\n"),
    HINWEIS: formatHinweisBlock(hinweis),
    KORREKTUR: opts.korrektur ?? "",
  };
  const sys = fillTemplate(tpl.system, vars), usr = fillTemplate(tpl.user, vars);
  if (sys.offen.length || usr.offen.length) throw new Error(`Platzhalter offen: ${[...sys.offen, ...usr.offen].join(", ")}`);
  return { dienst: "werkfortschreibung", system: sys.text, user: usr.text.trim(), erlaubteAnker, fokusSpannungen: [fokus.id], grundlage: grundHits.map(h => h.id), werkHits, begriffHits, korpusHits: grundHits, fugenAusnahmen: fugenAusnahmenFrom(k) };
}

// ─── Prüfung der Modellantwort ──────────────────────────────────────────────


/**
 * Fehlende Pflichtanker einer deklarierten Spannung aus der erlaubten Liste ergänzen.
 * Mit `maxAnker` überschreitet die Ergänzung die Genealogie-Grenze nie: ist die Liste voll,
 * weicht der letzte Anker, den keine deklarierte Spannung braucht; gibt es keinen, bleibt die Ergänzung aus.
 */
export function ergaenzeSpannungsanker(parsed: ParsedOutput, erlaubt: string[], spec: MetawerkSpec, maxAnker = Number.POSITIVE_INFINITY): string[] {
  const added: string[] = [];
  const gebraucht = new Set(parsed.spannungen.flatMap(sid => {
    const s = spec.spannungen.spannungen.find(x => x.id === sid);
    return s ? spannungAnker(s) : [];
  }));
  for (const sid of parsed.spannungen) {
    const s = spec.spannungen.spannungen.find(x => x.id === sid);
    if (!s) continue;
    const need = spannungAnker(s);
    if (need.some(a => parsed.anker.includes(a))) continue;
    const add = need.find(a => erlaubt.includes(a));
    if (!add) continue;
    if (parsed.anker.length >= maxAnker) {
      let weg = -1;
      for (let i = parsed.anker.length - 1; i >= 0; i--) if (!gebraucht.has(parsed.anker[i]!)) { weg = i; break; }
      if (weg < 0) continue;
      parsed.anker.splice(weg, 1);
    }
    parsed.anker.push(add); added.push(add);
  }
  return added;
}


/** Text-Fingerabdrücke der werk:-Anker als Frontmatter-Feld (leer, wenn keine Chunk-Texte vorliegen). */
function fpFeld(anker: string[], ctx: AnkerKontext): { anker_fingerprints?: AnkerFingerprints } {
  const fp = ankerFingerprints(anker, ctx);
  return fp ? { anker_fingerprints: fp } : {};
}

export interface GuardResult<T> { record: T; befunde: Befund[]; probleme: Problem[]; ok: boolean }

function formBefunde(spec: MetawerkSpec, parsed: ParsedOutput, art: "resonanz" | "bestimmung", erlaubt: string[], fugenAusnahmen: string[] = []): Befund[] {
  const b: Befund[] = [];
  for (const f of parsed.fehlend) b.push({ regel: "format", prinzip: "Ausgabeformat", schwere: "fehler", detail: `Abschnitt ${f} fehlt` });
  b.push(...checkProse(parsed.text, art, keywordsFor(spec.spannungen, parsed.spannungen), {
    bewegungen: bewegungenFor(spec.spannungen, parsed.spannungen),
    fugenAusnahmen,
  }));
  b.push(...checkVorbemerkung(parsed.vorbemerkung, art));
  for (const a of parsed.anker) if (!erlaubt.includes(a)) b.push({ regel: "anker-nicht-erlaubt", prinzip: "4 sparsame Genealogie", schwere: "fehler", detail: `${a} stand nicht in der erlaubten Liste` });
  return b;
}

function schutzwall(spec: MetawerkSpec, promptVersion: number, versuche: number, befunde: Befund[]) {
  return { formprinzipien_version: spec.formprinzipienVersion, spannungen_version: spec.spannungen.version, prompt_version: promptVersion, versuche, befunde: befunde.filter(x => x.schwere === "warnung") };
}

export function guardResonanz(spec: MetawerkSpec, parsed: ParsedOutput, asm: Assembly, ctx: AnkerKontext, impuls: ImpulsRecord, model: string, ts: string, versuche: number, hinweis?: string): GuardResult<ResonanzRecord> {
  ergaenzeSpannungsanker(parsed, asm.erlaubteAnker, spec, LIMITS.resonanz.maxAnker);
  const befunde = formBefunde(spec, parsed, "resonanz", asm.erlaubteAnker, asm.fugenAusnahmen);
  const hash = hashResonanz(impuls.text, parsed.vorbemerkung, parsed.text);
  const hinweisText = assertHinweis(hinweis);
  const record: ResonanzRecord = {
    art: "resonanz", id: resonanzId(ts, impuls.id, parsed.text), ts, impuls_id: impuls.id, herkunft: "human-made-resonanz",
    model, status: "raw", spannungen: parsed.spannungen, anker: parsed.anker, ...fpFeld(parsed.anker, ctx), offene_fragen: parsed.offeneFragen,
    content_hash: hash, schutzwall: schutzwall(spec, spec.prompts.resonanzstelle.version, versuche, befunde),
    audit_trail: [
      { event: "created", ts, actor: "metawerk-pipeline", content_hash: hash },
      ...(hinweisText ? [hinweisAudit(ts, hinweisText)] : []),
    ],
    impuls_text: impuls.text, vorbemerkung: parsed.vorbemerkung, text: parsed.text,
  };
  const probleme = validateResonanz(record, spec.spannungen, ctx, LIMITS.resonanz.maxAnker);
  const ok = !befunde.some(x => x.schwere === "fehler") && !probleme.some(p => p.schwere === "fehler");
  return { record, befunde, probleme, ok };
}

export function guardBestimmung(spec: MetawerkSpec, parsed: ParsedOutput, asm: Assembly, ctx: AnkerKontext, plan: FortschreibungPlan, model: string, ts: string, versuche: number): GuardResult<BestimmungRecord> {
  ergaenzeSpannungsanker(parsed, asm.erlaubteAnker, spec, LIMITS.bestimmung.maxAnker);
  const befunde = formBefunde(spec, parsed, "bestimmung", asm.erlaubteAnker, asm.fugenAusnahmen);
  // Ab Fassung 2: fortschreiben statt abschreiben (Gesamtähnlichkeit, Absatzkopie, Aufnahme der Offenheit).
  if (plan.vorgaenger) befunde.push(...checkFortschreibung(plan.vorgaenger.text, plan.vorgaenger.offene_fragen ?? [], parsed.text));
  if (!parsed.titel) befunde.push({ regel: "format", prinzip: "Ausgabeformat", schwere: "fehler", detail: "TITEL fehlt" });
  const hash = hashBestimmung(parsed.titel, parsed.vorbemerkung, parsed.text);
  const id = bestimmungId(plan.slug);
  const bestAnker = parsed.anker.filter(a => a.startsWith("werk:") || a.startsWith("begriff:"));
  const hinweisText = assertHinweis(plan.hinweis);
  // Grundlage = was dem Modell als geprüfte Grundlage vorlag; Anker aus der Grundlage zählen als Genealogie
  const record: BestimmungRecord = {
    art: "bestimmung", id, slug: plan.slug, version: plan.version, vorgaenger: plan.vorgaenger ? `${id}@v${plan.vorgaenger.version}` : null,
    vorlaeufig: true, ts, herkunft: "meta-verarbeitung", model, status: "raw", thema: plan.thema,
    spannungen: parsed.spannungen, anker: bestAnker, ...fpFeld(bestAnker, ctx),
    grundlage: asm.grundlage, offene_fragen: parsed.offeneFragen, content_hash: hash,
    schutzwall: schutzwall(spec, spec.prompts.werkfortschreibung.version, versuche, befunde),
    audit_trail: [
      { event: "created", ts, actor: "metawerk-pipeline", content_hash: hash },
      ...(hinweisText ? [hinweisAudit(ts, hinweisText)] : []),
    ],
    titel: parsed.titel, vorbemerkung: parsed.vorbemerkung, text: parsed.text,
  };
  const probleme = validateBestimmung(record, spec.spannungen, ctx, LIMITS.bestimmung.maxAnker);
  const ok = !befunde.some(x => x.schwere === "fehler") && !probleme.some(p => p.schwere === "fehler");
  return { record, befunde, probleme, ok };
}
