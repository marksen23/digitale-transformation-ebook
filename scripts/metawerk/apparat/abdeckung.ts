/**
 * abdeckung.ts — deterministischer Abdeckungsbericht über alle fünf
 * Spannungen (M6, S6). Kein Modell, kein Netz, keine Datei im Apparat.
 *
 * Je Spannung: Bestimmungen der Prosa, Thesen, Definitionen, Argumente,
 * Einwände, offene Probleme, Literaturverweise und die Lücken.
 */
import type { SpannungenSpec, SpannungSpec } from "../lib/spec.js";
import type { BestimmungRecord } from "../lib/schema.js";
import { versionsRef } from "./schema.js";
import type {
  ApparatDatei,
  ArgumentRecord,
  DefinitionRecord,
  QuelleRecord,
  TheseRecord,
} from "./schema.js";
import { PHILOSOPHERS } from "../../../client/src/data/philosophyMap.js";

export interface SpannungAbdeckung {
  id: string;
  nummer: number;
  titel: string;
  bestimmungen: string[];
  thesen: string[];
  definitionen: string[];
  argumente: string[];
  einwaende: string[];
  offen: string[];
  literatur: string[];
  werkAnker: string[];
  werkAnkerOhneThese: string[];
  begriffeOhneDefinition: string[];
  luecken: string[];
}

export interface AbdeckungsBericht {
  art: "abdeckung";
  fassung: 1;
  spannungen: SpannungAbdeckung[];
}

export interface AbdeckungEingabe {
  spannungen: SpannungenSpec;
  bestimmungen: BestimmungRecord[];
  dateien: ApparatDatei[];
}

function latestBestimmungen(bestimmungen: BestimmungRecord[]): BestimmungRecord[] {
  const latest = new Map<string, BestimmungRecord>();
  for (const b of bestimmungen) {
    const cur = latest.get(b.slug);
    if (!cur || b.version > cur.version) latest.set(b.slug, b);
  }
  return [...latest.values()].filter(b => b.status !== "verworfen");
}

function theseRef(t: TheseRecord): string {
  return versionsRef(t.id, t.version);
}
function defRef(d: DefinitionRecord): string {
  return versionsRef(d.id, d.version);
}
function argRef(a: ArgumentRecord): string {
  return versionsRef(a.id, a.version);
}

function literaturFuerSpannung(
  spannung: SpannungSpec,
  quellen: QuelleRecord[],
  thesen: TheseRecord[]
): string[] {
  const ids = new Set<string>();
  const begriffe = new Set(spannung.begriffe);
  for (const t of thesen) {
    if (t.quelle) ids.add(t.quelle);
  }
  for (const q of quellen) {
    if (q.typ !== "literatur" || q.status === "verworfen") continue;
    const p = PHILOSOPHERS.find(x => x.id === q.philosoph);
    if (p?.concepts?.some(c => begriffe.has(c))) ids.add(q.id);
  }
  return [...ids].sort();
}

function lueckenFuer(a: Omit<SpannungAbdeckung, "luecken">): string[] {
  const l: string[] = [];
  if (!a.bestimmungen.length) l.push("keine Bestimmung");
  if (!a.thesen.length) l.push("keine These");
  if (!a.definitionen.length) l.push("keine Definition");
  if (!a.argumente.length) l.push("kein Argument");
  if (!a.einwaende.length) l.push("kein Einwand");
  if (!a.offen.length) l.push("kein offener Punkt");
  if (!a.literatur.length) l.push("kein Literaturverweis");
  if (a.werkAnkerOhneThese.length) {
    l.push(`Werkanker ohne These: ${a.werkAnkerOhneThese.join(", ")}`);
  }
  if (a.begriffeOhneDefinition.length) {
    l.push(`Begriffe ohne Definition: ${a.begriffeOhneDefinition.join(", ")}`);
  }
  return l;
}

