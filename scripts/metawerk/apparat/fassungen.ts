/**
 * fassungen.ts — welche Fassung eines Satzes oder Arguments heute gilt.
 *
 * Der Apparat ist append-only: `--grundsatz` und `--lesart` schreiben eine neue
 * Fassung `@vN+1` mit demselben Wortlaut und mehr Gewicht. Die Argumente zeigen
 * aber weiter auf `@vN`. Ohne diese Auflösung blieb ein gesetzter Grundsatz
 * folgenlos (gemessen am 28.12.2026: dieselben 11 Warnungen, der Satz doppelt im
 * Export). Prüfung, Graph, Export und Läufe lesen den Stand deshalb hier.
 *
 * Ein Satz wird nur bei gleichem Wortlaut abgelöst. Ein umformulierter Satz ist
 * ein anderer Satz, und ein Argument wechselt seine Prämisse nicht von selbst.
 * Ein Argument ist derselbe Schluss, solange Prämissen, Schlussform und
 * Folgerung dieselben Sätze sind. Die Karte beschreibt ihn nur: eine
 * berichtigte Karte löst die alte ab, statt neben ihr zu stehen.
 *
 * Reine Funktionen, die Dateien bleiben unberührt.
 */
import { versionsRef, type ApparatRecord, type ArgumentRecord, type TheseRecord } from "./schema.js";

type Fassung = TheseRecord | ArgumentRecord;

function istFassung(r: ApparatRecord): r is Fassung {
  return r.kind === "these" || r.kind === "argument";
}

const refVon = (r: Fassung): string => versionsRef(r.id, r.version);

/** Der Inhalt ohne Gewicht: weder Satzart noch Status noch bestätigte Lesart. */
function inhaltVon(recs: readonly Fassung[]): (r: Fassung) => string {
  const saetze = new Map<string, string>();
  for (const r of recs) {
    if (r.kind === "these") {
      saetze.set(refVon(r), JSON.stringify([r.id, r.satz.trim(), r.zitat.trim()]));
    }
  }
  // Ein Argument darf seine Prämisse als @v1 oder als @v2 nennen: es zählt der Satz.
  const satz = (ref: string): string => saetze.get(ref) ?? ref;
  return r =>
    r.kind === "these"
      ? satz(refVon(r))
      : JSON.stringify([r.schlussform, r.praemissen.map(satz), satz(r.folgerung)]);
}

/** Eine verworfene Fassung löst nichts ab. */
export function nichtVerworfen(r: { status: string }): boolean {
  return r.status !== "verworfen";
}

/**
 * Ref → Ref der jüngsten geltenden Fassung mit gleichem Inhalt. Gibt es keine
 * jüngere, steht der Ref für sich selbst. Eine nicht geltende Fassung dazwischen
 * unterbricht die Kette nicht, ein geänderter Inhalt schon.
 */
export function vertretungen(
  recs: readonly ApparatRecord[],
  gilt: (r: Fassung) => boolean = nichtVerworfen
): Map<string, string> {
  const fassungen = recs.filter(istFassung);
  const inhalt = inhaltVon(fassungen);
  const nachfolger = new Map<string, Fassung>();
  for (const r of fassungen) if (r.vorgaenger) nachfolger.set(r.vorgaenger, r);

  const out = new Map<string, string>();
  for (const r of fassungen) {
    let ziel = refVon(r);
    const wortlaut = inhalt(r);
    let naechste = nachfolger.get(ziel);
    // Die Fassungsnummer steigt streng, sonst endet die Kette (kein Kreis).
    let version = r.version;
    while (naechste && naechste.version > version && inhalt(naechste) === wortlaut) {
      if (gilt(naechste)) ziel = refVon(naechste);
      version = naechste.version;
      naechste = nachfolger.get(refVon(naechste));
    }
    out.set(refVon(r), ziel);
  }
  return out;
}

/**
 * Der Bestand, wie er heute gilt: ohne abgelöste Fassungen, alle Verweise auf
 * Sätze und Argumente zeigen auf die geltende. Ein Befund mit Rechnung (`z3`)
 * bleibt an der Fassung, über die gerechnet wurde: die Lesart kann sich seitdem
 * geändert haben.
 */
export function geltenderStand<T extends ApparatRecord>(
  recs: readonly T[],
  gilt: (r: Fassung) => boolean = nichtVerworfen
): T[] {
  const vertreter = vertretungen(recs, gilt);
  const zu = (ref: string): string => vertreter.get(ref) ?? ref;
  const alle = (refs: readonly string[]): string[] => [...new Set(refs.map(zu))];

  const uebertrage = (r: ApparatRecord): ApparatRecord => {
    switch (r.kind) {
      case "argument":
        // Ohne Entdopplung: `formeln.praemissen` zählt mit, Stelle für Stelle.
        return { ...r, praemissen: r.praemissen.map(zu), folgerung: zu(r.folgerung) };
      case "einwand":
        return { ...r, ziel: zu(r.ziel) };
      case "befund":
        return r.z3 ? r : { ...r, ziel: zu(r.ziel) };
      case "offen":
        return { ...r, thesen: alle(r.thesen) };
      default:
        return r;
    }
  };

  return recs
    .filter(r => !istFassung(r) || zu(refVon(r)) === refVon(r))
    .map(r => uebertrage(r) as T);
}
