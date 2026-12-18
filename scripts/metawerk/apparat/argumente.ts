/**
 * argumente.ts — Rekonstruktion von Argumentkarten (S3).
 *
 * Das Modell schlägt die Karte vor. Was hier steht, entscheidet, was eine
 * Datei wird: Prämissen und Folgerung sind Thesen, die es schon gibt, der
 * Schluss schließt keinen Kreis, die Lesart bleibt unbestätigt. Eine Formel
 * schreibt dieser Lauf nicht. Z3 prüft nur, was ein Mensch formalisiert hat.
 */
import type { AnkerFingerprints } from "../lib/schema.js";
import { derivationEdges, findCycle } from "./graph.js";
import {
  EXTRAKTION_ACTOR,
  type FilterErgebnis,
  type VerworfenEintrag,
} from "./extraktion.js";
import {
  SCHLUSSFORM,
  THESE_REF_RE,
  hashText,
  versionsRef,
  type ArgumentRecord,
  type Schlussform,
} from "./schema.js";

const MIN_KARTE = 20;
const MAX_KARTE = 2000;
const MAX_LESART = 800;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BEWEIS_WORT = /bewies|\bwahr\b/i;

const LESART_OHNE_VORGABE =
  "Die Karte ist eine unbestätigte Lesart. Ob der Schluss trägt, ist nicht geprüft.";

export const ARGUMENT_NOTIZ = "M3 Argument-Rekonstruktion, Vorschlag, Lesart unbestätigt";

export interface TheseImGang {
  ref: string;
  status: string;
  anker: string[];
  fingerprints?: AnkerFingerprints;
}

export interface ArgumentImGang {
  id: string;
  ref: string;
  status: string;
  praemissen: string[];
  folgerung: string;
}

export interface ArgumentFilterKontext {
  thesen: Map<string, TheseImGang>;
  bestand: ArgumentImGang[];
  max: number;
}

export interface GeprueftesArgument {
  slug: string;
  praemissen: string[];
  folgerung: string;
  schlussform: Schlussform;
  karte: string;
  lesart: string;
  anker: string[];
  fingerprints?: AnkerFingerprints;
}