export function abdeckungsBericht(eingabe: AbdeckungEingabe): AbdeckungsBericht {
  const thesen = eingabe.dateien.flatMap(d =>
    d.rec.kind === "these" && d.rec.status !== "verworfen" ? [d.rec] : []
  );
  const definitionen = eingabe.dateien.flatMap(d =>
    d.rec.kind === "definition" && d.rec.status !== "verworfen" ? [d.rec] : []
  );
  const argumente = eingabe.dateien.flatMap(d =>
    d.rec.kind === "argument" && d.rec.status !== "verworfen" ? [d.rec] : []
  );
  const quellen = eingabe.dateien.flatMap(d =>
    d.rec.kind === "quelle" && d.rec.status !== "verworfen" ? [d.rec] : []
  );
  const einwaende = eingabe.dateien.flatMap(d =>
    d.rec.kind === "einwand" && d.rec.status !== "verworfen" ? [d.rec] : []
  );
  const offen = eingabe.dateien.flatMap(d =>
    d.rec.kind === "offen" && d.rec.status !== "verworfen" ? [d.rec] : []
  );
  const bestimmungen = latestBestimmungen(eingabe.bestimmungen);
  const defBegriffe = new Set(definitionen.map(d => d.begriff));

  const theseByRef = new Map(thesen.map(t => [theseRef(t), t]));
  const argByRef = new Map(argumente.map(a => [argRef(a), a]));

  const spannungen = [...eingabe.spannungen.spannungen]
    .sort((a, b) => a.nummer - b.nummer)
    .map(s => {
      const theseHier = thesen.filter(t => t.spannungen.includes(s.id));
      const theseRefs = new Set(theseHier.map(theseRef));
      const argHier = argumente.filter(
        a =>
          a.spannungen.includes(s.id) ||
          a.praemissen.some(p => theseRefs.has(p)) ||
          theseRefs.has(a.folgerung)
      );
      const argRefs = new Set(argHier.map(argRef));
      const defHier = definitionen.filter(d => s.begriffe.includes(d.begriff));
      const einHier = einwaende.filter(e => {
        if (theseRefs.has(e.ziel) || argRefs.has(e.ziel)) return true;
        const t = theseByRef.get(e.ziel);
        if (t?.spannungen.includes(s.id)) return true;
        const a = argByRef.get(e.ziel);
        return Boolean(a?.spannungen.includes(s.id));
      });
      const offenHier = offen.filter(
        o => o.spannungen.includes(s.id) || o.thesen.some(t => theseRefs.has(t))
      );
      const bstHier = bestimmungen
        .filter(b => b.spannungen.includes(s.id))
        .map(b => `${b.id}@v${b.version}`)
        .sort();
      const zitierteChunks = new Set(
        theseHier
          .map(t => (t.werk_anker?.startsWith("werk:") ? t.werk_anker.slice(5) : ""))
          .filter(Boolean)
      );
      const werkAnker = s.werkAnker.map(w => w.chunk);
      const werkAnkerOhneThese = werkAnker.filter(id => !zitierteChunks.has(id));
      const begriffeOhneDefinition = s.begriffe.filter(b => !defBegriffe.has(b));
      const basis = {
        id: s.id,
        nummer: s.nummer,
        titel: s.titel,
        bestimmungen: bstHier,
        thesen: theseHier.map(theseRef).sort(),
        definitionen: defHier.map(defRef).sort(),
        argumente: argHier.map(argRef).sort(),
        einwaende: einHier.map(e => e.id).sort(),
        offen: offenHier.map(o => o.id).sort(),
        literatur: literaturFuerSpannung(s, quellen, theseHier),
        werkAnker,
        werkAnkerOhneThese,
        begriffeOhneDefinition,
      };
      return { ...basis, luecken: lueckenFuer(basis) };
    });

  return { art: "abdeckung", fassung: 1, spannungen };
}

export function abdeckungJson(b: AbdeckungsBericht): string {
  return `${JSON.stringify(b, null, 2)}\n`;
}

export function abdeckungText(b: AbdeckungsBericht): string {
  const zeilen = [
    `Abdeckung des Begründungsgangs — ${b.spannungen.length} Spannungen`,
    "Nur Lesen. raw bleibt sichtbar, nichts wird entschieden.",
    "",
  ];
  for (const s of b.spannungen) {
    zeilen.push(`## ${s.nummer} ${s.titel} (${s.id})`);
    zeilen.push(`  Bestimmungen:  ${s.bestimmungen.join(", ") || "—"}`);
    zeilen.push(`  Thesen:        ${s.thesen.join(", ") || "—"}`);
    zeilen.push(`  Definitionen:  ${s.definitionen.join(", ") || "—"}`);
    zeilen.push(`  Argumente:     ${s.argumente.join(", ") || "—"}`);
    zeilen.push(`  Einwände:      ${s.einwaende.join(", ") || "—"}`);
    zeilen.push(`  Offen:         ${s.offen.join(", ") || "—"}`);
    zeilen.push(`  Literatur:     ${s.literatur.join(", ") || "—"}`);
    zeilen.push(`  Lücken:        ${s.luecken.join(" · ") || "keine"}`);
    zeilen.push("");
  }
  return zeilen.join("\n");
}
