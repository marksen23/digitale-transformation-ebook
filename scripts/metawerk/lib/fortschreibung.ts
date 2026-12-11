/**
 * Fortschreibungs-Schutzwall: Eine Bestimmung vN (N ≥ 2) soll ihre Vorgängerfassung
 * fortschreiben, nicht abschreiben. Maschine auf Maschine ohne Fortbewegung wäre
 * Wiederholung, keine Bewegung (Prinzip 3: Bewegung ohne Aufhebung und ohne Stillstand).
 *
 * Geprüft wird rein lexikalisch (kein Modell):
 *  (a) Gesamtähnlichkeit: Anteil des neuen Textes, der in wörtlich übernommenen Sätzen steht,
 *      und Jaccard der 4-Wort-Shingles. Zu hoch → Fehler.
 *  (b) Absatzkopie: ein Absatz der neuen Fassung, der einem Absatz der Vorgängerfassung fast
 *      gleicht (3-Shingle-Jaccard). Der letzte Absatz zählt besonders: er trägt die Öffnung,
 *      die die Fortschreibung weiterführen soll. → Fehler.
 *  (c) Aufnahme der Offenheit: Die inhaltstragenden Wörter aus dem Schlussabsatz und den
 *      offenen Fragen der Vorgängerfassung müssen in neu geschriebenen (nicht übernommenen)
 *      Sätzen wiederkehren. → Warnung, weil eine Wortprobe Aufnahme nicht beweist; als
 *      Fehler würde sie Fortschreibungen ablehnen, die die Frage mit anderen Worten aufnehmen.
 *      Die Warnung geht in die Korrekturrunde, sobald ein Fehler vorliegt.
 */
import { P, type Befund } from "./guardrails.js";

export const FORTSCHREIBUNG_LIMITS = {
  /** Anteil des neuen Textes (Wörter) in wörtlich übernommenen Sätzen. */
  maxUebernommen: 0.3,
  /** Jaccard über 4-Wort-Shingles, Gesamttext. */
  maxShingleJaccard: 0.3,
  /** 3-Shingle-Jaccard, ab dem ein Satz als (fast) wörtlich übernommen gilt. */
  satzKopie: 0.7,
  /** 3-Shingle-Jaccard, ab dem ein Absatz als Kopie eines Vorgängerabsatzes gilt. */
  absatzKopie: 0.6,
  /** Anteil der Schlüsselwörter der Vorgänger-Öffnung, der in neu geschriebenen Sätzen wiederkehren muss. */
  minOeffnungAufgenommen: 0.3,
} as const;

const STOP = new Set(("aber alle allem allen aller alles also auch auf aus bei beim bleibt damit dass dabei dann dazu dem den der des die dies diese diesem diesen dieser dieses doch dort durch eine einem einen einer eines einmal entzieht erst etwa gerade gibt hier hinaus immer ihre ihrem ihren ihrer ihres indem jede jedem jeden jeder jedes jener kein keine keinen keiner mehr muss nach nicht nichts noch nur oder ohne schon sein seine seinem seinen seiner selbst sich sind sodass solche solchen solcher sondern sowie über unter vielmehr viel vor während waren warum was weder weil weiter welche welcher wenn werden wie wieder wird wirklich wobei wodurch wohl wollen worin wurde zugleich zum zur zwar zwischen").split(" "));

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const words = (t: string) => norm(t).split(" ").filter(Boolean);

export function absaetze(t: string): string[] {
  return t.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
}
export function saetze(t: string): string[] {
  return t.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ„"«])/).map(s => s.trim()).filter(s => s.length > 0);
}

