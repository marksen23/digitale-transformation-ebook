/**
 * Schutzwälle der Formprinzipien (prompts/metawerk/formprinzipien.md).
 * Jede Regel: ein Text, der sie verletzt, wird erkannt; der Referenztext
 * (Testfixture, von Hand geschrieben, kein Modell-Output) besteht.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkProse, checkVorbemerkung, countVorlaeufigkeit, sentences, hasFehler, befundeAlsKorrektur, sammleBefunde, LIMITS, VORLAEUFIGKEIT, type Befund } from "../metawerk/lib/guardrails";
import { loadSpec, bewegungenFor } from "../metawerk/lib/spec";
import { promptLimitVars } from "../metawerk/lib/pipeline";
import { fillTemplate } from "../metawerk/lib/output";
import { validateResonanz, validateBestimmung } from "../metawerk/lib/schema";

const GOOD = fs.readFileSync(path.join(__dirname, "fixtures/metawerk/gute-resonanz.txt"), "utf8");
const KW = { "relationale-ontologie-asymmetrie": ["Asymmetrie", "Zwischen"] };
const regeln = (t: string, kw: Record<string, string[]> = KW) => checkProse(t, "resonanz", kw).filter(b => b.schwere === "fehler").map(b => b.regel);
const paras = GOOD.trim().split(/\n\s*\n/);
const withLast = (last: string) => [...paras.slice(0, -1), last].join("\n\n");
const inject = (s: string) => GOOD.replace("und doch zeigt sich", `${s}, und doch zeigt sich`);

describe("Referenztext", () => {
  it("besteht alle Formprüfungen", () => {
    const b = checkProse(GOOD, "resonanz", KW);
    expect(b.filter(x => x.schwere === "fehler")).toEqual([]);
  });
  it("Satzzerlegung schützt Abkürzungen", () => {
    expect(sentences("Das ist z. B. ein Satz mit Einschub. Und hier der zweite.")).toHaveLength(2);
  });
});

describe("Prinzip 1: gefaltete Prosa", () => {
  it("kurze Sätze und Aphorismen fallen auf", () => {
    const kurz = "Resonanz ist offen. Sie zeigt sich. Das Zwischen bleibt offen. Asymmetrie trägt. ".repeat(12);
    expect(regeln(kurz)).toEqual(expect.arrayContaining(["satzlaenge", "kurzsaetze"]));
  });
  it("ein Einzelsatz-Absatz ist ein Merksatz", () => {
    expect(regeln(GOOD.replace(paras[1], "Das Zwischen trägt uns.\n\n" + paras[1]))).toContain("aphorismus");
  });
});

describe("Prinzip 2: sichtbare Vorläufigkeit", () => {
  it("zählt Marker", () => { expect(countVorlaeufigkeit(GOOD)).toBeGreaterThanOrEqual(2); });
  it("Gewissheitsfloskeln glätten", () => { expect(regeln(inject("zweifellos"))).toContain("schliessung"); });
});

describe("Prinzip 3: Bewegung ohne Aufhebung", () => {
  it("„Synthese“ und „aufgehoben“ sind verboten", () => {
    expect(regeln(inject("in einer höheren Synthese"))).toContain("schliessung");
    expect(regeln(inject("darin aufgehoben"))).toContain("schliessung");
  });
  it("verneint ist erlaubt: „ohne Aufhebung“, „keine Synthese“", () => {
    expect(regeln(inject("eine Bewegung ohne Aufhebung, keine Synthese"))).not.toContain("schliessung");
  });
  it("„ohne dass …“ verneint den ganzen Nebensatz, auch über mehr als drei Wörter", () => {
    expect(regeln(inject("ohne dass darin schon eine Aufhebung des Widerspruchs greifbar wäre"))).not.toContain("schliessung");
    expect(regeln(inject("ohne dass dieser Konflikt sogleich in eine versöhnende Synthese münden könnte"))).not.toContain("schliessung");
  });
  it("„ohne dass“ reicht nicht über das Satzende hinaus", () => {
    expect(regeln(inject("ohne dass etwas feststünde. Dies mündet in eine Synthese"))).toContain("schliessung");
  });
  it("letzter Absatz darf nicht schließen", () => {
    const zu = "So wird deutlich, dass das Subjekt aus der Beziehung hervorgeht und ihr gegenüber seinen Stand im erinnerten Abstand gewinnt, den die Asymmetrie zwischen Mensch und Maschine eröffnet und der das Zwischen trägt.";
    expect(regeln(withLast(zu))).toContain("schlussabsatz");
  });

  it("„Damit bleibt die Bestimmung offen…“ öffnet, auch wenn der Absatz mit Damit beginnt", () => {
    const offen = "Damit bleibt die Bestimmung offen, wie eine Frage, die sich der Asymmetrie zwischen Mensch und Maschine nicht entzieht und das Zwischen nicht festlegt, in dem sich noch etwas entzieht.";
    expect(regeln(withLast(offen))).not.toContain("schlussabsatz");
  });
  it("„vollendete Entitäten“ in einer Abgrenzung ist keine Vollendung des Werks", () => {
    expect(regeln(inject("kein Steg, der zwei vollendete Entitäten nachträglich verknüpft"))).not.toContain("schliessung");
  });
  it("„ist vollendet“ bleibt gesperrt", () => {
    expect(regeln(inject("das Werk ist vollendet"))).toContain("schliessung");
  });
});

describe("Prinzip 4: sparsame Genealogie", () => {
  it("Belegstil wird erkannt", () => {
    expect(regeln(inject("wie Teil VII zeigt"))).toContain("beleg");
    expect(regeln(inject("(vgl. Abschnitt 5.1)"))).toContain("beleg");
    expect(regeln(inject("werk:06c921c0f134"))).toContain("beleg");
  });
  it("zu viele Namen der Tradition", () => {
    expect(regeln(inject("mit Kant, Hegel, Heidegger und Nietzsche"))).toContain("genealogie");
  });
});

describe("Prinzip 5: begrenzte Herkunftsmarkierung", () => {
  it("Selbstbezug auf das Verfahren gehört nicht in den Fließtext", () => {
    expect(regeln(inject("wie dieses Sprachmodell"))).toContain("herkunft-im-text");
    expect(regeln(inject("die KI"))).toContain("herkunft-im-text");
    expect(regeln(inject("der generierte Gedanke"))).toContain("herkunft-im-text");
  });
  it("Vorbemerkung: knapp und benennt die maschinelle Herkunft", () => {
    expect(hasFehler(checkVorbemerkung("Maschinelle Resonanz auf einen humanen Impuls, ungeprüft.", "resonanz"))).toBe(false);
    expect(hasFehler(checkVorbemerkung("", "resonanz"))).toBe(true);
    expect(hasFehler(checkVorbemerkung("Ein Text.", "resonanz"))).toBe(true);
    expect(hasFehler(checkVorbemerkung("maschinell ".repeat(60), "resonanz"))).toBe(true);
  });
});

describe("Prinzip 6: Verzicht auf Schließungsformen", () => {
  it("Listen, Überschriften, Etiketten, Zählwörter, Fazit", () => {
    expect(regeln(GOOD + "\n\n- erster Punkt\n- zweiter Punkt")).toContain("aufzaehlung");
    expect(regeln("## Kernaussage\n\n" + GOOD)).toEqual(expect.arrayContaining(["ueberschrift", "schliessung"]));
    expect(regeln(inject("**Merke:** dies"))).toContain("ueberschrift");
    expect(regeln(inject("Erstens"))).toContain("aufzaehlung");
    expect(regeln(inject("zusammenfassend"))).toContain("schliessung");
  });
});

describe("Asymmetrie, Stimme, Destruktion, System", () => {
  it("der Maschine wird kein Erleben zugeschrieben", () => {
    expect(regeln(GOOD.replace("Der Mensch erlebt die Begegnung,", "Die Maschine erlebt die Begegnung,"))).toContain("asymmetrie");
    expect(regeln(inject("im maschinellen Erleben"))).toContain("asymmetrie");
  });
  it("verneinte Zuschreibung ist erlaubt", () => {
    expect(regeln(GOOD)).not.toContain("asymmetrie"); // „weil sie nicht weiß“
  });
  it("keine Autorenstimme, keine Destruktion, keine Architektonik", () => {
    expect(regeln(inject("ich behaupte"))).toContain("autorenstimme");
    expect(regeln(inject("widerlegt"))).toContain("destruktion");
    expect(regeln(inject("eine Architektonik"))).toContain("systemarchitektur");
  });
  it("„das Ich“ als Begriff ist keine Autorenstimme", () => {
    expect(regeln(inject("das Ich und das Du"))).not.toContain("autorenstimme");
  });
});

describe("Spannungen sichtbar", () => {
  it("deklarierte Spannung ohne Spur im Text ist ein Fehler", () => {
    expect(regeln(GOOD, { "schattenlicht-weltfaltung": ["Schattenlicht", "Kontrast"] })).toContain("spannung-unsichtbar");
  });
});


const ROSA = "epistemologische-wendung-rosa";
const rosaBew = bewegungenFor(loadSpec(path.resolve(__dirname, "../..")).spannungen, [ROSA]);
const rosaCheck = (t: string) => checkProse(t, "resonanz", { [ROSA]: ["Rosa"] }, { bewegungen: rosaBew });

describe("Unverneintes „dialektisch“ ist eine Warnung, kein Fehler", () => {
  it("meldet „dialektischen Gegenhalt“ als Warnung", () => {
    const b = checkProse(inject("ihren dialektischen Gegenhalt"), "resonanz", KW);
    const d = b.filter(x => x.regel === "dialektik");
    expect(d).toHaveLength(1);
    expect(d[0].schwere).toBe("warnung");
    expect(d[0].detail).toMatch(/Aufhebung/);
    expect(hasFehler(b)).toBe(false);
  });
  it("verneint ist erlaubt: „nicht dialektisch“, „ohne dialektische“, „nicht-dialektisch“", () => {
    for (const s of ["nicht dialektische Bewegung", "ohne dialektische Glättung", "eine nicht-dialektische Offenheit"]) {
      const b = checkProse(inject(s), "resonanz", KW).filter(x => x.regel === "dialektik");
      expect(b, s).toEqual([]);
    }
  });
});

describe("Zusammengezogene Wörter", () => {
  it("erkennt „dasEcho“ als Fehler", () => {
    const b = checkProse(GOOD.replace("das Zwischen", "dasEcho"), "resonanz", KW);
    expect(b.filter(x => x.regel === "fugenwort").map(x => x.detail).join(" ")).toMatch(/dasEcho/);
    expect(hasFehler(b)).toBe(true);
  });
  it("lässt Tokens aus dem Begriffsnetz unbeanstandet", () => {
    const b = checkProse(inject("ein bekanntes dasEcho im Netz"), "resonanz", KW, { fugenAusnahmen: ["dasEcho"] });
    expect(b.filter(x => x.regel === "fugenwort")).toEqual([]);
  });
});

describe("Epistemologische Wendung: Bewegungen hörbar", () => {
  it("„Rosa“ allein genügt nicht", () => {
    const b = rosaCheck(inject("im Ausgang von Rosa"));
    expect(b.filter(x => x.regel === "spannung-bewegung").length).toBe(1);
    expect(hasFehler(b)).toBe(true);
  });
  it("eine typische Bewegung (Resonanzachsen) macht die Wendung hörbar", () => {
    const b = rosaCheck(inject("neue Resonanzachsen, die so nicht zugänglich waren"));
    expect(b.filter(x => x.regel === "spannung-bewegung")).toEqual([]);
  });
  it("Rosa darf höchstens einmal genannt werden", () => {
    const b = checkProse(inject("mit Rosa und gegen Rosa"), "resonanz", KW);
    expect(b.filter(x => x.regel === "rosa-genealogie").length).toBe(1);
  });
});

describe("Korrekturlauf nimmt Warnungen mit, lässt sie aber nicht scheitern", () => {
  it("nur Warnungen erzeugen keinen Korrekturblock (kein Retry)", () => {
    const w = checkProse(inject("ihren dialektischen Gegenhalt"), "resonanz", KW);
    expect(hasFehler(w)).toBe(false);
    expect(befundeAlsKorrektur(w)).toBe("");
  });
  it("bei Fehlern stehen Warnungen im Korrekturprompt", () => {
    const b = checkProse(GOOD.replace("das Zwischen", "dasEcho").replace("und doch zeigt sich", "ihren dialektischen Gegenhalt, und doch zeigt sich"), "resonanz", KW);
    const k = befundeAlsKorrektur(b);
    expect(k).toMatch(/fugenwort/);
    expect(k).toMatch(/Warnungen/);
    expect(k).toMatch(/dialektik/);
  });
});

// Der Lauf vom 05.12.2026 (Actions-Run 47542914198) scheiterte nach drei
// Versuchen, weil die Korrektur jeweils nur die Befunde des letzten Entwurfs
// nannte: Versuch 1 riss `vorlaeufigkeit`, Versuch 2 hielt sie und riss
// `schliessung` + `genealogie`, Versuch 3 hielt `schliessung` und riss
// `vorlaeufigkeit` wieder. Beides ist hier festgenagelt.
describe("Korrektur über Versuche hinweg", () => {
  const bef = (regel: string, prinzip: string, detail = "x"): Befund =>
    ({ regel, prinzip, schwere: "fehler", detail });

  it("sammleBefunde behält eine einmal verletzte Regel", () => {
    const nach1 = sammleBefunde([], [bef("vorlaeufigkeit", "2")]);
    const nach2 = sammleBefunde(nach1, [bef("schliessung", "6")]);
    expect(nach2.map(b => b.regel).sort()).toEqual(["schliessung", "vorlaeufigkeit"]);
  });

  it("sammleBefunde ersetzt den Detailtext derselben Regel, statt sie zu doppeln", () => {
    const a = sammleBefunde([], [bef("vorlaeufigkeit", "2", "2 Vorläufigkeitsmarker < 3")]);
    const b = sammleBefunde(a, [bef("vorlaeufigkeit", "2", "1 Vorläufigkeitsmarker < 3")]);
    expect(b).toHaveLength(1);
    expect(b[0].detail).toBe("1 Vorläufigkeitsmarker < 3");
  });

  it("gleiche Regel unter anderem Prinzip bleibt ein eigener Befund", () => {
    const a = sammleBefunde([bef("anker", "4")], [bef("anker", "Schema")]);
    expect(a).toHaveLength(2);
  });

  it("eine gehaltene Regel steht weiter im Korrekturprompt", () => {
    const frueher = sammleBefunde([], [bef("vorlaeufigkeit", "2", "2 Vorläufigkeitsmarker < 3")]);
    const k = befundeAlsKorrektur([bef("schliessung", "6", "„abschließende“")], frueher);
    expect(k).toMatch(/schliessung/);
    expect(k).toMatch(/halte sie weiter ein/);
    expect(k).toMatch(/vorlaeufigkeit/);
  });

  it("die Halte-Liste nennt keine veralteten Zahlen", () => {
    const frueher = sammleBefunde([], [bef("vorlaeufigkeit", "2", "2 Vorläufigkeitsmarker < 3")]);
    const k = befundeAlsKorrektur([bef("schliessung", "6", "„abschließende“")], frueher);
    expect(k).not.toMatch(/2 Vorläufigkeitsmarker/);
  });

  it("eine aktuell verletzte Regel erscheint nur einmal, nicht zusätzlich als gehalten", () => {
    const frueher = sammleBefunde([], [bef("vorlaeufigkeit", "2", "alt")]);
    const k = befundeAlsKorrektur([bef("vorlaeufigkeit", "2", "neu")], frueher);
    expect(k.match(/vorlaeufigkeit/g)).toHaveLength(1);
    expect(k).toMatch(/neu/);
    expect(k).not.toMatch(/halte sie weiter ein/);
  });

  it("ohne aktuelle Fehler bleibt die Korrektur leer, auch mit Vorgeschichte", () => {
    const frueher = sammleBefunde([], [bef("vorlaeufigkeit", "2")]);
    expect(befundeAlsKorrektur([], frueher)).toBe("");
  });
});

// Der eigentliche Grund für Versuch 1: der Prüfer verlangt eine Zahl an
// Vorläufigkeitsmarkern, die dem Modell nie gesagt wurde, und er zählt nur
// seine eigenen Wendungen. Die Prompts nennen beides jetzt — und diese Tests
// halten Prompt und Prüfer zusammen, damit die Beispiele nicht auseinander
// driften.
describe("Prompts nennen die zählbaren Quoten", () => {
  const tpl = (n: string) => fs.readFileSync(path.join(__dirname, "../../prompts/metawerk", n), "utf8");
  const dienste = ["werkfortschreibung.md", "resonanzstelle.md"];

  it.each(dienste)("%s nennt die Mindestzahl an Vorläufigkeitsmarkern", (n) => {
    expect(tpl(n)).toContain("{{MIN_VORLAEUFIGKEIT}}");
  });

  it.each(dienste)("%s: jedes genannte Beispiel wird vom Prüfer wirklich gezählt", (n) => {
    const zeile = tpl(n).split("\n").find(l => l.includes("Gezählte Vorläufigkeitsmarker (Beispiele):"));
    expect(zeile).toBeDefined();
    const beispiele = [...(zeile as string).matchAll(/„([^“]+)“/g)].map(m => m[1]);
    expect(beispiele.length).toBeGreaterThanOrEqual(5);
    for (const b of beispiele) {
      expect(countVorlaeufigkeit(b), `„${b}“ zählt der Prüfer nicht`).toBeGreaterThan(0);
    }
  });

  it("die Beispiele reichen aus, um die Quote beider Textarten zu erfüllen", () => {
    const zeile = tpl("werkfortschreibung.md").split("\n").find(l => l.includes("Gezählte Vorläufigkeitsmarker (Beispiele):")) as string;
    const beispiele = [...zeile.matchAll(/„([^“]+)“/g)].map(m => m[1]);
    expect(beispiele.length).toBeGreaterThanOrEqual(Math.max(LIMITS.bestimmung.minVorlaeufigkeit, LIMITS.resonanz.minVorlaeufigkeit));
  });

  it("VORLAEUFIGKEIT ist nicht leer (sonst wäre die Quote unerfüllbar)", () => {
    expect(VORLAEUFIGKEIT.length).toBeGreaterThan(0);
  });
});

// ─── Anker-Obergrenze: Prüfer, Prompt und Ausgabeformat an einer Zahl ───────
//
// `genealogie: 9 Anker > 8` kam in drei Läufen in Folge, obwohl „höchstens 8"
// im Prompt stand — im ANKER-Abschnitt, aber NICHT in der Zeile des
// Ausgabeformats, die sagt, was in den `=== ANKER ===`-Block gehört. Dort steht
// die Grenze seit 12.12.2026 ebenfalls. Dasselbe Muster wie
// `minVorlaeufigkeit` (Fallstrick #16) und wie jede andere Regel in diesem
// Repo, die existierte, geprüft wurde und die erfüllende Stelle nie erreichte.
//
// Diese Tests halten drei Dinge an EINER Zahl zusammen: `LIMITS[art].maxAnker`,
// die Zahl im gerenderten Prompt, und die Grenze, ab der der Prüfer verwirft.
describe("Anker-Obergrenze erreicht den Prompt", () => {
  const tpl = (n: string) => fs.readFileSync(path.join(__dirname, "../../prompts/metawerk", n), "utf8");
  const dienste: Array<[string, "resonanz" | "bestimmung"]> = [
    ["resonanzstelle.md", "resonanz"],
    ["werkfortschreibung.md", "bestimmung"],
  ];

  /** Die Zeile des Ausgabeformats, die den ANKER-Block beschreibt. */
  const ankerFormatZeile = (text: string): string | undefined => {
    const zeilen = text.split("\n");
    const i = zeilen.findIndex(l => l.trim() === "=== ANKER ===");
    return i >= 0 ? zeilen.slice(i + 1).find(l => l.trim().length > 0) : undefined;
  };

  it.each(dienste)("%s nennt die Grenze im Ausgabeformat, nicht nur weiter oben", (n) => {
    const zeile = ankerFormatZeile(tpl(n));
    expect(zeile, "keine Zeile nach === ANKER === gefunden").toBeDefined();
    expect(zeile).toContain("{{MAX_ANKER}}");
  });

  it.each(dienste)("%s: die gerenderte Zahl ist die des Prüfers", (n, art) => {
    // promptLimitVars ist die einzige Stelle, die LIMITS an Platzhalter bindet.
    const vars = promptLimitVars({ formprinzipienVersion: 0, formprinzipienText: "", spannungen: { version: 0, spannungen: [] } } as never, art);
    expect(vars.MAX_ANKER).toBe(LIMITS[art].maxAnker);
    const zeile = fillTemplate(ankerFormatZeile(tpl(n)) as string, vars).text;
    expect(zeile).toContain(String(LIMITS[art].maxAnker));
    expect(zeile).not.toContain("{{");
  });

  it("der Prüfer verwirft genau eins über der Grenze", () => {
    // Leerer Kontext: die übrigen Befunde (Hash, Impuls, unbekannte Anker)
    // entstehen zwangsläufig und werden weggefiltert — geprüft wird allein die
    // Genealogie-Regel, also die Zahl.
    const ctx = {
      werkChunks: new Set<string>(), begriffe: new Set<string>(), korpus: new Map<string, string>(),
      erkenntnisse: new Set<string>(), metawerkResonanzen: new Map(), impulse: new Map(),
    } as never;
    const spec = { version: 0, spannungen: [] } as never;
    const anker = (k: number) => Array.from({ length: k }, (_, i) => `begriff:b${i}`);
    const genealogie = (probs: unknown[]) => probs.filter(pr => JSON.stringify(pr).includes("genealogie"));

    const res = (k: number) => ({
      id: "RST-20261212-ABCDEF", art: "resonanz", status: "raw", herkunft: "maschinelle-resonanz",
      model: "test", impuls_id: "IMP-1", impuls_text: "x", vorbemerkung: "x", text: "x",
      content_hash: "x", anker: anker(k), spannungen: [], audit_trail: [],
    }) as never;
    const n = LIMITS.resonanz.maxAnker;
    expect(genealogie(validateResonanz(res(n), spec, ctx, n))).toHaveLength(0);
    expect(genealogie(validateResonanz(res(n + 1), spec, ctx, n))).toHaveLength(1);

    const bst = (k: number) => ({
      id: "BST-test", slug: "test", version: 1, vorlaeufig: true, titel: "Test",
      art: "bestimmung", status: "raw", herkunft: "werkfortschreibung", model: "test",
      vorbemerkung: "x", text: "x", content_hash: "x", anker: anker(k), spannungen: [], audit_trail: [],
    }) as never;
    const m = LIMITS.bestimmung.maxAnker;
    expect(genealogie(validateBestimmung(bst(m), spec, ctx, m))).toHaveLength(0);
    expect(genealogie(validateBestimmung(bst(m + 1), spec, ctx, m))).toHaveLength(1);
  });
});
