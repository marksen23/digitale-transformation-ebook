/**
 * Öffentliche Fassung des Begründungsgangs.
 *
 * Quelle ist ausschließlich `client/public/metawerk-apparat.json`, geschrieben
 * von `pnpm metawerk apparat export`. Der Parser lässt nur `status:
 * aufgenommen` stehen. Ein fremder Status, ein Extraktionsprotokoll oder das
 * Wort „bewiesen“ fällt weg, statt auf die Seite zu kommen.
 */

export const KENNZEICHNUNG_GUELTIG = "gültig relativ zu Prämissen";

export interface GangFormel {
  praemissen: string[];
  folgerung: string;
}

export interface GangThese {
  id: string;
  status: "aufgenommen";
  art: string;
  satz: string;
  zitat: string;
  spannungen: string[];
  quelle?: string;
}

export interface GangDefinition {
  id: string;
  status: "aufgenommen";
  begriff: string;
  definitionsart: string;
  definiens: string;
  verwendete_termini: string[];
}

export interface GangFormalisierung {
  notation: string;
  lesart: string;
  lesart_bestaetigt_von?: string;
  formeln?: GangFormel;
}

export interface GangArgument {
  id: string;
  status: "aufgenommen";
  schlussform: string;
  praemissen: string[];
  folgerung: string | null;
  karte: string;
  spannungen: string[];
  einwaende: string[];
  befunde: string[];
  formalisierung?: GangFormalisierung;
}

export interface GangQuelle {
  id: string;
  status: "aufgenommen";
  typ: string;
  stelle: { angabe: string; bestaetigt_von: string };
  nachweis: string;
  philosoph?: string;
  titel?: string;
  jahr?: number;
  doi?: string;
  isbn?: string;
}

export interface GangEinwand {
  id: string;
  status: "aufgenommen";
  art: string;
  rolle: string;
  steelman: string;
  ziel?: string;
}

export interface GangErwiderung {
  id: string;
  status: "aufgenommen";
  text: string;
  einwand?: string;
}

export interface GangBefund {
  id: string;
  status: "aufgenommen";
  pruefart: string;
  ergebnis: string;
  reproduzierbar: boolean;
  ziel?: string;
  rahmen?: string;
  kennzeichnung?: string;
  z3?: {
    lesart: string;
    notation: string;
    hinweis: string;
    formeln?: GangFormel;
  };
}

export interface GangOffen {
  id: string;
  status: "aufgenommen";
  frage: string;
  thesen: string[];
  spannungen: string[];
}

export interface Begruendungsgang {
  art: "begruendungsgang";
  fassung: number;
  hinweis: string;
  anzahl: number;
  thesen: GangThese[];
  definitionen: GangDefinition[];
  argumente: GangArgument[];
  quellen: GangQuelle[];
  einwaende: GangEinwand[];
  erwiderungen: GangErwiderung[];
  befunde: GangBefund[];
  offen: GangOffen[];
}

export interface PraemisseZeile {
  id: string;
  satz: string;
  grundsatz: boolean;
  /**
   * ID der Quelle, die diesen Satz belegt — nur gesetzt, wenn sie selbst
   * aufgenommen ist (der Export streicht hängende Referenzen). Ohne dieses Feld
   * stünden die bestätigten Stellen zwar öffentlich, aber kein Satz nennte seine:
   * veröffentlicht wäre wieder nicht sichtbar (CLAUDE.md #26).
   */
  quelle?: string;
}

export interface ArgumentKarte {
  id: string;
  schlussform: string;
  praemissen: PraemisseZeile[];
  grundsaetze: PraemisseZeile[];
  folgerung: PraemisseZeile | null;
  karte: string;
  /** Badge formaler Prüfungen. Leer, wenn keine bestätigte Rechnung hängt. */
  rahmen: string | null;
  kennzeichnung: string | null;
}

export const LEERER_GANG: Begruendungsgang = {
  art: "begruendungsgang",
  fassung: 1,
  hinweis: "",
  anzahl: 0,
  thesen: [],
  definitionen: [],
  argumente: [],
  quellen: [],
  einwaende: [],
  erwiderungen: [],
  befunde: [],
  offen: [],
};

export function istLeer(doc: Begruendungsgang): boolean {
  return doc.anzahl === 0;
}

