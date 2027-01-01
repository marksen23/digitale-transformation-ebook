/**
 * validate.ts — deterministische Prüfung des Begründungsgangs.
 *
 * Kein Modell, kein Netz. Zitattreue, Zyklen, Literaturkennungen, Referenzen
 * und Unveränderlichkeit. Was ein Mensch bestätigen muss (Lesart, Stelle,
 * Grundsatz), bleibt null oder eine Warnung, bis er es tut.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { PHILOSOPHERS } from "../../../client/src/data/philosophyMap.js";
import {
  STATUS,
  normWerkText,
  parseAnker,
  werkFingerprint,
  type AnkerFingerprints,
  type Problem,
} from "../lib/schema.js";
import { loadSpec } from "../lib/spec.js";
import { ROOT, loadKontext, loadRecords } from "../lib/store.js";
import { geltenderStand } from "./fassungen.js";
import { checkDoi, checkIsbn } from "./kennung.js";
import {
  cycleText,
  definitionEdges,
  derivationEdges,
  findCycle,
  unbegruendetePraemissen,
} from "./graph.js";
import { parseFormel, type LogikNotation } from "./logik.js";
import { verloreneEinschraenkung } from "./modalitaet.js";
import { normZitat, zitatInChunk } from "./zitat.js";
import {
  doppelteBefunde,
  ARG_REF_RE,
  BEFUND_ERGEBNIS,
  FORMALISIERUNG_NOTATION,
  DEF_REF_RE,
  DEFINITIONSART,
  EINWAND_ART,
  EINWAND_ROLLE,
  HERKUNFT_FUER,
  ID_RE,
  PRUEFART,
  istMenschlicherActor,
  QUELLEN_TYP,
  SATZ_ART,
  SCHLUSSFORM,
  THESE_REF_RE,
  apparatArtForFile,
  auditProbleme,
  hashBefund,
  hashText,
  hashThese,
  statusErlaubt,
  versionsRef,
  compareApparatRevision,
  type ApparatDatei,
  type ApparatKind,
  type ApparatRecord,
  type ArgumentRecord,
  type BefundRecord,
  type DefinitionRecord,
  type EinwandRecord,
  type ErwiderungRecord,
  type OffenRecord,
  type QuelleRecord,
  type TheseRecord,
} from "./schema.js";
import { ladeBegriffe } from "./begriffe.js";
import { artefaktPfad, leseArtefakt, pruefeVeroeffentlichung } from "./export.js";
import {
  apparatVerzeichnis,
  loadApparat,
  loadApparatPrinzipien,
  type ApparatBestand,
} from "./store.js";

export interface ApparatKontext {
  werkTexte: Map<string, string>;
  begriffe: Set<string>;
  korpus: Set<string>;
  erkenntnisse: Set<string>;
  spannungen: Set<string>;
  metawerkResonanzen: Set<string>;
}

export function apparatKontextAusRepo(root = ROOT): ApparatKontext {
  const k = loadKontext();
  const spec = loadSpec(root);
  const recs = loadRecords();
  return {
    werkTexte: new Map(k.werk.map(c => [c.id, c.text])),
    begriffe: new Set(ladeBegriffe(root).map(b => b.id)),
    korpus: new Set(k.korpus.map(e => e.id)),
    erkenntnisse: new Set(k.erkenntnisse.map(e => e.id)),
    spannungen: new Set(spec.spannungen.spannungen.map(s => s.id)),
    metawerkResonanzen: new Set(recs.resonanzen.map(r => r.rec.id)),
  };
}

function prob(
  out: Problem[],
  id: string,
  regel: string,
  detail: string,
  schwere: Problem["schwere"] = "fehler"
): void {
  out.push({ id, regel, detail, schwere });
}

function stringListe(
  fm: Record<string, unknown>,
  key: string,
  id: string,
  out: Problem[],
  pflicht: boolean
): string[] | null {
  if (!(key in fm)) {
    if (pflicht) prob(out, id, "schema", `${key} fehlt`);
    return pflicht ? null : [];
  }
  const v = fm[key];
  if (!Array.isArray(v) || v.some(x => typeof x !== "string")) {
    prob(out, id, "schema", `${key} muss eine Liste von Zeichenketten sein`);
    return null;
  }
  return v as string[];
}

function gemeinsam(
  out: Problem[],
  r: ApparatRecord,
  kind: ApparatKind,
  prinzipienVersion: number
): void {
  const id = r.id || kind;
  if (!ID_RE[kind].test(r.id))
    prob(out, id, "schema", `id-Format passt nicht zu ${kind}`);
  if (!r.vorlaeufig)
    prob(out, id, "nie-vollendet", "vorlaeufig muss true sein");
  if (!statusErlaubt(r.status))
    prob(
      out,
      id,
      "status",
      `Status „${r.status}“ nicht erlaubt (${STATUS.join("/")}; nie bewiesen, nie vollendet)`
    );
  if (!HERKUNFT_FUER[kind].includes(r.herkunft as never)) {
    prob(
      out,
      id,
      "herkunft",
      `herkunft „${r.herkunft}“ passt nicht zu ${kind} (${HERKUNFT_FUER[kind].join("|")})`
    );
  }
  if (!r.model) prob(out, id, "herkunft", "model fehlt (ohne Modell: keines)");
  if (r.herkunft === "werk-zitat" && r.model !== "keines")
    prob(
      out,
      id,
      "herkunft",
      "ein Werkzitat trägt kein Modell (model: keines)"
    );
  if (r.herkunft === "modell-einwand" && r.model === "keines")
    prob(out, id, "herkunft", "modell-einwand nennt das Modell");
  if (
    kind === "befund" &&
    r.kind === "befund" &&
    r.pruefart !== "extraktion" &&
    r.model !== "keines"
  ) {
    prob(
      out,
      id,
      "herkunft",
      "Prüfbefunde außer dem Extraktionsprotokoll kommen ohne Modell zustande"
    );
  }
  if (!r.ts || !/^\d{4}-\d{2}-\d{2}T/.test(r.ts))
    prob(out, id, "schema", "ts fehlt oder ist kein ISO-Zeitstempel");
  if (
    !Number.isInteger(r.apparatprinzipien_version) ||
    r.apparatprinzipien_version < 1
  ) {
    prob(out, id, "schema", "apparatprinzipien_version fehlt");
  } else if (
    Number.isInteger(prinzipienVersion) &&
    r.apparatprinzipien_version !== prinzipienVersion
  ) {
    prob(
      out,
      id,
      "apparatprinzipien",
      `Fassung ${r.apparatprinzipien_version} ≠ aktuelle Apparatprinzipien ${prinzipienVersion}`,
      "warnung"
    );
  }
  if ("audit_trail" in r) {
    for (const a of auditProbleme(id, r.status, r.content_hash, r.audit_trail))
      prob(out, id, a.regel, a.detail);
  }
}

function versionsspur(
  out: Problem[],
  id: string,
  slug: string,
  version: number,
  vorgaenger: string | null,
  prefix: string
): void {
  if (id !== `${prefix}${slug}`)
    prob(out, id, "schema", `id ${id} ≠ ${prefix}${slug}`);
  if (!Number.isInteger(version) || version < 1)
    prob(out, id, "version", "version muss ganze Zahl ≥ 1 sein");
  if (version === 1 && vorgaenger)
    prob(out, id, "version", "v1 hat keinen Vorgänger");
  if (version > 1 && vorgaenger !== `${id}@v${version - 1}`)
    prob(out, id, "version", `vorgaenger muss ${id}@v${version - 1} sein`);
}

function pfad(out: Problem[], rel: string, erwartet: string, id: string): void {
  if (rel !== erwartet) prob(out, id, "pfad", `Datei ${rel} ≠ ${erwartet}`);
}

function hashPasst(
  out: Problem[],
  id: string,
  ist: string,
  soll: string
): void {
  if (ist !== soll)
    prob(out, id, "hash", `content_hash ${ist || "—"} ≠ berechnet ${soll}`);
}

function spannungen(
  out: Problem[],
  id: string,
  liste: string[] | null,
  bekannt: Set<string>
): void {
  if (!liste || liste.length === 0) {
    prob(out, id, "spannungen", "mindestens eine bestimmende Spannung nennen");
    return;
  }
  for (const s of liste)
    if (!bekannt.has(s))
      prob(out, id, "spannungen", `unbekannte Spannung ${s}`);
}

function zitatPruefen(
  out: Problem[],
  id: string,
  herkunft: string,
  zitat: string | undefined,
  werkAnker: string | undefined,
  werk: Map<string, string>,
  satz?: string
): void {
  if (herkunft === "werk-zitat") {
    if (!zitat?.trim())
      prob(
        out,
        id,
        "zitat-treue",
        "Herkunft werk-zitat braucht ein wörtliches Zitat"
      );
    if (!werkAnker)
      prob(out, id, "zitat-treue", "Herkunft werk-zitat braucht werk_anker");
    if (
      satz !== undefined &&
      zitat !== undefined &&
      normZitat(satz) !== normZitat(zitat)
    ) {
      prob(
        out,
        id,
        "zitat-treue",
        "bei Herkunft werk-zitat ist der Satz das Zitat, nicht eine Glosse"
      );
    }
  }
  if (!zitat?.trim()) return;
  if (!werkAnker) {
    prob(out, id, "zitat-treue", "Zitat ohne werk_anker");
    return;
  }
  const p = parseAnker(werkAnker);
  if (!p || p.typ !== "werk") {
    prob(out, id, "schema", `werk_anker „${werkAnker}“ muss werk:<chunk> sein`);
    return;
  }
  const text = werk.get(p.id);
  if (text === undefined) {
    prob(
      out,
      id,
      "referenz",
      `Werkstelle ${p.id} existiert nicht in werk-chunks.json`
    );
    return;
  }
  if (!zitatInChunk(zitat, text))
    prob(out, id, "zitat-treue", `Zitat steht nicht wörtlich in werk:${p.id}`);
}

function fingerabdruck(
  out: Problem[],
  id: string,
  anker: string[],
  werkAnker: string | undefined,
  fps: AnkerFingerprints | undefined,
  werk: Map<string, string>
): void {
  const liste = anker.filter(a => a.startsWith("werk:"));
  if (werkAnker && !liste.includes(werkAnker)) liste.push(werkAnker);
  for (const a of liste) {
    const p = parseAnker(a);
    if (!p || p.typ !== "werk") continue;
    const fp = fps?.[a];
    const text = werk.get(p.id);
    if (text === undefined) {
      const neu = fp ? chunkUeberFingerabdruck(fp, werk) : null;
      if (neu)
        prob(
          out,
          id,
          "anker-fingerprint",
          `Werkstelle ${p.id} fehlt; Text steht jetzt in werk:${neu}`,
          "warnung"
        );
      else
        prob(
          out,
          id,
          "referenz",
          `Werkstelle ${p.id} existiert nicht in werk-chunks.json`
        );
      continue;
    }
    if (!fp) {
      prob(out, id, "anker-fingerprint", `Fingerabdruck für ${a} fehlt`);
      continue;
    }
    if (
      werkFingerprint(text) !== fp.fp ||
      !normWerkText(text).startsWith(fp.anfang)
    ) {
      prob(
        out,
        id,
        "anker-fingerprint",
        `Fingerabdruck von ${a} passt nicht zum Chunk-Text`
      );
    }
  }
}

function chunkUeberFingerabdruck(
  fp: { fp: string; anfang: string },
  werk: Map<string, string>
): string | null {
  const exact: string[] = [];
  const begin: string[] = [];
  for (const [cid, text] of werk) {
    if (fp.fp && werkFingerprint(text) === fp.fp) exact.push(cid);
    else if (fp.anfang && normWerkText(text).startsWith(fp.anfang))
      begin.push(cid);
  }
  if (exact.length === 1) return exact[0];
  if (exact.length === 0 && begin.length === 1) return begin[0];
  return null;
}

function ankerAufloesen(
  out: Problem[],
  id: string,
  anker: string[],
  ctx: ApparatKontext
): void {
  for (const a of anker) {
    const p = parseAnker(a);
    if (!p) {
      prob(
        out,
        id,
        "schema",
        `Anker „${a}“ hat kein gültiges Format (werk:|begriff:|korpus:|erk:|rst:)`
      );
      continue;
    }
    if (p.typ === "werk") continue;
    if (p.typ === "begriff" && !ctx.begriffe.has(p.id))
      prob(
        out,
        id,
        "referenz",
        `Begriff ${p.id} existiert nicht im Begriffsnetz`
      );
    if (p.typ === "korpus" && !ctx.korpus.has(p.id))
      prob(out, id, "referenz", `Korpus-Eintrag ${p.id} existiert nicht`);
    if (p.typ === "erk" && !ctx.erkenntnisse.has(p.id))
      prob(out, id, "referenz", `Erkenntnis ${p.id} existiert nicht`);
    if (p.typ === "rst" && !ctx.metawerkResonanzen.has(p.id))
      prob(out, id, "referenz", `Metawerk-Resonanz ${p.id} existiert nicht`);
  }
}

function praemissenAnzahl(fm: Record<string, unknown>): number {
  return Array.isArray(fm.praemissen) ? fm.praemissen.length : 0;
}

function formelnPruefen(
  out: Problem[],
  id: string,
  v: unknown,
  notation: LogikNotation,
  erwartet: number
): void {
  if (v == null || typeof v !== "object" || Array.isArray(v)) {
    prob(out, id, "schema", `${notation} braucht formeln mit praemissen und folgerung`);
    return;
  }
  const o = v as Record<string, unknown>;
  const liste = Array.isArray(o.praemissen) ? o.praemissen : null;
  if (!liste || liste.some(x => typeof x !== "string")) {
    prob(out, id, "schema", "formeln.praemissen muss eine Liste von Formeln sein");
    return;
  }
  if (liste.length !== erwartet) {
    prob(
      out,
      id,
      "schema",
      `formeln.praemissen hat ${liste.length} Formeln, das Argument ${erwartet} Prämissen`
    );
  }
  liste.forEach((formel, i) => {
    if (typeof formel !== "string") return;
    const geparst = parseFormel(formel, notation);
    if (!geparst.ok) prob(out, id, "schema", `Prämissen-Formel ${i + 1}: ${geparst.fehler}`);
  });
  if (typeof o.folgerung !== "string" || !o.folgerung.trim()) {
    prob(out, id, "schema", "formeln.folgerung fehlt");
    return;
  }
  const folgerung = parseFormel(o.folgerung, notation);
  if (!folgerung.ok) prob(out, id, "schema", `Folgerungs-Formel: ${folgerung.fehler}`);
}

function formelAufThesePruefen(
  out: Problem[],
  id: string,
  art: string,
  v: unknown
): void {
  if (art !== "grundsatz") {
    prob(out, id, "schema", "eine Formel trägt nur ein Grundsatz");
    return;
  }
  if (v == null || typeof v !== "object" || Array.isArray(v)) {
    prob(out, id, "schema", "formel muss ein Objekt sein");
    return;
  }
  const o = v as Record<string, unknown>;
  const notation = typeof o.notation === "string" ? o.notation : "";
  if (notation !== "aussagenlogik" && notation !== "modallogik") {
    prob(out, id, "schema", "formel.notation ist aussagenlogik oder modallogik");
  }
  if (typeof o.lesart !== "string" || !o.lesart.trim()) {
    prob(out, id, "schema", "formel.lesart fehlt");
  }
  if (!("lesart_bestaetigt_von" in o)) {
    prob(out, id, "schema", "formel.lesart_bestaetigt_von fehlt (null, solange niemand die Lesart bestätigt hat)");
  } else if (o.lesart_bestaetigt_von !== null && !istMenschlicherActor(
    typeof o.lesart_bestaetigt_von === "string" ? o.lesart_bestaetigt_von : ""
  )) {
    prob(out, id, "schema", "formel.lesart_bestaetigt_von ist entweder null oder der Name eines Menschen");
  }
  if (typeof o.ausdruck !== "string" || !o.ausdruck.trim()) {
    prob(out, id, "schema", "formel.ausdruck fehlt");
    return;
  }
  if (notation === "aussagenlogik" || notation === "modallogik") {
    const geparst = parseFormel(o.ausdruck, notation);
    if (!geparst.ok) prob(out, id, "schema", `formel.ausdruck: ${geparst.fehler}`);
  }
}

function formalisierungPruefen(
  out: Problem[],
  id: string,
  fm: Record<string, unknown>
): void {
  if (!("formalisierung" in fm) || fm.formalisierung == null) return;
  const v = fm.formalisierung;
  if (typeof v !== "object" || Array.isArray(v)) {
    prob(out, id, "schema", "formalisierung muss ein Objekt sein");
    return;
  }
  const o = v as Record<string, unknown>;
  const notation = typeof o.notation === "string" ? o.notation : "";
  if (notation === "z3" || notation === "lean") {
    prob(
      out,
      id,
      "schema",
      "z3 und lean sind keine Notation. Die Notation ist argumentkarte, aussagenlogik oder modallogik; Z3 ist das Werkzeug der Prüfung"
    );
  } else if (!FORMALISIERUNG_NOTATION.includes(notation as never)) {
    prob(
      out,
      id,
      "schema",
      `notation „${notation}“ (${FORMALISIERUNG_NOTATION.join("|")})`
    );
  }
  if (typeof o.lesart !== "string" || !o.lesart.trim())
    prob(out, id, "schema", "formalisierung.lesart fehlt");
  const formelnDa = "formeln" in o && o.formeln != null;
  if (notation === "argumentkarte" && formelnDa) {
    prob(out, id, "schema", "eine Argumentkarte trägt keine Formeln");
  }
  if (notation === "aussagenlogik" || notation === "modallogik") {
    formelnPruefen(out, id, o.formeln, notation, praemissenAnzahl(fm));
  }
  if (!("lesart_bestaetigt_von" in o))
    prob(
      out,
      id,
      "schema",
      "lesart_bestaetigt_von fehlt (null, solange niemand die Lesart bestätigt hat)"
    );
  else if (
    o.lesart_bestaetigt_von !== null &&
    !istMenschlicherActor(typeof o.lesart_bestaetigt_von === "string" ? o.lesart_bestaetigt_von : "")
  ) {
    prob(
      out,
      id,
      "schema",
      "lesart_bestaetigt_von ist entweder null oder der Name eines Menschen"
    );
  }
}

function stelleShape(v: unknown): {
  ok: boolean;
  angabe: string;
  bestaetigt_von: string | null;
} {
  if (v == null || typeof v !== "object" || Array.isArray(v))
    return { ok: false, angabe: "", bestaetigt_von: null };
  const o = v as Record<string, unknown>;
  const angabe = typeof o.angabe === "string" ? o.angabe : "";
  const von = o.bestaetigt_von;
  if (von !== null && typeof von !== "string")
    return { ok: false, angabe, bestaetigt_von: null };
  return {
    ok: typeof o.angabe === "string",
    angabe,
    bestaetigt_von: typeof von === "string" ? von : null,
  };
}

function startliste(
  philosoph: string,
  titel: string,
  jahr: number
): string | null {
  const p = PHILOSOPHERS.find(x => x.id === philosoph);
  if (!p) return `Philosoph „${philosoph}“ steht nicht in philosophyMap.ts`;
  const w = p.keyWorks.find(k => k.title === titel && k.year === jahr);
  if (!w)
    return `„${titel}“ (${jahr}) ist kein keyWork von ${p.name} in philosophyMap.ts`;
  return null;
}

const BEWEIS_WORT = /bewies|\bwahr\b/i;
const ZIEL_RE =
  /^(?:THS-[a-z0-9-]+@v[1-9]\d*|ARG-[a-z0-9-]+@v[1-9]\d*|DEF-[a-z0-9-]+@v[1-9]\d*|QLL-[a-z0-9-]+|EIN-[a-z0-9-]+|ERW-[a-z0-9-]+|PRF-[a-z0-9-]+|OPP-[a-z0-9-]+)$/;

function pruefeThese(
  d: ApparatDatei<TheseRecord>,
  out: Problem[],
  ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "these", version);
  versionsspur(out, id, r.slug, r.version, r.vorgaenger, "THS-");
  if (Number.isInteger(r.version) && ID_RE.these.test(r.id))
    pfad(out, d.rel, `thesen/${r.id}/v${r.version}.md`, id);
  if (!SATZ_ART.includes(r.art as never))
    prob(
      out,
      id,
      "schema",
      `art „${r.art}“ ist keine Satzart (${SATZ_ART.join("|")})`
    );
  if (r.art === "grundsatz" && r.herkunft !== "human-redaktion") {
    prob(
      out,
      id,
      "herkunft",
      "einen Grundsatz setzt ein Mensch (herkunft human-redaktion); Maschinen liefern nur Vorschläge mit Werkzitat"
    );
  }
  if ("formel" in d.fm && d.fm.formel != null) {
    formelAufThesePruefen(out, id, r.art, d.fm.formel);
  }
  if ("vorschlag" in d.fm && d.fm.vorschlag != null) {
    if (d.fm.vorschlag !== "ausgangssatz") {
      prob(out, id, "vorschlag", `vorschlag „${String(d.fm.vorschlag)}“ ist keiner (ausgangssatz)`);
    } else {
      if (r.art === "grundsatz") {
        prob(
          out,
          id,
          "vorschlag",
          "ein Ausgangssatz-Vorschlag ist kein gesetzter Grundsatz (art these)"
        );
      }
      if (r.status !== "raw") {
        prob(
          out,
          id,
          "vorschlag",
          "ein Vorschlag bleibt raw, bis ein Mensch ihn zum Grundsatz macht"
        );
      }
      if (r.herkunft !== "meta-rekonstruktion") {
        prob(
          out,
          id,
          "vorschlag",
          "ein Vorschlag der Maschine trägt herkunft meta-rekonstruktion"
        );
      }
    }
  }
  if (!r.satz.trim()) prob(out, id, "schema", "Satz leer");
  const spann = stringListe(d.fm, "spannungen", id, out, true);
  spannungen(out, id, spann, ctx.spannungen);
  const anker = stringListe(d.fm, "anker", id, out, true);
  if (anker) ankerAufloesen(out, id, anker, ctx);
  if (
    "quelle" in d.fm &&
    d.fm.quelle != null &&
    !ID_RE.quelle.test(String(d.fm.quelle))
  ) {
    prob(out, id, "schema", `quelle „${String(d.fm.quelle)}“ ist keine QLL-ID`);
  }
  zitatPruefen(
    out,
    id,
    r.herkunft,
    r.zitat,
    r.werk_anker,
    ctx.werkTexte,
    r.satz
  );
  // Nur am Entwurf: Ist der Satz geprüft, hat ein Mensch darüber entschieden.
  const verloren = r.status === "raw" ? verloreneEinschraenkung(r.satz ?? "", r.zitat ?? "") : null;
  if (verloren) {
    prob(
      out,
      id,
      "modalitaet",
      `das Zitat sagt „${verloren}“, der Satz nicht. Bitte prüfen, ob er mehr behauptet als das Werk`,
      "warnung"
    );
  }
  fingerabdruck(
    out,
    id,
    anker ?? [],
    r.werk_anker,
    r.anker_fingerprints,
    ctx.werkTexte
  );
  hashPasst(out, id, r.content_hash, hashThese(r.satz, r.zitat));
}

function pruefeDefinition(
  d: ApparatDatei<DefinitionRecord>,
  out: Problem[],
  ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "definition", version);
  versionsspur(out, id, r.slug, r.version, r.vorgaenger, "DEF-");
  if (r.id !== `DEF-${r.begriff}`)
    prob(out, id, "schema", `id ${r.id} ≠ DEF-${r.begriff}`);
  if (Number.isInteger(r.version) && ID_RE.definition.test(r.id))
    pfad(out, d.rel, `definitionen/${r.id}/v${r.version}.md`, id);
  if (!r.begriff) prob(out, id, "schema", "begriff fehlt");
  else if (!ctx.begriffe.has(r.begriff))
    prob(
      out,
      id,
      "referenz",
      `Begriff ${r.begriff} existiert nicht im Begriffsnetz`
    );
  if (!DEFINITIONSART.includes(r.definitionsart as never))
    prob(
      out,
      id,
      "schema",
      `definitionsart „${r.definitionsart}“ (${DEFINITIONSART.join("|")})`
    );
  if (!r.definiens.trim()) prob(out, id, "schema", "Definiens leer");
  const termini = stringListe(d.fm, "verwendete_termini", id, out, true);
  if (termini)
    for (const t of termini)
      if (!DEF_REF_RE.test(t))
        prob(
          out,
          id,
          "schema",
          `verwendeter Terminus „${t}“ ist kein DEF-…@vN`
        );
  const anker = stringListe(d.fm, "anker", id, out, true);
  if (anker) ankerAufloesen(out, id, anker, ctx);
  zitatPruefen(out, id, r.herkunft, r.zitat, r.werk_anker, ctx.werkTexte);
  fingerabdruck(
    out,
    id,
    anker ?? [],
    r.werk_anker,
    r.anker_fingerprints,
    ctx.werkTexte
  );
  hashPasst(out, id, r.content_hash, hashText(r.definiens));
}

function pruefeArgument(
  d: ApparatDatei<ArgumentRecord>,
  out: Problem[],
  ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "argument", version);
  versionsspur(out, id, r.slug, r.version, r.vorgaenger, "ARG-");
  if (Number.isInteger(r.version) && ID_RE.argument.test(r.id))
    pfad(out, d.rel, `argumente/${r.id}/v${r.version}.md`, id);
  if (!SCHLUSSFORM.includes(r.schlussform as never))
    prob(
      out,
      id,
      "schema",
      `schlussform „${r.schlussform}“ (${SCHLUSSFORM.join("|")})`
    );
  const praemissen = stringListe(d.fm, "praemissen", id, out, true);
  if (praemissen) {
    if (praemissen.length === 0)
      prob(out, id, "schema", "ein Argument braucht mindestens eine Prämisse");
    const gesehen = new Set<string>();
    for (const p of praemissen) {
      if (!THESE_REF_RE.test(p))
        prob(out, id, "schema", `Prämisse „${p}“ ist kein THS-…@vN`);
      if (gesehen.has(p))
        prob(out, id, "schema", `Prämisse ${p} steht doppelt`);
      gesehen.add(p);
    }
  }
  if (!THESE_REF_RE.test(r.folgerung))
    prob(out, id, "schema", `folgerung „${r.folgerung}“ ist kein THS-…@vN`);
  formalisierungPruefen(out, id, d.fm);
  const befunde = stringListe(d.fm, "befunde", id, out, true);
  if (befunde)
    for (const b of befunde)
      if (!ID_RE.befund.test(b))
        prob(out, id, "schema", `Befund „${b}“ ist keine PRF-ID`);
  const einwaende = stringListe(d.fm, "einwaende", id, out, true);
  if (einwaende)
    for (const e of einwaende)
      if (!ID_RE.einwand.test(e))
        prob(out, id, "schema", `Einwand „${e}“ ist keine EIN-ID`);
  const spann = stringListe(d.fm, "spannungen", id, out, true);
  spannungen(out, id, spann, ctx.spannungen);
  const anker = stringListe(d.fm, "anker", id, out, true);
  if (anker) ankerAufloesen(out, id, anker, ctx);
  fingerabdruck(
    out,
    id,
    anker ?? [],
    r.werk_anker,
    r.anker_fingerprints,
    ctx.werkTexte
  );
  if (!r.karte.trim()) prob(out, id, "schema", "Karte leer");
  hashPasst(out, id, r.content_hash, hashText(r.karte));
}

function pruefeQuelle(
  d: ApparatDatei<QuelleRecord>,
  out: Problem[],
  ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "quelle", version);
  if (ID_RE.quelle.test(r.id)) pfad(out, d.rel, `quellen/${r.id}.md`, id);
  if (!QUELLEN_TYP.includes(r.typ as never))
    prob(out, id, "schema", `typ „${r.typ}“ (${QUELLEN_TYP.join("|")})`);
  if (!r.nachweis.trim()) prob(out, id, "schema", "Nachweis leer");
  hashPasst(out, id, r.content_hash, hashText(r.nachweis));
  const anker = stringListe(d.fm, "anker", id, out, true);
  if (anker) ankerAufloesen(out, id, anker, ctx);
  zitatPruefen(out, id, r.herkunft, r.zitat, r.werk_anker, ctx.werkTexte);
  fingerabdruck(
    out,
    id,
    anker ?? [],
    r.werk_anker,
    r.anker_fingerprints,
    ctx.werkTexte
  );

  if ("doi" in d.fm && d.fm.doi != null) {
    const e =
      typeof d.fm.doi === "string"
        ? checkDoi(d.fm.doi)
        : "doi muss eine Zeichenkette sein";
    if (e) prob(out, id, "doi", e);
  }
  if ("isbn" in d.fm && d.fm.isbn != null) {
    const e =
      typeof d.fm.isbn === "string"
        ? checkIsbn(d.fm.isbn)
        : "isbn muss eine Zeichenkette sein";
    if (e) prob(out, id, "isbn", e);
  }

  const stelleBestaetigt = stelleShape(d.fm.stelle).bestaetigt_von;
  if (stelleBestaetigt && !istMenschlicherActor(stelleBestaetigt)) {
    prob(
      out,
      id,
      "literatur-stelle",
      `bestaetigt_von „${stelleBestaetigt}" ist kein Mensch`
    );
  }

  if (r.typ === "werk") {
    if (r.herkunft !== "werk-zitat")
      prob(out, id, "herkunft", "eine Werkquelle trägt herkunft werk-zitat");
    if (!r.werk_anker) prob(out, id, "schema", "Werkquelle braucht werk_anker");
  }
  if (r.typ === "korpus") {
    if (!r.korpus_id) prob(out, id, "schema", "korpus_id fehlt");
    else if (!ctx.korpus.has(r.korpus_id))
      prob(
        out,
        id,
        "referenz",
        `Korpus-Eintrag ${r.korpus_id} existiert nicht`
      );
  }
  if (r.typ === "erkenntnis") {
    if (!r.erkenntnis_id) prob(out, id, "schema", "erkenntnis_id fehlt");
    else if (!ctx.erkenntnisse.has(r.erkenntnis_id))
      prob(
        out,
        id,
        "referenz",
        `Erkenntnis ${r.erkenntnis_id} existiert nicht`
      );
  }
  if (r.typ !== "werk" && r.herkunft === "werk-zitat")
    prob(out, id, "herkunft", "werk-zitat gilt nur für Quellen vom typ werk");

  if (r.typ === "literatur") {
    if (!r.philosoph || !r.titel || typeof r.jahr !== "number")
      prob(
        out,
        id,
        "schema",
        "Literatur nennt philosoph, titel und jahr aus philosophyMap.ts"
      );
    else {
      const e = startliste(r.philosoph, r.titel, r.jahr);
      if (e) prob(out, id, "startliste", e);
    }
    const doiOk = typeof d.fm.doi === "string" && checkDoi(d.fm.doi) === null;
    const isbnOk =
      typeof d.fm.isbn === "string" && checkIsbn(d.fm.isbn) === null;
    if (r.status === "geprueft" || r.status === "aufgenommen") {
      if (!doiOk && !isbnOk)
        prob(
          out,
          id,
          "literatur-kennung",
          "geprüfte Literatur braucht eine gültige DOI oder ISBN"
        );
      const st = stelleShape(d.fm.stelle);
      if (!st.ok || !st.angabe.trim() || !st.bestaetigt_von?.trim()) {
        prob(
          out,
          id,
          "literatur-stelle",
          "geprüfte Literatur braucht eine von einem Menschen bestätigte Stelle (angabe und bestaetigt_von)"
        );
      }
      if (typeof d.fm.geprueft_von !== "string" || !d.fm.geprueft_von.trim()) {
        prob(
          out,
          id,
          "literatur-kennung",
          "geprueft_von fehlt (wer die Kennung und die Stelle geprüft hat)"
        );
      }
    }
  }
}

function pruefeEinwand(
  d: ApparatDatei<EinwandRecord>,
  out: Problem[],
  _ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "einwand", version);
  if (ID_RE.einwand.test(r.id)) pfad(out, d.rel, `einwaende/${r.id}.md`, id);
  if (!THESE_REF_RE.test(r.ziel) && !ARG_REF_RE.test(r.ziel))
    prob(
      out,
      id,
      "schema",
      `ziel „${r.ziel}“ ist kein THS-…@vN und kein ARG-…@vN`
    );
  if (!EINWAND_ART.includes(r.art as never))
    prob(out, id, "schema", `art „${r.art}“ (${EINWAND_ART.join("|")})`);
  if (!EINWAND_ROLLE.includes(r.rolle as never))
    prob(out, id, "schema", `rolle „${r.rolle}“ (${EINWAND_ROLLE.join("|")})`);
  if (!r.steelman.trim()) prob(out, id, "schema", "Steelman-Fassung leer");
  hashPasst(out, id, r.content_hash, hashText(r.steelman));
}

function pruefeErwiderung(
  d: ApparatDatei<ErwiderungRecord>,
  out: Problem[],
  _ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "erwiderung", version);
  if (ID_RE.erwiderung.test(r.id))
    pfad(out, d.rel, `erwiderungen/${r.id}.md`, id);
  if (!ID_RE.einwand.test(r.einwand))
    prob(out, id, "schema", `einwand „${r.einwand}“ ist keine EIN-ID`);
  if (!r.text.trim()) prob(out, id, "schema", "Erwiderung leer");
  hashPasst(out, id, r.content_hash, hashText(r.text));
}

function pruefeBefund(
  d: ApparatDatei<BefundRecord>,
  out: Problem[],
  _ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "befund", version);
  if (ID_RE.befund.test(r.id)) pfad(out, d.rel, `befunde/${r.id}.json`, id);
  if (r.pruefart === "z3" || r.pruefart === "lean") {
    prob(
      out,
      id,
      "schema",
      "z3 und lean sind keine Prüfart. Z3 schreibt formale-gueltigkeit oder grundsatz-konsistenz; Lean ist ausgeschlossen"
    );
  } else if (!PRUEFART.includes(r.pruefart as never)) {
    prob(out, id, "schema", `pruefart „${r.pruefart}“ (${PRUEFART.join("|")})`);
  }
  if (BEWEIS_WORT.test(r.ergebnis)) {
    prob(
      out,
      id,
      "schema",
      "Befunde sind gültig relativ zu Prämissen, nie bewiesen wahr"
    );
  } else if (!BEFUND_ERGEBNIS.includes(r.ergebnis as never)) {
    prob(
      out,
      id,
      "schema",
      `ergebnis „${r.ergebnis}“ (${BEFUND_ERGEBNIS.join("|")})`
    );
  }
  if (typeof d.fm.reproduzierbar !== "boolean")
    prob(out, id, "schema", "reproduzierbar muss wahr oder falsch sein");
  if (
    (r.ergebnis === "gueltig-relativ" ||
      r.ergebnis === "gueltig-relativ-zu-praemissen" ||
      r.status === "geprueft" ||
      r.status === "aufgenommen") &&
    d.fm.reproduzierbar !== true
  ) {
    prob(
      out,
      id,
      "schema",
      "ein Befund, der gilt oder aufgenommen werden soll, muss reproduzierbar sein"
    );
  }
  if (!r.werkzeug.trim() || !r.werkzeug_version.trim())
    prob(out, id, "schema", "werkzeug und werkzeug_version fehlen");
  if (!/^[0-9a-f]{16}$/.test(r.eingabe_hash))
    prob(out, id, "schema", "eingabe_hash muss 16 Hex-Zeichen sein");
  if (!ZIEL_RE.test(r.ziel))
    prob(out, id, "schema", `ziel „${r.ziel}“ ist keine Apparat-Referenz`);
  if (r.pruefart === "extraktion") pruefeExtraktionsProtokoll(out, id, d.fm, r.model);
  else if ("protokoll" in d.fm && d.fm.protokoll != null) {
    prob(out, id, "schema", "protokoll gilt nur für pruefart extraktion");
  }
  if (r.pruefart === "formale-gueltigkeit" || r.pruefart === "grundsatz-konsistenz") {
    pruefeZ3Anhang(out, id, r);
  } else if ("z3" in d.fm && d.fm.z3 != null) {
    prob(out, id, "schema", "z3 gilt nur für formale-gueltigkeit und grundsatz-konsistenz");
  }
  if (r.pruefart === "kohaerenz") {
    pruefeKohaerenzAnhang(out, id, r);
  } else if ("kohaerenz" in d.fm && d.fm.kohaerenz != null) {
    prob(out, id, "schema", "kohaerenz gilt nur für pruefart kohaerenz");
  }
  hashPasst(out, id, r.content_hash, hashBefund(r));
}

function pruefeKohaerenzAnhang(out: Problem[], id: string, r: BefundRecord): void {
  if (r.ergebnis !== "offen") {
    prob(
      out,
      id,
      "schema",
      "ein Kohärenzbefund bleibt offen: der Widerspruch wird nicht automatisch entschieden"
    );
  }
  const k = r.kohaerenz;
  if (!k) {
    prob(out, id, "schema", "eine Kohärenzprüfung braucht den Anhang kohaerenz");
    return;
  }
  if (k.art !== "werk" && k.art !== "korpus" && k.art !== "these") {
    prob(out, id, "schema", "kohaerenz.art ist werk, korpus oder these");
  }
  if (!k.gegen.trim() || !k.these_satz.trim() || !k.gegen_satz.trim() || !k.hinweis.trim()) {
    prob(out, id, "schema", "kohaerenz braucht gegen, these_satz, gegen_satz und hinweis");
  }
  if (!THESE_REF_RE.test(r.ziel)) {
    prob(out, id, "schema", "ein Kohärenzbefund zielt auf THS-…@vN");
  }
}

function pruefeZ3Anhang(out: Problem[], id: string, r: BefundRecord): void {
  const z = r.z3;
  if (!z) {
    prob(out, id, "schema", "eine Z3-Prüfung braucht den Anhang z3");
    return;
  }
  if (z.lesart !== "bestaetigt" && z.lesart !== "unbestaetigt") {
    prob(out, id, "schema", "z3.lesart ist bestaetigt oder unbestaetigt");
  }
  if (
    z.rechnung !== "gueltig-relativ-zu-praemissen" &&
    z.rechnung !== "nicht-gueltig" &&
    z.rechnung !== "offen"
  ) {
    prob(
      out,
      id,
      "schema",
      "z3.rechnung ist gueltig-relativ-zu-praemissen, nicht-gueltig oder offen"
    );
  }
  if (!z.hinweis.trim()) prob(out, id, "schema", "z3.hinweis fehlt");
  if (z.notation !== "aussagenlogik" && z.notation !== "modallogik") {
    prob(out, id, "schema", "z3.notation ist aussagenlogik oder modallogik");
  }
  if (z.lesart === "unbestaetigt" && r.ergebnis !== "offen") {
    prob(
      out,
      id,
      "schema",
      "eine unbestätigte Lesart ist kein bestätigter formaler Befund (ergebnis bleibt offen)"
    );
  }
  if (z.lesart === "bestaetigt" && z.rechnung === "gueltig-relativ-zu-praemissen" && r.ergebnis !== z.rechnung) {
    prob(out, id, "schema", "bei bestätigter Lesart trägt ergebnis die Z3-Rechnung");
  }
  if (z.lesart === "bestaetigt" && z.rechnung === "nicht-gueltig" && r.ergebnis !== "nicht-gueltig") {
    prob(out, id, "schema", "bei bestätigter Lesart trägt ergebnis die Z3-Rechnung");
  }
  if (r.pruefart === "formale-gueltigkeit" && z.rechnung === "nicht-gueltig" && !z.gegenmodell) {
    prob(out, id, "schema", "ein ungültiger Schluss braucht ein Gegenmodell");
  }
  if (r.pruefart === "grundsatz-konsistenz" && z.gegenmodell) {
    prob(out, id, "schema", "eine Grundsatzmenge hat kein Gegenmodell; unerfüllbar ist der Widerspruch selbst");
  }
  if (z.rechnung !== "nicht-gueltig" && z.gegenmodell) {
    prob(out, id, "schema", "ein Gegenmodell gehört nur zu einem ungültigen Schluss");
  }
  if (r.pruefart === "grundsatz-konsistenz") {
    if (!z.beteiligte?.length) {
      prob(out, id, "schema", "eine Konsistenzprüfung nennt die beteiligten Grundsätze");
    } else {
      for (const b of z.beteiligte) {
        if (!THESE_REF_RE.test(b)) prob(out, id, "schema", `beteiligte „${b}“ ist kein THS-…@vN`);
      }
    }
  }
  if (r.pruefart === "formale-gueltigkeit" && z.beteiligte) {
    prob(out, id, "schema", "beteiligte gilt für die Grundsatz-Konsistenz");
  }
  if (z.notation === "aussagenlogik" || z.notation === "modallogik") {
    formelnPruefen(out, id, z.formeln, z.notation, z.formeln.praemissen.length);
  }
}

function pruefeExtraktionsProtokoll(
  out: Problem[],
  id: string,
  fm: Record<string, unknown>,
  model: string
): void {
  const p = fm.protokoll;
  if (p == null || typeof p !== "object" || Array.isArray(p)) {
    prob(out, id, "schema", "eine Extraktion braucht ein protokoll");
    return;
  }
  const o = p as Record<string, unknown>;
  if (
    o.dienst !== "thesen" &&
    o.dienst !== "begriffe" &&
    o.dienst !== "argumente" &&
    o.dienst !== "einwaende"
  ) {
    prob(out, id, "schema", "protokoll.dienst ist thesen, begriffe, argumente oder einwaende");
  }
  if (o.modell !== model) {
    prob(out, id, "schema", "protokoll.modell muss dem Feld model entsprechen");
  }
  if (o.tokens_quelle !== "schaetzung") {
    prob(out, id, "schema", "protokoll.tokens_quelle ist schaetzung");
  }
  for (const k of [
    "tokens_eingabe",
    "tokens_ausgabe",
    "aufrufe",
    "prompt_version",
    "budget_max_aufrufe",
    "budget_max_tokens",
  ]) {
    const n = o[k];
    if (!Number.isInteger(n) || (n as number) < 0) {
      prob(out, id, "schema", `protokoll.${k} muss eine ganze Zahl ≥ 0 sein`);
    }
  }
  if (typeof o.budget_erreicht !== "boolean") {
    prob(out, id, "schema", "protokoll.budget_erreicht muss wahr oder falsch sein");
  }
  if (!Array.isArray(o.angenommen) || o.angenommen.some(x => typeof x !== "string")) {
    prob(out, id, "schema", "protokoll.angenommen muss eine Liste von Referenzen sein");
  } else {
    for (const a of o.angenommen) {
      if (!ZIEL_RE.test(a)) prob(out, id, "schema", `angenommen „${a}“ ist keine Apparat-Referenz`);
    }
  }
  if (!Array.isArray(o.verworfen)) {
    prob(out, id, "schema", "protokoll.verworfen muss eine Liste sein");
    return;
  }
  for (const eintrag of o.verworfen) {
    if (!eintrag || typeof eintrag !== "object" || Array.isArray(eintrag)) {
      prob(out, id, "schema", "verworfener Kandidat ist kein Objekt");
      continue;
    }
    const e = eintrag as Record<string, unknown>;
    if (typeof e.grund !== "string" || !e.grund || typeof e.hinweis !== "string") {
      prob(out, id, "schema", "verworfener Kandidat braucht grund und hinweis");
    }
  }
}

function pruefeOffen(
  d: ApparatDatei<OffenRecord>,
  out: Problem[],
  ctx: ApparatKontext,
  version: number
): void {
  const r = d.rec;
  const id = r.id || d.rel;
  gemeinsam(out, r, "offen", version);
  if (ID_RE.offen.test(r.id)) pfad(out, d.rel, `offen/${r.id}.md`, id);
  if (!r.frage.trim()) prob(out, id, "schema", "Frage leer");
  else if (!r.frage.includes("?"))
    prob(out, id, "schema", "eine offene Stelle ist eine Frage");
  const thesen = stringListe(d.fm, "thesen", id, out, true);
  if (thesen) {
    if (thesen.length === 0)
      prob(out, id, "schema", "mindestens eine berührte These");
    for (const t of thesen)
      if (!THESE_REF_RE.test(t))
        prob(out, id, "schema", `These „${t}“ ist kein THS-…@vN`);
  }
  const spann = stringListe(d.fm, "spannungen", id, out, true);
  spannungen(out, id, spann, ctx.spannungen);
  hashPasst(out, id, r.content_hash, hashText(r.frage));
}

function ketten(out: Problem[], gruppen: Map<string, number[]>): void {
  for (const [id, vs] of gruppen) {
    const sorted = [...vs].sort((a, b) => a - b);
    const luecke = sorted.some((v, i) => v !== i + 1);
    if (luecke)
      prob(out, id, "version", `Versionskette lückenhaft: ${sorted.join(",")}`);
  }
}

function referenzen(out: Problem[], dateien: ApparatDatei[]): void {
  const these = new Map<string, TheseRecord>();
  const defs = new Map<string, DefinitionRecord>();
  const args = new Map<string, ArgumentRecord>();
  const quellen = new Map<string, QuelleRecord>();
  const einwaende = new Map<string, EinwandRecord>();
  const erwiderungen = new Map<string, ErwiderungRecord>();
  const befunde = new Map<string, BefundRecord>();
  const offen = new Map<string, OffenRecord>();
  const gesehen = new Map<string, string>();

  const merke = (ref: string, rel: string) => {
    const vorher = gesehen.get(ref);
    if (vorher)
      prob(out, ref, "schema", `ID ${ref} steht in ${vorher} und ${rel}`);
    else gesehen.set(ref, rel);
  };

  for (const d of dateien) {
    const r = d.rec;
    if (
      (r.kind === "these" ||
        r.kind === "definition" ||
        r.kind === "argument") &&
      Number.isInteger(r.version) &&
      r.id
    ) {
      const ref = versionsRef(r.id, r.version);
      merke(ref, d.rel);
      if (r.kind === "these") these.set(ref, r);
      if (r.kind === "definition") defs.set(ref, r);
      if (r.kind === "argument") args.set(ref, r);
    } else if (r.id) {
      merke(r.id, d.rel);
      if (r.kind === "quelle") quellen.set(r.id, r);
      if (r.kind === "einwand") einwaende.set(r.id, r);
      if (r.kind === "erwiderung") erwiderungen.set(r.id, r);
      if (r.kind === "befund") befunde.set(r.id, r);
      if (r.kind === "offen") offen.set(r.id, r);
    }
  }

  const zielDa = (ziel: string) =>
    these.has(ziel) ||
    args.has(ziel) ||
    defs.has(ziel) ||
    quellen.has(ziel) ||
    einwaende.has(ziel) ||
    erwiderungen.has(ziel) ||
    befunde.has(ziel) ||
    offen.has(ziel);

  for (const [ref, r] of these) {
    if (r.quelle && !quellen.has(r.quelle))
      prob(out, ref, "referenz", `Quelle ${r.quelle} existiert nicht`);
    else if (r.quelle) {
      const q = quellen.get(r.quelle)!;
      if (
        q.typ === "werk" &&
        r.werk_anker &&
        q.werk_anker &&
        q.werk_anker !== r.werk_anker
      ) {
        prob(
          out,
          ref,
          "referenz",
          `Quelle ${r.quelle} zeigt auf ${q.werk_anker}, die These auf ${r.werk_anker}`
        );
      }
    }
  }
  for (const [ref, r] of args) {
    for (const p of r.praemissen) {
      if (THESE_REF_RE.test(p) && !these.has(p))
        prob(out, ref, "referenz", `Prämisse ${p} existiert nicht`);
    }
    if (THESE_REF_RE.test(r.folgerung) && !these.has(r.folgerung))
      prob(out, ref, "referenz", `Folgerung ${r.folgerung} existiert nicht`);
    for (const b of r.befunde) {
      if (!ID_RE.befund.test(b)) continue;
      if (!befunde.has(b))
        prob(out, ref, "referenz", `Befund ${b} existiert nicht`);
      else if (befunde.get(b)!.ziel !== ref)
        prob(
          out,
          ref,
          "referenz",
          `Befund ${b} zielt auf ${befunde.get(b)!.ziel}, nicht auf ${ref}`
        );
    }
    for (const e of r.einwaende) {
      if (!ID_RE.einwand.test(e)) continue;
      if (!einwaende.has(e))
        prob(out, ref, "referenz", `Einwand ${e} existiert nicht`);
      else if (
        einwaende.get(e)!.ziel !== ref &&
        !r.praemissen.includes(einwaende.get(e)!.ziel)
      ) {
        prob(
          out,
          ref,
          "referenz",
          `Einwand ${e} zielt auf ${einwaende.get(e)!.ziel}, nicht auf dieses Argument oder seine Prämissen`
        );
      }
    }
  }
  for (const [ref, r] of defs) {
    for (const t of r.verwendete_termini) {
      if (DEF_REF_RE.test(t) && !defs.has(t))
        prob(out, ref, "referenz", `Definition ${t} existiert nicht`);
    }
  }
  for (const [id, r] of einwaende) {
    if (
      (THESE_REF_RE.test(r.ziel) || ARG_REF_RE.test(r.ziel)) &&
      !these.has(r.ziel) &&
      !args.has(r.ziel)
    ) {
      prob(out, id, "referenz", `Ziel ${r.ziel} existiert nicht`);
    }
  }
  for (const [id, r] of erwiderungen) {
    if (ID_RE.einwand.test(r.einwand) && !einwaende.has(r.einwand))
      prob(out, id, "referenz", `Einwand ${r.einwand} existiert nicht`);
  }
  for (const [id, r] of befunde) {
    if (ZIEL_RE.test(r.ziel) && !zielDa(r.ziel))
      prob(out, id, "referenz", `Ziel ${r.ziel} existiert nicht`);
    if (r.pruefart === "formale-gueltigkeit" && r.z3 && args.has(r.ziel)) {
      const arg = args.get(r.ziel);
      const bestaetigt = Boolean(arg?.formalisierung?.lesart_bestaetigt_von?.trim());
      if (bestaetigt && r.z3.lesart !== "bestaetigt") {
        prob(out, id, "schema", "die Lesart des Arguments ist bestätigt, der Befund sagt unbestaetigt");
      }
      if (!bestaetigt && r.z3.lesart !== "unbestaetigt") {
        prob(out, id, "schema", "die Lesart des Arguments ist nicht bestätigt, der Befund zählt sie als bestätigt");
      }
    }
    if (r.pruefart === "grundsatz-konsistenz" && r.z3?.beteiligte) {
      const unbestaetigt = r.z3.beteiligte.some(ref => {
        const t = these.get(ref);
        return t?.formel != null && !t.formel.lesart_bestaetigt_von?.trim();
      });
      if (unbestaetigt && r.z3.lesart !== "unbestaetigt") {
        prob(out, id, "schema", "ein beteiligter Grundsatz hat keine bestätigte Lesart");
      }
    }
    if (r.pruefart === "extraktion" && r.protokoll) {
      for (const a of r.protokoll.angenommen) {
        if (ZIEL_RE.test(a) && !zielDa(a)) {
          prob(out, id, "referenz", `protokoll.angenommen ${a} existiert nicht`);
        }
      }
    }
    if (r.pruefart === "kohaerenz" && THESE_REF_RE.test(r.ziel) && !these.has(r.ziel)) {
      prob(out, id, "referenz", `These ${r.ziel} existiert nicht`);
    }
  }
  // Der Apparat kann nichts löschen. Ein zweiter Befund derselben Rechnung
  // bliebe für immer stehen, also fällt er hier, bevor er gemergt ist.
  for (const d of doppelteBefunde([...befunde.values()])) {
    prob(
      out,
      d.id,
      "befund-doppelt",
      `dieselbe Prüfung steht schon im Bestand (${d.erster}): gleiches Ziel, gleiche Eingabe, gleiches Werkzeug`
    );
  }
  for (const [id, r] of offen) {
    for (const t of r.thesen)
      if (THESE_REF_RE.test(t) && !these.has(t))
        prob(out, id, "referenz", `These ${t} existiert nicht`);
  }

  // Begründung und Kreis hängen am Satz, nicht an der Fassungsnummer: ein
  // Kreis über @v1 und @v2 desselben Satzes ist einer.
  const stand = geltenderStand([...these.values(), ...args.values()]);
  const ableitungen = stand.flatMap(r =>
    r.kind === "argument"
      ? [
          {
            ref: versionsRef(r.id, r.version),
            status: r.status,
            praemissen: r.praemissen,
            folgerung: r.folgerung,
          },
        ]
      : []
  );
  const zyklusAbleitung = findCycle(derivationEdges(ableitungen));
  if (zyklusAbleitung)
    prob(
      out,
      "apparat",
      "zirkelschluss",
      `Ableitungsgraph enthält einen Kreis: ${cycleText(zyklusAbleitung)}`
    );

  const zyklusDefinition = findCycle(
    definitionEdges(
      [...defs.entries()].map(([ref, r]) => ({
        ref,
        status: r.status,
        termini: r.verwendete_termini,
      }))
    )
  );
  if (zyklusDefinition)
    prob(
      out,
      "apparat",
      "zirkeldefinition",
      `Definitionsgraph enthält einen Kreis: ${cycleText(zyklusDefinition)}`
    );

  for (const u of unbegruendetePraemissen(
    ableitungen,
    new Map(
      [...these.entries()].map(([ref, r]) => [
        ref,
        { ref, art: r.art, status: r.status },
      ])
    )
  )) {
    const detail =
      u.grund === "verworfen"
        ? `Prämisse ${u.praemisse} ist verworfen und trägt das Argument ${u.arg} nicht`
        : `Prämisse ${u.praemisse} von ${u.arg} ist weder Grundsatz noch Folgerung eines anderen Arguments`;
    prob(out, u.arg, "unbegruendete-praemisse", detail, "warnung");
  }
}

function unveraenderlichkeit(out: Problem[], base: string): void {
  let diff = "";
  try {
    diff = execFileSync(
      "git",
      [
        "diff",
        "--name-status",
        "--no-renames",
        base,
        "--",
        "content/metawerk/apparat",
      ],
      { cwd: ROOT, encoding: "utf8" }
    );
  } catch (e) {
    prob(
      out,
      "apparat",
      "unveraendert",
      `Vergleich mit ${base} nicht möglich: ${e instanceof Error ? e.message : String(e)}`
    );
    return;
  }
  for (const line of diff.split("\n").filter(Boolean)) {
    const [st, f] = line.split("\t");
    if (!f || f.endsWith("/README.md") || f.endsWith("README.md")) continue;
    const kind = apparatArtForFile(f);
    if (!kind) {
      if (st === "M" || st === "D")
        prob(out, f, "pfad", `unverortete Änderung an ${f}`);
      continue;
    }
    if (st === "D") {
      prob(
        out,
        f,
        "unveraendert",
        "bestehende Fassung gelöscht (Fassungen bleiben erhalten; verwerfen per Status)"
      );
      continue;
    }
    if (st !== "M") continue;
    let oldText = "";
    try {
      oldText = execFileSync("git", ["show", `${base}:${f}`], {
        cwd: ROOT,
        encoding: "utf8",
      });
    } catch {
      prob(out, f, "unveraendert", `Stand auf ${base} nicht lesbar`);
      continue;
    }
    const neu = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const e of compareApparatRevision(kind, oldText, neu))
      prob(out, f, "unveraendert", e);
  }
}

/** Prüft einen schon geladenen Bestand. `basis` setzt die Unveränderlichkeit nur für den echten Apparat-Ordner. */
export function validateApparatBestand(
  bestand: ApparatBestand,
  ctx: ApparatKontext,
  prinzipienVersion: number,
  opts: { base?: string; repo?: boolean } = {}
): Problem[] {
  const out: Problem[] = [...bestand.probleme];
  const gruppen = new Map<string, number[]>();
  for (const d of bestand.dateien) {
    const r = d.rec;
    switch (r.kind) {
      case "these":
        pruefeThese(
          d as ApparatDatei<TheseRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "definition":
        pruefeDefinition(
          d as ApparatDatei<DefinitionRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "argument":
        pruefeArgument(
          d as ApparatDatei<ArgumentRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "quelle":
        pruefeQuelle(
          d as ApparatDatei<QuelleRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "einwand":
        pruefeEinwand(
          d as ApparatDatei<EinwandRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "erwiderung":
        pruefeErwiderung(
          d as ApparatDatei<ErwiderungRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "befund":
        pruefeBefund(
          d as ApparatDatei<BefundRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
      case "offen":
        pruefeOffen(
          d as ApparatDatei<OffenRecord>,
          out,
          ctx,
          prinzipienVersion
        );
        break;
    }
    if (
      (r.kind === "these" ||
        r.kind === "definition" ||
        r.kind === "argument") &&
      Number.isInteger(r.version)
    ) {
      gruppen.set(r.id, [...(gruppen.get(r.id) ?? []), r.version]);
    }
  }
  ketten(out, gruppen);
  referenzen(out, bestand.dateien);
  if (opts.base && opts.repo) unveraenderlichkeit(out, opts.base);
  if (opts.repo) {
    const datei = artefaktPfad(ROOT);
    for (const p of pruefeVeroeffentlichung(bestand.dateien, leseArtefakt(datei))) {
      prob(out, "client/public/metawerk-apparat.json", p.regel, p.detail);
    }
  }
  return out;
}

export interface ValidateApparatOpts {
  /** Apparat-Ordner. Ohne Angabe: content/metawerk/apparat. */
  dir?: string;
  /** Git-Basis für die Unveränderlichkeit. Wirkt nur auf den echten Apparat-Ordner. */
  base?: string;
  kontext?: ApparatKontext;
  prinzipienVersion?: number;
}

export function validateApparat(opts: ValidateApparatOpts = {}): Problem[] {
  const dir = opts.dir ?? apparatVerzeichnis();
  const repo = !opts.dir;
  const bestand = loadApparat(dir);
  const ctx = opts.kontext ?? apparatKontextAusRepo();
  const prinzipienVersion =
    opts.prinzipienVersion ?? loadApparatPrinzipien().version;
  return validateApparatBestand(bestand, ctx, prinzipienVersion, {
    base: opts.base,
    repo,
  });
}

/** Für die Prosa-Prüfung: derselbe Lauf, Kontext kann von außen kommen, damit werk-chunks.json einmal gelesen wird. */
export function validateApparatInMetawerk(
  base: string | undefined,
  ctx: ApparatKontext
): Problem[] {
  return validateApparatBestand(
    loadApparat(),
    ctx,
    loadApparatPrinzipien().version,
    { base, repo: true }
  );
}
