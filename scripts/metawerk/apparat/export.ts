/**
 * export.ts — öffentliche Fassung des Begründungsgangs (M5, E1, E2, E7, E8).
 *
 * Nur `status: aufgenommen` verlässt das Repo. `raw`, `geprueft` und
 * `verworfen` bleiben privat, ebenso jedes Extraktionsprotokoll. Eine
 * Referenz, die auf so ein Objekt zeigt, wird aus dem Export gestrichen:
 * die ID und der Text gehen nicht mit. Formale Prüfungen tragen den Rahmen
 * „gültig relativ zu Prämissen“. „Bewiesen wahr“ ist kein Ergebnis.
 *
 * Reine Funktionen. Der CLI-Befehl schreibt die Datei, `--dry-run` nicht.
 */
import fs from "node:fs";
import path from "node:path";
import type {
  ApparatDatei,
  ApparatRecord,
  ArgumentRecord,
  BefundRecord,
  DefinitionRecord,
  EinwandRecord,
  ErwiderungRecord,
  FormelAngabe,
  Formalisierung,
  Gegenmodell,
  OffenRecord,
  QuelleRecord,
  TheseRecord,
  Z3Anhang,
} from "./schema.js";
import { geltenderStand } from "./fassungen.js";
import { bestaetigteQuelle, bestaetigungsId } from "./schema.js";

export const EXPORT_FASSUNG = 1;
export const EXPORT_REL = "client/public/metawerk-apparat.json";
/** Badge und Rahmen formaler Prüfungen. Nie „bewiesen wahr“. */
export const KENNZEICHNUNG_GUELTIG = "gültig relativ zu Prämissen";
export const KENNZEICHNUNG_NICHT = "nicht gültig";
export const EXPORT_HINWEIS =
  "Formale Prüfungen sind gültig relativ zu Prämissen.";

const FORMALE_PRUEFART = new Set(["formale-gueltigkeit", "grundsatz-konsistenz"]);
const ID_MUSTER =
  /\b(?:THS|DEF|ARG|QLL|EIN|ERW|PRF|OPP)-[a-z0-9]+(?:-[a-z0-9]+)*(?:@v[1-9]\d*)?\b/g;

export interface OeffentlicheFormel {
  praemissen: string[];
  folgerung: string;
}

export interface OeffentlicheThese {
  id: string;
  status: "aufgenommen";
  art: string;
  satz: string;
  zitat: string;
  spannungen: string[];
  quelle?: string;
  formel?: {
    notation: string;
    ausdruck: string;
    lesart: string;
    lesart_bestaetigt_von?: string;
  };
}

export interface OeffentlicheDefinition {
  id: string;
  status: "aufgenommen";
  begriff: string;
  definitionsart: string;
  definiens: string;
  verwendete_termini: string[];
}

export interface OeffentlicheFormalisierung {
  notation: string;
  lesart: string;
  lesart_bestaetigt_von?: string;
  formeln?: OeffentlicheFormel;
}

export interface OeffentlichesArgument {
  id: string;
  status: "aufgenommen";
  schlussform: string;
  praemissen: string[];
  folgerung: string | null;
  karte: string;
  spannungen: string[];
  einwaende: string[];
  befunde: string[];
  formalisierung?: OeffentlicheFormalisierung;
}

export interface OeffentlicheStelle {
  angabe: string;
  bestaetigt_von: string;
}

export interface OeffentlicheQuelle {
  id: string;
  status: "aufgenommen";
  typ: string;
  stelle: OeffentlicheStelle;
  nachweis: string;
  philosoph?: string;
  titel?: string;
  jahr?: number;
  doi?: string;
  isbn?: string;
  werk_anker?: string;
  korpus_id?: string;
  erkenntnis_id?: string;
}

export interface OeffentlicherEinwand {
  id: string;
  status: "aufgenommen";
  art: string;
  rolle: string;
  steelman: string;
  ziel?: string;
}

export interface OeffentlicheErwiderung {
  id: string;
  status: "aufgenommen";
  text: string;
  einwand?: string;
}