function shingles(w: string[], n: number): Set<string> {
  const out = new Set<string>();
  if (w.length < n) { if (w.length) out.add(w.join(" ")); return out; }
  for (let i = 0; i <= w.length - n; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}
function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export interface FortschreibungsMasse {
  uebernommen: number;       // Wortanteil des neuen Textes in wörtlich übernommenen Sätzen
  shingleJaccard: number;    // 4-Wort-Shingles, Gesamttext
  absatzKopien: Array<{ index: number; letzter: boolean; jaccard: number }>;
  oeffnungAufgenommen: number | null; // Anteil der Schlüsselwörter (null: keine Schlüsselwörter)
  oeffnungFehlend: string[];
}

function schluessel(t: string): string[] {
  return [...new Set(words(t).filter(w => w.length >= 6 && !STOP.has(w)))];
}
const stamm = (w: string) => w.slice(0, 6);

/** Satz gilt als übernommen, wenn er einem Satz der Vorgängerfassung wörtlich oder fast wörtlich gleicht. */
function istUebernommen(satz: string, vSaetzeNorm: Set<string>, vShingles: Array<Set<string>>): boolean {
  if (vSaetzeNorm.has(norm(satz))) return true;
  const sh = shingles(words(satz), 3);
  return sh.size >= 3 && vShingles.some(v => jaccard(sh, v) >= FORTSCHREIBUNG_LIMITS.satzKopie);
}

export function messeFortschreibung(vorgText: string, vorgOffeneFragen: readonly string[], neuText: string): FortschreibungsMasse {
  const vSaetze = saetze(vorgText);
  const vNorm = new Set(vSaetze.map(norm));
  const vSh = vSaetze.map(s => shingles(words(s), 3));
  const nSaetze = saetze(neuText);
  const nWorte = words(neuText).length || 1;
  let kopiertW = 0;
  const neuGeschrieben: string[] = [];
  for (const s of nSaetze) {
    if (istUebernommen(s, vNorm, vSh)) kopiertW += words(s).length;
    else neuGeschrieben.push(s);
  }
  const vp = absaetze(vorgText), np = absaetze(neuText);
  const absatzKopien: FortschreibungsMasse["absatzKopien"] = [];
  np.forEach((p, i) => {
    const sp = shingles(words(p), 3);
    const j = Math.max(0, ...vp.map(q => jaccard(sp, shingles(words(q), 3))));
    if (j >= FORTSCHREIBUNG_LIMITS.absatzKopie) absatzKopien.push({ index: i, letzter: i === np.length - 1, jaccard: j });
  });
  // Öffnung der Vorgängerfassung: letzter Absatz + offene Fragen
  const oeffnung = schluessel([vp[vp.length - 1] ?? "", ...vorgOffeneFragen].join(" "));
  const kopiert = new Set(absatzKopien.map(k => k.index));
  const frei = np.filter((_, i) => !kopiert.has(i)).flatMap(saetze).filter(x => neuGeschrieben.includes(x));
  const neuStaemme = new Set(schluessel(frei.join(" ")).map(stamm));
  const fehlend = oeffnung.filter(w => !neuStaemme.has(stamm(w)));
  return {
    uebernommen: kopiertW / nWorte,
    shingleJaccard: jaccard(shingles(words(vorgText), 4), shingles(words(neuText), 4)),
    absatzKopien,
    oeffnungAufgenommen: oeffnung.length ? (oeffnung.length - fehlend.length) / oeffnung.length : null,
    oeffnungFehlend: fehlend,
  };
}

export function checkFortschreibung(vorgText: string, vorgOffeneFragen: readonly string[], neuText: string): Befund[] {
  const L = FORTSCHREIBUNG_LIMITS;
  const m = messeFortschreibung(vorgText, vorgOffeneFragen, neuText);
  const out: Befund[] = [];
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  if (m.uebernommen > L.maxUebernommen) {
    out.push({ regel: "fortschreibung-abschrift", prinzip: P.ohneAufhebung, schwere: "fehler",
      detail: `${pct(m.uebernommen)} des Textes stehen wörtlich schon in der Vorgängerfassung (höchstens ${pct(L.maxUebernommen)}); schreibe fort statt zu wiederholen` });
  }
  if (m.shingleJaccard > L.maxShingleJaccard) {
    out.push({ regel: "fortschreibung-aehnlich", prinzip: P.ohneAufhebung, schwere: "fehler",
      detail: `Textähnlichkeit zur Vorgängerfassung ${m.shingleJaccard.toFixed(2)} (höchstens ${L.maxShingleJaccard}); die Bewegung muss weitergehen, nicht neu ansetzen` });
  }
  for (const k of m.absatzKopien) {
    out.push({ regel: "fortschreibung-absatzkopie", prinzip: P.ohneAufhebung, schwere: "fehler",
      detail: `${k.letzter ? "Schlussabsatz" : `Absatz ${k.index + 1}`} ist (Ähnlichkeit ${k.jaccard.toFixed(2)}) eine Kopie eines Absatzes der Vorgängerfassung${k.letzter ? "; der Schluss soll deren offene Frage aufnehmen und weiterführen" : ""}` });
  }
  if (m.oeffnungAufgenommen !== null && m.oeffnungAufgenommen < L.minOeffnungAufgenommen) {
    out.push({ regel: "fortschreibung-oeffnung", prinzip: P.ohneAufhebung, schwere: "warnung",
      detail: `Die offene Frage der Vorgängerfassung wird kaum aufgenommen (${pct(m.oeffnungAufgenommen)} ihrer Schlüsselwörter kehren in neu geschriebenen Sätzen wieder, mindestens ${pct(L.minOeffnungAufgenommen)}); nimm sie auf und verschiebe sie. Fehlend: ${m.oeffnungFehlend.slice(0, 8).join(", ")}` });
  }
  return out;
}