function istObjekt(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function strListe(v: unknown): string[] {
  return Array.isArray(v) && v.every(x => typeof x === "string") ? (v as string[]) : [];
}

function aufgenommen(v: unknown): v is Record<string, unknown> {
  if (!istObjekt(v)) return false;
  if (v.status !== "aufgenommen") return false;
  if (typeof v.id !== "string" || !v.id.trim()) return false;
  if (/bewiesen/i.test(JSON.stringify(v))) return false;
  if (v.pruefart === "extraktion" || "protokoll" in v) return false;
  return true;
}

function dieseThese(v: Record<string, unknown>): GangThese {
  const quelle = str(v.quelle);
  return {
    id: str(v.id),
    status: "aufgenommen",
    art: str(v.art),
    satz: str(v.satz),
    zitat: str(v.zitat),
    spannungen: strListe(v.spannungen),
    ...(quelle ? { quelle } : {}),
  };
}

function dieseDefinition(v: Record<string, unknown>): GangDefinition {
  return {
    id: str(v.id),
    status: "aufgenommen",
    begriff: str(v.begriff),
    definitionsart: str(v.definitionsart),
    definiens: str(v.definiens),
    verwendete_termini: strListe(v.verwendete_termini),
  };
}

function dieseFormalisierung(v: unknown): GangFormalisierung | undefined {
  if (!istObjekt(v)) return undefined;
  const bestaetigt = str(v.lesart_bestaetigt_von);
  const formeln = istObjekt(v.formeln)
    ? { praemissen: strListe(v.formeln.praemissen), folgerung: str(v.formeln.folgerung) }
    : undefined;
  return {
    notation: str(v.notation),
    lesart: str(v.lesart),
    ...(bestaetigt ? { lesart_bestaetigt_von: bestaetigt } : {}),
    ...(formeln ? { formeln } : {}),
  };
}

function diesesArgument(v: Record<string, unknown>): GangArgument {
  const formalisierung = dieseFormalisierung(v.formalisierung);
  return {
    id: str(v.id),
    status: "aufgenommen",
    schlussform: str(v.schlussform),
    praemissen: strListe(v.praemissen),
    folgerung: typeof v.folgerung === "string" && v.folgerung ? v.folgerung : null,
    karte: str(v.karte),
    spannungen: strListe(v.spannungen),
    einwaende: strListe(v.einwaende),
    befunde: strListe(v.befunde),
    ...(formalisierung ? { formalisierung } : {}),
  };
}

function dieseQuelle(v: Record<string, unknown>): GangQuelle | null {
  if (!istObjekt(v.stelle)) return null;
  const von = str(v.stelle.bestaetigt_von).trim();
  if (!von) return null;
  const jahr = typeof v.jahr === "number" ? v.jahr : undefined;
  return {
    id: str(v.id),
    status: "aufgenommen",
    typ: str(v.typ),
    stelle: { angabe: str(v.stelle.angabe), bestaetigt_von: von },
    nachweis: str(v.nachweis),
    ...(str(v.philosoph) ? { philosoph: str(v.philosoph) } : {}),
    ...(str(v.titel) ? { titel: str(v.titel) } : {}),
    ...(jahr !== undefined ? { jahr } : {}),
    ...(str(v.doi) ? { doi: str(v.doi) } : {}),
    ...(str(v.isbn) ? { isbn: str(v.isbn) } : {}),
  };
}

function dieserEinwand(v: Record<string, unknown>): GangEinwand {
  const ziel = str(v.ziel);
  return {
    id: str(v.id),
    status: "aufgenommen",
    art: str(v.art),
    rolle: str(v.rolle),
    steelman: str(v.steelman),
    ...(ziel ? { ziel } : {}),
  };
}

function dieseErwiderung(v: Record<string, unknown>): GangErwiderung {
  const einwand = str(v.einwand);
  return {
    id: str(v.id),
    status: "aufgenommen",
    text: str(v.text),
    ...(einwand ? { einwand } : {}),
  };
}

function dieserBefund(v: Record<string, unknown>): GangBefund | null {
  const z3 = istObjekt(v.z3) ? v.z3 : undefined;
  if (z3 && z3.lesart !== "bestaetigt") return null;
  const formeln = z3 && istObjekt(z3.formeln)
    ? { praemissen: strListe(z3.formeln.praemissen), folgerung: str(z3.formeln.folgerung) }
    : undefined;
  const rahmen = str(v.rahmen);
  const kennzeichnung = str(v.kennzeichnung);
  const ziel = str(v.ziel);
  return {
    id: str(v.id),
    status: "aufgenommen",
    pruefart: str(v.pruefart),
    ergebnis: str(v.ergebnis),
    reproduzierbar: v.reproduzierbar === true,
    ...(ziel ? { ziel } : {}),
    ...(rahmen ? { rahmen } : {}),
    ...(kennzeichnung ? { kennzeichnung } : {}),
    ...(z3
      ? {
          z3: {
            lesart: "bestaetigt",
            notation: str(z3.notation),
            hinweis: str(z3.hinweis),
            ...(formeln ? { formeln } : {}),
          },
        }
      : {}),
  };
}

function dieserPunkt(v: Record<string, unknown>): GangOffen {
  return {
    id: str(v.id),
    status: "aufgenommen",
    frage: str(v.frage),
    thesen: strListe(v.thesen),
    spannungen: strListe(v.spannungen),
  };
}

function liste<T>(v: unknown, map: (o: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const eintrag of v) {
    if (!aufgenommen(eintrag)) continue;
    const gemappt = map(eintrag);
    if (gemappt) out.push(gemappt);
  }
  return out;
}

/** Unbekanntes oder vergiftetes JSON wird zum leeren Gang, nicht zur Fehlseite. */
export function parseBegruendungsgang(raw: unknown): Begruendungsgang {
  if (!istObjekt(raw) || raw.art !== "begruendungsgang") return LEERER_GANG;
  const thesen = liste(raw.thesen, dieseThese);
  const definitionen = liste(raw.definitionen, dieseDefinition);
  const argumente = liste(raw.argumente, diesesArgument);
  const quellen = liste(raw.quellen, dieseQuelle);
  const einwaende = liste(raw.einwaende, dieserEinwand);
  const erwiderungen = liste(raw.erwiderungen, dieseErwiderung);
  const befunde = liste(raw.befunde, dieserBefund);
  const offen = liste(raw.offen, dieserPunkt);
  const anzahl =
    thesen.length +
    definitionen.length +
    argumente.length +
    quellen.length +
    einwaende.length +
    erwiderungen.length +
    befunde.length +
    offen.length;
  return {
    art: "begruendungsgang",
    fassung: typeof raw.fassung === "number" ? raw.fassung : 1,
    hinweis: str(raw.hinweis),
    anzahl,
    thesen,
    definitionen,
    argumente,
    quellen,
    einwaende,
    erwiderungen,
    befunde,
    offen,
  };
}

export async function ladeBegruendungsgang(): Promise<Begruendungsgang> {
  try {
    const res = await fetch("/metawerk-apparat.json");
    if (!res.ok) return LEERER_GANG;
    return parseBegruendungsgang(await res.json());
  } catch {
    return LEERER_GANG;
  }
}

function zeile(these: GangThese): PraemisseZeile {
  return {
    id: these.id,
    satz: these.satz,
    grundsatz: these.art === "grundsatz",
    ...(these.quelle ? { quelle: these.quelle } : {}),
  };
}

/**
 * Aufgenommene Thesen, die kein aufgenommenes Argument trägt.
 *
 * Ohne diese Liste ist eine aufgenommene These unsichtbar: die Seite zeigt
 * Argumente (mit ihren Sätzen darin), Einwände, Stellen und offene Punkte —
 * aber keinen Abschnitt für Sätze. Am 26.12.2026 standen deshalb 14 öffentliche
 * Thesen im Artefakt, während die Seite nichts zeigte und wegen `anzahl > 0`
 * nicht einmal mehr „kein Satz aufgenommen" sagte. Ein veröffentlichter Satz,
 * der nirgends erscheint, ist eine Lücke zwischen Export und Anzeige.
 */
export function freistehendeThesen(doc: Begruendungsgang): PraemisseZeile[] {
  const getragen = new Set<string>();
  for (const arg of doc.argumente) {
    for (const id of arg.praemissen) getragen.add(id);
    if (arg.folgerung) getragen.add(arg.folgerung);
  }
  return doc.thesen.filter(t => !getragen.has(t.id)).map(zeile);
}

/** Karten für die Seite. Eine ID, die nicht im Gang steht, wird nicht gezeigt. */
export function argumentKarten(doc: Begruendungsgang): ArgumentKarte[] {
  const thesen = new Map(doc.thesen.map(t => [t.id, t]));
  const befunde = new Map(doc.befunde.map(b => [b.id, b]));
  return doc.argumente.map(arg => {
    const praemissen = arg.praemissen.flatMap(id => {
      const these = thesen.get(id);
      return these ? [zeile(these)] : [];
    });
    const folgerungThese = arg.folgerung ? thesen.get(arg.folgerung) : undefined;
    const folgerung = folgerungThese ? zeile(folgerungThese) : null;
    const grundsaetze = [...praemissen, ...(folgerung ? [folgerung] : [])].filter(z => z.grundsatz);
    const haengende = arg.befunde.flatMap(id => {
      const befund = befunde.get(id);
      return befund ? [befund] : [];
    });
    const ueberZiel = doc.befunde.filter(b => b.ziel === arg.id && !arg.befunde.includes(b.id));
    const alle = [...haengende, ...ueberZiel];
    const rahmen = alle.find(b => b.rahmen)?.rahmen ?? null;
    const kennzeichnung =
      alle.find(b => b.kennzeichnung === KENNZEICHNUNG_GUELTIG)?.kennzeichnung ??
      alle.find(b => b.kennzeichnung)?.kennzeichnung ??
      null;
    return {
      id: arg.id,
      schlussform: arg.schlussform,
      praemissen,
      grundsaetze,
      folgerung,
      karte: arg.karte,
      rahmen,
      kennzeichnung,
    };
  });
}