export interface OeffentlicherBefund {
  id: string;
  status: "aufgenommen";
  pruefart: string;
  ergebnis: string;
  reproduzierbar: boolean;
  ziel?: string;
  /** Rahmen jeder formalen Prüfung. Steht nie für „bewiesen wahr“. */
  rahmen?: string;
  /** Badge, wenn die Rechnung relativ zu den Prämissen trägt. */
  kennzeichnung?: string;
  z3?: {
    lesart: "bestaetigt";
    notation: string;
    hinweis: string;
    formeln: OeffentlicheFormel;
    beteiligte?: string[];
    gegenmodell?: Gegenmodell;
  };
}

export interface OeffentlicherPunkt {
  id: string;
  status: "aufgenommen";
  frage: string;
  thesen: string[];
  spannungen: string[];
}

export interface OeffentlicherGang {
  art: "begruendungsgang";
  fassung: typeof EXPORT_FASSUNG;
  hinweis: string;
  anzahl: number;
  thesen: OeffentlicheThese[];
  definitionen: OeffentlicheDefinition[];
  argumente: OeffentlichesArgument[];
  quellen: OeffentlicheQuelle[];
  einwaende: OeffentlicherEinwand[];
  erwiderungen: OeffentlicheErwiderung[];
  befunde: OeffentlicherBefund[];
  offen: OeffentlicherPunkt[];
}

export interface Bereinigung {
  von: string;
  feld: string;
  ref: string;
}

export interface ExportErgebnis {
  dokument: OeffentlicherGang;
  /** Hängende Referenzen, die nicht mitgeschrieben wurden. Nur fürs Log. */
  bereinigt: Bereinigung[];
}

export interface VeroeffentlichungsProblem {
  regel: "leak" | "veroeffentlichung";
  detail: string;
}

function refVon(rec: ApparatRecord): string {
  if (rec.kind === "these" || rec.kind === "definition" || rec.kind === "argument") {
    return `${rec.id}@v${rec.version}`;
  }
  return rec.id;
}

function aufgenommen(status: string): boolean {
  return status === "aufgenommen";
}

function nameOderWeg(name: string | null | undefined): string | undefined {
  const t = name?.trim();
  return t ? t : undefined;
}

function formelKopie(f: { praemissen: string[]; folgerung: string }): OeffentlicheFormel {
  return { praemissen: [...f.praemissen], folgerung: f.folgerung };
}

function formelAngabe(f: FormelAngabe): OeffentlicheThese["formel"] {
  const bestaetigt = nameOderWeg(f.lesart_bestaetigt_von);
  return {
    notation: f.notation,
    ausdruck: f.ausdruck,
    lesart: f.lesart,
    ...(bestaetigt ? { lesart_bestaetigt_von: bestaetigt } : {}),
  };
}

function formalisierungKopie(f: Formalisierung): OeffentlicheFormalisierung {
  const bestaetigt = nameOderWeg(f.lesart_bestaetigt_von);
  return {
    notation: f.notation,
    lesart: f.lesart,
    ...(bestaetigt ? { lesart_bestaetigt_von: bestaetigt } : {}),
    ...(f.formeln ? { formeln: formelKopie(f.formeln) } : {}),
  };
}

/** Literatur ohne bestätigte Stelle oder ohne Kennung bleibt Startliste. */
export function quelleDarfRaus(q: QuelleRecord): boolean {
  if (!aufgenommen(q.status)) return false;
  const von = q.stelle?.bestaetigt_von?.trim();
  if (!von) return false;
  if (q.typ === "literatur") {
    const kennung = Boolean(q.doi?.trim() || q.isbn?.trim());
    return kennung && Boolean(q.geprueft_von?.trim());
  }
  if (q.typ === "werk") return Boolean(q.werk_anker?.trim());
  if (q.typ === "korpus") return Boolean(q.korpus_id?.trim());
  if (q.typ === "erkenntnis") return Boolean(q.erkenntnis_id?.trim());
  return false;
}

function lesartBestaetigt(z3: Z3Anhang | undefined): boolean {
  return z3?.lesart === "bestaetigt";
}

/** Extraktion nie. Z3 nur mit bestätigter Lesart und reproduzierbarer Rechnung. */
export function befundDarfRaus(b: BefundRecord): boolean {
  if (!aufgenommen(b.status)) return false;
  if (b.pruefart === "extraktion" || b.protokoll) return false;
  if (b.ergebnis === "bewiesen" || b.ergebnis === "wahr") return false;
  if (!FORMALE_PRUEFART.has(b.pruefart)) return true;
  if (!lesartBestaetigt(b.z3) || b.reproduzierbar !== true) return false;
  return (
    b.ergebnis === "gueltig-relativ-zu-praemissen" ||
    b.ergebnis === "gueltig-relativ" ||
    b.ergebnis === "nicht-gueltig" ||
    b.ergebnis === "offen"
  );
}