function istObjekt(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function verworfen(grund: string, hinweis: string): { verworfen: VerworfenEintrag } {
  return { verworfen: { grund, hinweis } };
}

function signatur(praemissen: string[], folgerung: string): string {
  return `${[...praemissen].sort().join("|")}=>${folgerung}`;
}

export function filterArgumente(
  roh: unknown,
  ctx: ArgumentFilterKontext
): FilterErgebnis<GeprueftesArgument> {
  if (!istObjekt(roh) || !Array.isArray(roh.kandidaten)) {
    const hinweis = "Die Ausgabe ist kein JSON-Objekt mit einer Liste kandidaten";
    return { ganzUngueltig: hinweis, gueltig: [], verworfen: [{ grund: "schema", hinweis }] };
  }
  const verworfenListe: VerworfenEintrag[] = [];
  const gueltig: GeprueftesArgument[] = [];
  const bekannteIds = new Set(ctx.bestand.map(a => a.id));
  const signaturen = new Set(
    ctx.bestand
      .filter(a => a.status !== "verworfen")
      .map(a => signatur(a.praemissen, a.folgerung))
  );
  const kanten: Array<[string, string]> = derivationEdges(
    ctx.bestand
      .filter(a => a.status !== "verworfen")
      .map(a => ({
        ref: a.ref,
        status: a.status,
        praemissen: a.praemissen,
        folgerung: a.folgerung,
      }))
  );
  for (const eintrag of roh.kandidaten) {
    const geprueft = pruefeEintrag(eintrag, ctx, bekannteIds, signaturen, kanten);
    if ("verworfen" in geprueft) {
      verworfenListe.push(geprueft.verworfen);
      continue;
    }
    if (gueltig.length >= ctx.max) {
      verworfenListe.push({
        grund: "deckel-anzahl",
        hinweis: `höchstens ${ctx.max} Argumente`,
      });
      continue;
    }
    const arg = geprueft.argument;
    bekannteIds.add(`ARG-${arg.slug}`);
    signaturen.add(signatur(arg.praemissen, arg.folgerung));
    for (const p of arg.praemissen) kanten.push([p, arg.folgerung]);
    gueltig.push(arg);
  }
  return { ganzUngueltig: null, gueltig, verworfen: verworfenListe };
}

function pruefeEintrag(
  roh: unknown,
  ctx: ArgumentFilterKontext,
  bekannteIds: Set<string>,
  signaturen: Set<string>,
  kanten: Array<[string, string]>
): { argument: GeprueftesArgument } | { verworfen: VerworfenEintrag } {
  if (!istObjekt(roh)) return verworfen("schema", "Kandidat ist kein Objekt");
  const slug = typeof roh.slug === "string" ? roh.slug.trim() : "";
  if (!SLUG.test(slug)) return verworfen("schema", "slug fehlt oder ist kein Kleinbuchstaben-Slug");
  const id = `ARG-${slug}`;
  if (bekannteIds.has(id)) return verworfen("dublette", `${id} gibt es schon`);
  if (!Array.isArray(roh.praemissen) || roh.praemissen.some(x => typeof x !== "string")) {
    return verworfen("schema", "praemissen muss eine Liste von THS-…@vN sein");
  }
  const praemissen = roh.praemissen.map(x => (x as string).trim()).filter(Boolean);
  if (praemissen.length === 0) return verworfen("schema", "ein Argument braucht mindestens eine Prämisse");
  if (new Set(praemissen).size !== praemissen.length) {
    return verworfen("schema", "eine Prämisse steht doppelt");
  }
  const folgerung = typeof roh.folgerung === "string" ? roh.folgerung.trim() : "";
  if (!THESE_REF_RE.test(folgerung)) return verworfen("schema", "folgerung ist kein THS-…@vN");
  if (praemissen.includes(folgerung)) {
    return verworfen("zirkelschluss", "die Folgerung steht unter den Prämissen");
  }
  for (const p of praemissen) {
    if (!THESE_REF_RE.test(p)) return verworfen("schema", `Prämisse „${p}“ ist kein THS-…@vN`);
    const these = ctx.thesen.get(p);
    if (!these) return verworfen("referenz", `Prämisse ${p} ist keine These dieses Abschnitts`);
    if (these.status === "verworfen") return verworfen("verworfen", `Prämisse ${p} ist verworfen`);
  }
  const ziel = ctx.thesen.get(folgerung);
  if (!ziel) return verworfen("referenz", `Folgerung ${folgerung} ist keine These dieses Abschnitts`);
  if (ziel.status === "verworfen") return verworfen("verworfen", `Folgerung ${folgerung} ist verworfen`);
  const schlussform = typeof roh.schlussform === "string" ? roh.schlussform.trim() : "";
  if (!SCHLUSSFORM.includes(schlussform as Schlussform)) {
    return verworfen("schema", `schlussform „${schlussform}“ (${SCHLUSSFORM.join("|")})`);
  }
  const karte = typeof roh.karte === "string" ? roh.karte.trim() : "";
  if (karte.length < MIN_KARTE) return verworfen("schema", "Karte fehlt oder ist kürzer als ein Satz");
  if (karte.length > MAX_KARTE) return verworfen("schema", `Karte länger als ${MAX_KARTE} Zeichen`);
  if (BEWEIS_WORT.test(karte)) return verworfen("beweis-wort", "die Karte nennt den Schluss bewiesen oder wahr");
  const lesartRoh = typeof roh.lesart === "string" ? roh.lesart.trim() : "";
  if (lesartRoh.length > MAX_LESART) return verworfen("schema", `Lesart länger als ${MAX_LESART} Zeichen`);
  if (lesartRoh && BEWEIS_WORT.test(lesartRoh)) {
    return verworfen("beweis-wort", "die Lesart nennt den Schluss bewiesen oder wahr");
  }
  const sig = signatur(praemissen, folgerung);
  if (signaturen.has(sig)) return verworfen("dublette", "dieselben Prämissen und dieselbe Folgerung gibt es schon");
  const probe = [...kanten, ...praemissen.map(p => [p, folgerung] as [string, string])];
  const kreis = findCycle(probe);
  if (kreis) return verworfen("zirkelschluss", `der Schluss schließt einen Kreis: ${kreis.join(" → ")}`);
  const anker: string[] = [];
  const fingerprints: AnkerFingerprints = {};
  for (const ref of [...praemissen, folgerung]) {
    const these = ctx.thesen.get(ref);
    if (!these) continue;
    for (const a of these.anker) {
      if (!anker.includes(a)) anker.push(a);
      const fp = these.fingerprints?.[a];
      if (fp && !fingerprints[a]) fingerprints[a] = fp;
    }
  }
  anker.sort();
  return {
    argument: {
      slug,
      praemissen,
      folgerung,
      schlussform: schlussform as Schlussform,
      karte,
      lesart: lesartRoh || LESART_OHNE_VORGABE,
      anker,
      ...(Object.keys(fingerprints).length ? { fingerprints } : {}),
    },
  };
}

export function baueArgument(
  k: GeprueftesArgument,
  opts: { spannung: string; modell: string; jetzt: string; prinzipienVersion: number }
): ArgumentRecord {
  const id = `ARG-${k.slug}`;
  const content_hash = hashText(k.karte);
  return {
    kind: "argument",
    id,
    slug: k.slug,
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: opts.jetzt,
    herkunft: "meta-rekonstruktion",
    model: opts.modell,
    status: "raw",
    schlussform: k.schlussform,
    praemissen: k.praemissen,
    folgerung: k.folgerung,
    formalisierung: {
      notation: "argumentkarte",
      lesart: k.lesart,
      lesart_bestaetigt_von: null,
    },
    befunde: [],
    einwaende: [],
    spannungen: [opts.spannung],
    anker: k.anker,
    ...(k.fingerprints ? { anker_fingerprints: k.fingerprints } : {}),
    apparatprinzipien_version: opts.prinzipienVersion,
    content_hash,
    audit_trail: [
      {
        event: "created",
        ts: opts.jetzt,
        actor: EXTRAKTION_ACTOR,
        content_hash,
        notiz: ARGUMENT_NOTIZ,
      },
    ],
    karte: k.karte,
  };
}

export function argumentRel(r: ArgumentRecord): string {
  return `argumente/${r.id}/v${r.version}.md`;
}

export function refDesArguments(r: ArgumentRecord): string {
  return versionsRef(r.id, r.version);
}