function theseDarfRaus(t: TheseRecord): boolean {
  return aufgenommen(t.status) && t.vorschlag == null;
}

function sonstDarfRaus(status: string): boolean {
  return aufgenommen(status);
}

function fassungDarfRaus(r: TheseRecord | ArgumentRecord): boolean {
  return r.kind === "these" ? theseDarfRaus(r) : sonstDarfRaus(r.status);
}

function nachId<T extends { id: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function behalte(refs: readonly string[], erlaubt: Set<string>, von: string, feld: string, bereinigt: Bereinigung[]): string[] {
  const out: string[] = [];
  for (const ref of refs) {
    if (erlaubt.has(ref)) out.push(ref);
    else bereinigt.push({ von, feld, ref });
  }
  return out;
}

function eine(
  ref: string | undefined,
  erlaubt: Set<string>,
  von: string,
  feld: string,
  bereinigt: Bereinigung[]
): string | undefined {
  if (!ref) return undefined;
  if (erlaubt.has(ref)) return ref;
  bereinigt.push({ von, feld, ref });
  return undefined;
}

/**
 * Führt eine Quellen-Referenz an ihre öffentliche Bestätigung nach. Eine Kette
 * kann über `--stelle` nicht entstehen (eine bestätigte Stelle lässt sich nicht
 * noch einmal bestätigen), der Lauf ist trotzdem begrenzt: eine stillschweigende
 * Endlosschleife wäre schlimmer als eine Referenz, die stehen bleibt.
 */
function loeseNachfolge(ref: string, erlaubt: Set<string>, nachfolge: Map<string, string>): string {
  let aktuell = ref;
  for (let i = 0; i < 8 && !erlaubt.has(aktuell); i += 1) {
    const naechste = nachfolge.get(aktuell);
    if (!naechste || naechste === aktuell) break;
    aktuell = naechste;
  }
  return erlaubt.has(aktuell) ? aktuell : ref;
}

function kennzeichnungFuer(ergebnis: string): string | undefined {
  if (ergebnis === "gueltig-relativ-zu-praemissen" || ergebnis === "gueltig-relativ") {
    return KENNZEICHNUNG_GUELTIG;
  }
  if (ergebnis === "nicht-gueltig") return KENNZEICHNUNG_NICHT;
  return undefined;
}

function z3Kopie(z3: Z3Anhang, beteiligte: string[] | undefined): OeffentlicherBefund["z3"] {
  return {
    lesart: "bestaetigt",
    notation: z3.notation,
    hinweis: z3.hinweis,
    formeln: formelKopie(z3.formeln),
    ...(beteiligte && beteiligte.length ? { beteiligte } : {}),
    ...(z3.gegenmodell ? { gegenmodell: z3.gegenmodell } : {}),
  };
}

/**
 * Deterministischer Export. Die Reihenfolge der Dateien ändert das JSON nicht.
 * Was nicht aufgenommen ist, fehlt. Hängende Referenzen fehlen mit.
 */
export function oeffentlicherExport(dateien: readonly ApparatDatei[]): ExportErgebnis {
  const thesen: TheseRecord[] = [];
  const definitionen: DefinitionRecord[] = [];
  const argumente: ArgumentRecord[] = [];
  const quellen: QuelleRecord[] = [];
  const einwaende: EinwandRecord[] = [];
  const erwiderungen: ErwiderungRecord[] = [];
  const befunde: BefundRecord[] = [];
  const offen: OffenRecord[] = [];

  // Abgelöst wird nur durch eine Fassung, die selbst öffentlich ist. Ein Satz
  // steht damit genau einmal im Gang, und die Schwelle bleibt, wo sie ist.
  for (const r of geltenderStand(dateien.map(d => d.rec), fassungDarfRaus)) {
    if (r.kind === "these" && theseDarfRaus(r)) thesen.push(r);
    else if (r.kind === "definition" && sonstDarfRaus(r.status)) definitionen.push(r);
    else if (r.kind === "argument" && sonstDarfRaus(r.status)) argumente.push(r);
    else if (r.kind === "quelle" && quelleDarfRaus(r)) quellen.push(r);
    else if (r.kind === "einwand" && sonstDarfRaus(r.status)) einwaende.push(r);
    else if (r.kind === "erwiderung" && sonstDarfRaus(r.status)) erwiderungen.push(r);
    else if (r.kind === "befund" && befundDarfRaus(r)) befunde.push(r);
    else if (r.kind === "offen" && sonstDarfRaus(r.status)) offen.push(r);
  }

  const theseIds = new Set(thesen.map(refVon));
  const defIds = new Set(definitionen.map(refVon));
  const argIds = new Set(argumente.map(refVon));
  const quelleIds = new Set(quellen.map(q => q.id));
  // Eine bestätigte Stelle ist append-only eine NEUE Quelle (`QLL-X-bestaetigt`),
  // die Thesen nennen aber `QLL-X`. Ohne Auflösung zerrisse also JEDE Bestätigung
  // genau die Referenzen auf die Quelle, die sie bestätigt — die Bestätigung
  // machte den Beleg unsichtbar statt sichtbar. Aufgelöst wird nur auf etwas, das
  // selbst öffentlich ist: die Auflösung weitet die Schwelle nicht, sie führt die
  // Referenz an den Nachfolger nach.
  const nachfolge = new Map<string, string>();
  for (const q of quellen) {
    const vorgaenger = bestaetigteQuelle(q.id);
    if (vorgaenger && !quelleIds.has(vorgaenger)) nachfolge.set(vorgaenger, q.id);
  }
  const einwandIds = new Set(einwaende.map(e => e.id));
  const befundIds = new Set(befunde.map(b => b.id));
  const alleIds = new Set<string>([
    ...theseIds,
    ...defIds,
    ...argIds,
    ...quelleIds,
    ...einwandIds,
    ...erwiderungen.map(e => e.id),
    ...befundIds,
    ...offen.map(o => o.id),
  ]);

  const bereinigt: Bereinigung[] = [];

  const theseOut = nachId(
    thesen.map(t => {
      const id = refVon(t);
      const quelle = eine(
        t.quelle ? loeseNachfolge(t.quelle, quelleIds, nachfolge) : undefined,
        quelleIds,
        id,
        "quelle",
        bereinigt
      );
      return {
        id,
        status: "aufgenommen" as const,
        art: t.art,
        satz: t.satz,
        zitat: t.zitat,
        spannungen: [...t.spannungen],
        ...(quelle ? { quelle } : {}),
        ...(t.formel ? { formel: formelAngabe(t.formel) } : {}),
      };
    })
  );

  const definitionenOut = nachId(
    definitionen.map(d => {
      const id = refVon(d);
      return {
        id,
        status: "aufgenommen" as const,
        begriff: d.begriff,
        definitionsart: d.definitionsart,
        definiens: d.definiens,
        verwendete_termini: behalte(d.verwendete_termini, defIds, id, "verwendete_termini", bereinigt),
      };
    })
  );

  const argumenteOut = nachId(
    argumente.map(a => {
      const id = refVon(a);
      const folgerung = eine(a.folgerung, theseIds, id, "folgerung", bereinigt) ?? null;
      return {
        id,
        status: "aufgenommen" as const,
        schlussform: a.schlussform,
        praemissen: behalte(a.praemissen, theseIds, id, "praemissen", bereinigt),
        folgerung,
        karte: a.karte,
        spannungen: [...a.spannungen],
        einwaende: behalte(a.einwaende, einwandIds, id, "einwaende", bereinigt),
        befunde: behalte(a.befunde, befundIds, id, "befunde", bereinigt),
        ...(a.formalisierung ? { formalisierung: formalisierungKopie(a.formalisierung) } : {}),
      };
    })
  );

  const quellenOut = nachId(
    quellen.map(q => {
      const von = q.stelle!.bestaetigt_von!.trim();
      return {
        id: q.id,
        status: "aufgenommen" as const,
        typ: q.typ,
        stelle: { angabe: q.stelle!.angabe, bestaetigt_von: von },
        nachweis: q.nachweis,
        ...(q.philosoph ? { philosoph: q.philosoph } : {}),
        ...(q.titel ? { titel: q.titel } : {}),
        ...(typeof q.jahr === "number" ? { jahr: q.jahr } : {}),
        ...(q.doi ? { doi: q.doi } : {}),
        ...(q.isbn ? { isbn: q.isbn } : {}),
        ...(q.werk_anker ? { werk_anker: q.werk_anker } : {}),
        ...(q.korpus_id ? { korpus_id: q.korpus_id } : {}),
        ...(q.erkenntnis_id ? { erkenntnis_id: q.erkenntnis_id } : {}),
      };
    })
  );

  const einwaendeOut = nachId(
    einwaende.map(e => {
      const ziel = eine(e.ziel, new Set([...theseIds, ...argIds]), e.id, "ziel", bereinigt);
      return {
        id: e.id,
        status: "aufgenommen" as const,
        art: e.art,
        rolle: e.rolle,
        steelman: e.steelman,
        ...(ziel ? { ziel } : {}),
      };
    })
  );

  const erwiderungenOut = nachId(
    erwiderungen.map(e => {
      const einwand = eine(e.einwand, einwandIds, e.id, "einwand", bereinigt);
      return {
        id: e.id,
        status: "aufgenommen" as const,
        text: e.text,
        ...(einwand ? { einwand } : {}),
      };
    })
  );

  const befundeOut = nachId(
    befunde.map(b => {
      const ziel = eine(b.ziel, alleIds, b.id, "ziel", bereinigt);
      const formal = FORMALE_PRUEFART.has(b.pruefart);
      const kennzeichnung = formal ? kennzeichnungFuer(b.ergebnis) : undefined;
      const beteiligte = b.z3?.beteiligte
        ? behalte(b.z3.beteiligte, theseIds, b.id, "beteiligte", bereinigt)
        : undefined;
      return {
        id: b.id,
        status: "aufgenommen" as const,
        pruefart: b.pruefart,
        ergebnis: b.ergebnis,
        reproduzierbar: b.reproduzierbar,
        ...(ziel ? { ziel } : {}),
        ...(formal ? { rahmen: KENNZEICHNUNG_GUELTIG } : {}),
        ...(kennzeichnung ? { kennzeichnung } : {}),
        ...(b.z3 && lesartBestaetigt(b.z3) ? { z3: z3Kopie(b.z3, beteiligte) } : {}),
      };
    })
  );

  const offenOut = nachId(
    offen.map(o => ({
      id: o.id,
      status: "aufgenommen" as const,
      frage: o.frage,
      thesen: behalte(o.thesen, theseIds, o.id, "thesen", bereinigt),
      spannungen: [...o.spannungen],
    }))
  );

  const anzahl =
    theseOut.length +
    definitionenOut.length +
    argumenteOut.length +
    quellenOut.length +
    einwaendeOut.length +
    erwiderungenOut.length +
    befundeOut.length +
    offenOut.length;

  bereinigt.sort((a, b) =>
    a.von === b.von
      ? a.feld === b.feld
        ? a.ref < b.ref
          ? -1
          : a.ref > b.ref
            ? 1
            : 0
        : a.feld < b.feld
          ? -1
          : 1
      : a.von < b.von
        ? -1
        : 1
  );

  return {
    dokument: {
      art: "begruendungsgang",
      fassung: EXPORT_FASSUNG,
      hinweis: EXPORT_HINWEIS,
      anzahl,
      thesen: theseOut,
      definitionen: definitionenOut,
      argumente: argumenteOut,
      quellen: quellenOut,
      einwaende: einwaendeOut,
      erwiderungen: erwiderungenOut,
      befunde: befundeOut,
      offen: offenOut,
    },
    bereinigt,
  };
}

export function exportJson(dokument: OeffentlicherGang): string {
  return `${JSON.stringify(dokument, null, 2)}\n`;
}

export function fasseZusammen(dokument: OeffentlicherGang, bereinigt: number): string[] {
  return [
    `· Begründungsgang, öffentlich: ${dokument.anzahl} Einträge`,
    `· Thesen ${dokument.thesen.length} · Definitionen ${dokument.definitionen.length} · Argumente ${dokument.argumente.length} · Quellen ${dokument.quellen.length} · Einwände ${dokument.einwaende.length} · Erwiderungen ${dokument.erwiderungen.length} · Befunde ${dokument.befunde.length} · offene Punkte ${dokument.offen.length}`,
    `· hängende Referenzen bereinigt: ${bereinigt}`,
  ];
}

/** `--dry-run` schreibt nicht. Identischer Bestand schreibt auch nicht noch einmal. */
export function schreibeExport(
  ziel: string,
  json: string,
  dryRun: boolean
): "dry-run" | "geschrieben" | "unveraendert" {
  if (dryRun) return "dry-run";
  const bisher = fs.existsSync(ziel) ? fs.readFileSync(ziel, "utf8") : null;
  if (bisher === json) return "unveraendert";
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  fs.writeFileSync(ziel, json, "utf8");
  return "geschrieben";
}

function texteVon(rec: ApparatRecord): string[] {
  switch (rec.kind) {
    case "these":
      return [rec.satz, rec.zitat, rec.formel?.lesart ?? "", rec.formel?.ausdruck ?? ""];
    case "definition":
      return [rec.definiens, rec.zitat ?? ""];
    case "argument":
      return [rec.karte, rec.formalisierung?.lesart ?? ""];
    case "quelle":
      return [rec.nachweis, rec.titel ?? "", rec.stelle?.angabe ?? ""];
    case "einwand":
      return [rec.steelman];
    case "erwiderung":
      return [rec.text];
    case "offen":
      return [rec.frage];
    case "befund": {
      const hinweise = rec.protokoll?.verworfen.map(v => v.hinweis) ?? [];
      return [rec.z3?.hinweis ?? "", rec.protokoll?.modell ?? "", ...hinweise];
    }
  }
}

function falte(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function alleStrings(v: unknown, out: string[]): void {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) {
    for (const x of v) alleStrings(x, out);
  } else if (v && typeof v === "object") {
    for (const x of Object.values(v)) alleStrings(x, out);
  }
}

function statusFremd(v: unknown, leaks: string[]): void {
  if (Array.isArray(v)) {
    for (const x of v) statusFremd(x, leaks);
    return;
  }
  if (!v || typeof v !== "object") return;
  const o = v as Record<string, unknown>;
  if (typeof o.status === "string" && o.status !== "aufgenommen") {
    leaks.push(`Status „${o.status}“ steht im öffentlichen Export`);
  }
  if (o.pruefart === "extraktion" || "protokoll" in o) {
    leaks.push("Extraktionsprotokoll steht im öffentlichen Export");
  }
  for (const schluessel of ["audit_trail", "anker_fingerprints", "content_hash"]) {
    if (schluessel in o) leaks.push(`internes Feld „${schluessel}“ steht im öffentlichen Export`);
  }
  for (const x of Object.values(o)) statusFremd(x, leaks);
}

function legitimeIds(dokument: OeffentlicherGang): Set<string> {
  const ids = new Set<string>();
  for (const liste of [
    dokument.thesen,
    dokument.definitionen,
    dokument.argumente,
    dokument.quellen,
    dokument.einwaende,
    dokument.erwiderungen,
    dokument.befunde,
    dokument.offen,
  ]) {
    for (const eintrag of liste) ids.add(eintrag.id);
  }
  return ids;
}

/**
 * Was der Export nicht enthalten darf: fremde Status, Extraktionsprotokolle,
 * IDs und Texte nicht aufgenommener Objekte, das Wort „bewiesen“.
 * Die erlaubten IDs kommen aus dem Filter, nicht aus der geprüften Datei —
 * sonst würde eine hineingeschmuggelte ID sich selbst für erlaubt erklären.
 */
/**
 * Zieht das öffentliche Artefakt auf den aktuellen Bestand nach. Gedacht für
 * `fuehreReview`: ein Statuswechsel über die Veröffentlichungsschwelle ändert,
 * was öffentlich ist, und der Wächter misst Artefakt gegen Bestand. Bei einem
 * Leck wird NICHT geschrieben — dann soll die Prüfung anschlagen und
 * zurückrollen, statt ein leckendes Artefakt zu hinterlassen.
 */
export function zieheArtefaktNach(
  root: string,
  bestandLesen: () => readonly ApparatDatei[]
): "geschrieben" | "unveraendert" | "leck" {
  const dateien = bestandLesen();
  const { dokument } = oeffentlicherExport(dateien);
  const json = exportJson(dokument);
  if (findeLeaks(json, dateien).length) return "leck";
  return schreibeExport(artefaktPfad(root), json, false) === "geschrieben"
    ? "geschrieben"
    : "unveraendert";
}

export function findeLeaks(json: string, dateien: readonly ApparatDatei[]): string[] {
  const { dokument } = oeffentlicherExport(dateien);
  const legitim = legitimeIds(dokument);
  // Eine abgelöste Fassung steht nicht mehr im Gang, ein Mensch hat sie aber
  // aufgenommen. Eine Argumentkarte darf sie weiter nennen: die Karte ist
  // unveränderlich und wurde mit dieser ID geschrieben.
  for (const { rec } of dateien) {
    if ((rec.kind === "these" || rec.kind === "argument") && fassungDarfRaus(rec)) {
      legitim.add(refVon(rec));
    }
  }
  const legitimTexte = new Set<string>();
  const legitimStrings: string[] = [];
  alleStrings(dokument, legitimStrings);
  for (const s of legitimStrings) {
    const f = falte(s);
    if (f.length >= 24) legitimTexte.add(f);
  }

  const leaks: string[] = [];
  if (/bewiesen/i.test(json)) leaks.push("„bewiesen“ steht im öffentlichen Export");
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    leaks.push("öffentliches Artefakt ist kein JSON");
    return leaks;
  }
  statusFremd(parsed, leaks);

  const istStrings: string[] = [];
  alleStrings(parsed, istStrings);
  const koerper = istStrings.join("\n");
  const gesehen = new Set<string>();
  for (const s of istStrings) {
    for (const treffer of s.match(ID_MUSTER) ?? []) {
      if (legitim.has(treffer) || gesehen.has(treffer)) continue;
      const alsVersion = [...legitim].some(id => id.startsWith(`${treffer}@`));
      if (alsVersion) continue;
      gesehen.add(treffer);
      leaks.push(`nicht aufgenommene Referenz ${treffer} steht im öffentlichen Export`);
    }
  }

  for (const d of dateien) {
    const ref = refVon(d.rec);
    if (legitim.has(ref) || legitim.has(d.rec.id)) continue;
    // Eine bestätigte Stelle schreibt den Nachweis ihres Originals fort
    // (`planeStelle` hängt den Bestätigungssatz an) und trägt dieselbe
    // `stelle.angabe`. Steht die Bestätigung öffentlich, leckt das Original also
    // nicht: sein Text gehört dem aufgenommenen Nachfolger, und ein Mensch hat
    // ihn aufgenommen. Ohne diese Ausnahme ist `aufgenommen` für jede Werkstelle
    // unerreichbar — gemessen am 26.12.2026 schlug der Leck-Fund bei allen fünf
    // zu (Nachweis 263 Zeichen, Angabe 44, beide wörtlich im Export).
    if (legitim.has(bestaetigungsId(d.rec.id))) continue;
    for (const text of texteVon(d.rec)) {
      const f = falte(text);
      if (f.length < 24 || legitimTexte.has(f)) continue;
      if (koerper.includes(f)) {
        leaks.push("Text eines nicht aufgenommenen Objekts steht im öffentlichen Export");
        break;
      }
    }
  }

  return [...new Set(leaks)];
}

/** Gate für `apparat validate`: die committete Datei muss der Export sein, und der darf nichts verlieren. */
export function pruefeVeroeffentlichung(
  dateien: readonly ApparatDatei[],
  ist: string | null
): VeroeffentlichungsProblem[] {
  const { dokument } = oeffentlicherExport(dateien);
  const erwartet = exportJson(dokument);
  const out: VeroeffentlichungsProblem[] = [];
  for (const detail of findeLeaks(erwartet, dateien)) out.push({ regel: "leak", detail });
  if (ist === null) {
    out.push({ regel: "veroeffentlichung", detail: "öffentliches Artefakt fehlt" });
    return out;
  }
  if (ist !== erwartet) {
    out.push({
      regel: "veroeffentlichung",
      detail: "öffentliches Artefakt weicht vom deterministischen Export ab",
    });
  }
  for (const detail of findeLeaks(ist, dateien)) out.push({ regel: "leak", detail });
  return out;
}

export function leseArtefakt(datei: string): string | null {
  if (!fs.existsSync(datei)) return null;
  return fs.readFileSync(datei, "utf8");
}

export function artefaktPfad(root: string): string {
  return path.join(root, EXPORT_REL);
}
