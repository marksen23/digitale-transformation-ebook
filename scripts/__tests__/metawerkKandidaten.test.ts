import { describe, it, expect } from "vitest";
import {
  waehleKandidaten,
  spannungsTreffer,
  frageSignatur,
  fragesatz,
  IMPULS_ENDPOINTS,
  MIN_PROMPT_LENGTH,
  MAX_PROMPT_LENGTH,
  type KandidatQuelle,
} from "../metawerk/lib/kandidaten.js";
import { loadSpec } from "../metawerk/lib/spec.js";
import { ROOT } from "../metawerk/lib/store.js";
import type { SpannungenSpec, SpannungSpec } from "../metawerk/lib/spec.js";

const spannung = (over: Partial<SpannungSpec> = {}): SpannungSpec =>
  ({
    id: "test-spannung",
    nummer: 1,
    titel: "Test",
    wortlaut: "Test",
    schluesselwoerter: ["Faltung", "ohne Intentionalität"],
    begriffe: ["resonanz"],
    werkAnker: [],
    ...over,
  }) as SpannungSpec;

const spec = (ss: SpannungSpec[]): SpannungenSpec => ({ version: 1, spannungen: ss });

/** Eine Frage, die lang genug ist und ein Fragezeichen trägt. */
const frage = (text: string): string => {
  let t = text;
  while (t.length < MIN_PROMPT_LENGTH + 5) t += " und was folgt daraus";
  return t.endsWith("?") ? t : `${t}?`;
};

const quelle = (over: Partial<KandidatQuelle> = {}): KandidatQuelle => ({
  id: "E1",
  endpoint: "dialog",
  status: "raw",
  prompt: frage("Wie verhält sich die Faltung zum Unverfügbaren"),
  ...over,
});

describe("frageSignatur", () => {
  it("ignoriert Satzzeichen, Leerraum und Groß-/Kleinschreibung", () => {
    expect(frageSignatur("Wie geht das?")).toBe(frageSignatur("  wie, geht - das  "));
  });

  it("behält Umlaute", () => {
    expect(frageSignatur("Unverfügbarkeit")).toBe("unverfügbarkeit");
  });

  it("unterscheidet verschiedene Fragen", () => {
    expect(frageSignatur("Was ist Resonanz?")).not.toBe(frageSignatur("Was ist Entfremdung?"));
  });
});

describe("spannungsTreffer", () => {
  it("findet einzelne Schlüsselwörter an der Wortgrenze", () => {
    expect(spannungsTreffer(spannung(), "Was bedeutet Faltung hier?", [])).toContain("Faltung");
  });

  it("trifft nicht mitten im Wort", () => {
    // „Entfaltungsweise" enthält „faltung", ist aber kein Treffer für „Faltung".
    expect(spannungsTreffer(spannung(), "Die Entfaltungsweise bleibt offen.", [])).toEqual([]);
  });

  it("findet Mehrwort-Schlüssel als Teilzeichenkette", () => {
    expect(spannungsTreffer(spannung(), "Ein System ohne Intentionalität antwortet.", [])).toContain(
      "ohne Intentionalität",
    );
  });

  it("findet Begriffs-Anker über nodeIds", () => {
    expect(spannungsTreffer(spannung(), "Eine Frage ohne Stichwort.", ["resonanz"])).toContain(
      "begriff:resonanz",
    );
  });

  it("liefert nichts ohne Treffer", () => {
    expect(spannungsTreffer(spannung(), "Eine ganz andere Frage.", ["freiheit"])).toEqual([]);
  });

  it("verträgt Spannungen ohne Listen", () => {
    const leer = spannung({ schluesselwoerter: undefined, begriffe: undefined });
    expect(spannungsTreffer(leer, "Irgendeine Frage.", ["resonanz"])).toEqual([]);
  });
});

describe("waehleKandidaten — Filter", () => {
  const s = spec([spannung()]);

  it("lässt nur Leser-Endpoints zu", () => {
    const { kandidaten, stats } = waehleKandidaten(
      [
        quelle({ id: "A", endpoint: "dialog" }),
        quelle({ id: "B", endpoint: "analyse" }),
        quelle({ id: "C", endpoint: "graph-chat" }),
        quelle({ id: "D", endpoint: "enkidu" }),
      ],
      s,
    );
    expect(kandidaten.map((k) => k.entryId)).toEqual(["A"]);
    expect(stats.abgelehnt["endpoint-kein-leser-impuls"]).toBe(3);
  });

  it("deckt sich mit der Endpoint-Liste von corpusHumanQuestion", () => {
    expect([...IMPULS_ENDPOINTS].sort()).toEqual(["chapter", "dialog", "passage"]);
  });

  it("weist Master-Synthesen ab", () => {
    const { stats } = waehleKandidaten([quelle({ is_master: true })], s);
    expect(stats.abgelehnt["master-synthese"]).toBe(1);
  });

  it("weist redaktionelle Anschlussfragen ab — in beiden Schreibweisen", () => {
    const camel = waehleKandidaten([quelle({ contextMeta: { origin: "editorial" } })], s);
    expect(camel.stats.abgelehnt["redaktionelle-anschlussfrage"]).toBe(1);
    const snake = waehleKandidaten([quelle({ context_meta: { origin: "editorial" } })], s);
    expect(snake.stats.abgelehnt["redaktionelle-anschlussfrage"]).toBe(1);
  });

  it("weist verworfene Einträge ab", () => {
    const { stats } = waehleKandidaten([quelle({ status: "rejected" })], s);
    expect(stats.abgelehnt["verworfener-eintrag"]).toBe(1);
  });

  it("weist zu kurze Fragen und Nicht-Fragen ab", () => {
    const { stats } = waehleKandidaten(
      [quelle({ id: "A", prompt: "Kurz?" }), quelle({ id: "B", prompt: "Eine lange Aussage ohne jedes Fragezeichen am Ende." })],
      s,
    );
    expect(stats.abgelehnt["zu-kurz"]).toBe(1);
    expect(stats.abgelehnt["keine-frage"]).toBe(1);
  });

  it("dedupliziert gleiche Fragen", () => {
    const text = frage("Wie verhält sich die Faltung zum Unverfügbaren");
    const { kandidaten, stats } = waehleKandidaten(
      [quelle({ id: "A", prompt: text }), quelle({ id: "B", prompt: `  ${text.toUpperCase()}  ` })],
      s,
    );
    expect(kandidaten).toHaveLength(1);
    expect(stats.abgelehnt.dublette).toBe(1);
  });

  it("überspringt Fragen, die schon Impuls sind", () => {
    const text = frage("Wie verhält sich die Faltung zum Unverfügbaren");
    const { kandidaten, stats } = waehleKandidaten([quelle({ prompt: text })], s, {
      vorhandeneImpulse: [text],
    });
    expect(kandidaten).toHaveLength(0);
    expect(stats.abgelehnt["schon-impuls"]).toBe(1);
  });

  it("nimmt rohe Einträge an — eine Leserfrage ist menschlich, egal welcher Status", () => {
    const { kandidaten } = waehleKandidaten([quelle({ status: "raw" })], s);
    expect(kandidaten).toHaveLength(1);
    expect(kandidaten[0].status).toBe("raw");
  });
});

describe("waehleKandidaten — Lecks des ersten Laufs (Regression)", () => {
  const s = spec([spannung()]);

  // Beide Fälle standen im ersten echten Lauf (05.12.2026) auf Rang 1 bzw. 5,
  // obwohl sie keine Leserfragen sind, sondern eingefügte Textblöcke.
  it("weist nummerierte Listenpunkte ab ('3. Diese Triade erschließt …')", () => {
    const { stats } = waehleKandidaten(
      [quelle({ prompt: frage("3. Diese Triade erschließt für das Verhältnis Mensch-Maschine die Faltung") })],
      s,
    );
    expect(stats.abgelehnt["eingefuegter-textblock"]).toBe(1);
  });

  it("weist Prompts ab, die einen vorangehenden Text fortsetzen", () => {
    for (const anfang of ["Diese Triade", "Für das Verständnis", "Dabei", "Somit", "Daraus"]) {
      const { stats } = waehleKandidaten(
        [quelle({ prompt: frage(`${anfang} der Faltung ergibt sich eine Neubewertung der Lage`) })],
        s,
      );
      expect(stats.abgelehnt["setzt-vorangehendes-fort"], anfang).toBe(1);
    }
  });

  it("weist Behauptungsblöcke mit Fragezeichen, aber ohne Fragewort ab", () => {
    const { stats } = waehleKandidaten(
      [quelle({ prompt: "Die Faltung bedeutet eine radikale Neubewertung der digitalen Existenz — mich interessiert das sehr?" })],
      s,
    );
    expect(stats.abgelehnt["kein-fragesatz"]).toBe(1);
  });

  it("weist überlange Prompts ab (eingefügter Kontext, kein Impuls)", () => {
    const lang = "Wie verhält sich die Faltung zum Unverfügbaren, " + "und weiter gedacht ".repeat(40) + "?";
    expect(lang.length).toBeGreaterThan(MAX_PROMPT_LENGTH);
    const { stats } = waehleKandidaten([quelle({ prompt: lang })], s);
    expect(stats.abgelehnt["zu-lang"]).toBe(1);
  });

  it("lässt eine ausgeführte, echte Leserfrage durch", () => {
    const echt =
      "Wie kann eine Organisation, die auf Leistung getrimmt ist, Räume schaffen, in denen die Faltung nicht sofort verrechnet wird?";
    const { kandidaten } = waehleKandidaten([quelle({ prompt: echt })], s);
    expect(kandidaten).toHaveLength(1);
  });
});

describe("fragesatz", () => {
  it("liefert den Satz, der das Fragezeichen trägt", () => {
    expect(fragesatz("Eine Feststellung. Und wie weiter? Noch ein Satz.")).toBe("Und wie weiter?");
  });

  it("liefert den letzten Fragesatz, wenn es mehrere gibt", () => {
    expect(fragesatz("Was ist das? Und was folgt daraus?")).toBe("Und was folgt daraus?");
  });

  it("liefert null ohne Fragezeichen", () => {
    expect(fragesatz("Nur eine Feststellung.")).toBeNull();
  });
});

describe("waehleKandidaten — Ordnung", () => {
  const offen = spannung({ id: "offen", schluesselwoerter: ["Weltfaltung"], begriffe: [] });
  const gedeckt = spannung({ id: "gedeckt", schluesselwoerter: ["Asymmetrie"], begriffe: [] });
  const s = spec([offen, gedeckt]);
  const abdeckung = new Map([
    ["offen", 0],
    ["gedeckt", 2],
  ]);

  it("bevorzugt die zugespitzte Frage vor dem vielfach treffenden Block", () => {
    // Genau der Fehler des ersten Laufs: ein langer, vager Text traf vier
    // Spannungen und stand dadurch auf Rang 1. Fokus schlägt Streubreite.
    const breit = spannung({ id: "offen", schluesselwoerter: ["Weltfaltung"], begriffe: [] });
    const zweit = spannung({ id: "gedeckt", schluesselwoerter: ["Asymmetrie"], begriffe: [] });
    const { kandidaten } = waehleKandidaten(
      [
        quelle({ id: "BREIT", prompt: frage("Wie verhält sich Weltfaltung zur Asymmetrie des Zwischen") }),
        quelle({ id: "SPITZ", prompt: frage("Wie zeigt sich Weltfaltung im Alltag einer Organisation") }),
      ],
      spec([breit, zweit]),
      { abdeckung },
    );
    expect(kandidaten.map((k) => k.entryId)).toEqual(["SPITZ", "BREIT"]);
  });

  it("stellt Fragen zu unabgedeckten Spannungen nach vorn", () => {
    const { kandidaten } = waehleKandidaten(
      [
        quelle({ id: "GEDECKT", prompt: frage("Was bedeutet Asymmetrie für das Zwischen") }),
        quelle({ id: "OFFEN", prompt: frage("Wie zeigt sich Weltfaltung im Alltag") }),
      ],
      s,
      { abdeckung },
    );
    expect(kandidaten.map((k) => k.entryId)).toEqual(["OFFEN", "GEDECKT"]);
    expect(kandidaten[0].offeneSpannungen).toEqual(["offen"]);
    expect(kandidaten[1].offeneSpannungen).toEqual([]);
    expect(kandidaten[0].rang).toBe(1);
  });

  it("ordnet bei gleicher Lage nach Belegstärke", () => {
    const stark = spannung({ id: "offen", schluesselwoerter: ["Weltfaltung", "Faltung"], begriffe: ["resonanz"] });
    const { kandidaten } = waehleKandidaten(
      [
        quelle({ id: "SCHWACH", prompt: frage("Wie zeigt sich Weltfaltung dabei") }),
        quelle({
          id: "STARK",
          prompt: frage("Wie verhält sich Weltfaltung zur Faltung überhaupt"),
          nodeIds: ["resonanz"],
        }),
      ],
      spec([stark]),
      { abdeckung: new Map([["offen", 0]]) },
    );
    expect(kandidaten[0].entryId).toBe("STARK");
    expect(kandidaten[0].belege.offen.length).toBeGreaterThan(kandidaten[1].belege.offen.length);
  });

  it("ist zwischen Läufen stabil (ID als letztes Kriterium)", () => {
    const gleich = [
      quelle({ id: "Z", prompt: frage("Wie zeigt sich Weltfaltung hier") }),
      quelle({ id: "A", prompt: frage("Wie zeigt sich Weltfaltung dort") }),
    ];
    const erst = waehleKandidaten(gleich, s, { abdeckung }).kandidaten.map((k) => k.entryId);
    const zweit = waehleKandidaten([...gleich].reverse(), s, { abdeckung }).kandidaten.map((k) => k.entryId);
    expect(erst).toEqual(zweit);
  });

  it("filtert mit nurSpannung", () => {
    const { kandidaten } = waehleKandidaten(
      [
        quelle({ id: "A", prompt: frage("Was bedeutet Asymmetrie für das Zwischen") }),
        quelle({ id: "B", prompt: frage("Wie zeigt sich Weltfaltung im Alltag") }),
      ],
      s,
      { abdeckung, nurSpannung: "gedeckt" },
    );
    expect(kandidaten.map((k) => k.entryId)).toEqual(["A"]);
  });

  it("behält Fragen ohne Spannungs-Treffer, zählt sie aber", () => {
    const { kandidaten, stats } = waehleKandidaten(
      [quelle({ id: "LOS", prompt: frage("Eine Frage ganz ohne Stichwort des Registers") })],
      s,
      { abdeckung },
    );
    expect(kandidaten).toHaveLength(1);
    expect(kandidaten[0].spannungen).toEqual([]);
    expect(stats.ohneSpannung).toBe(1);
  });

  it("liefert für leere Eingabe ein leeres Ergebnis", () => {
    const { kandidaten, stats } = waehleKandidaten([], s);
    expect(kandidaten).toEqual([]);
    expect(stats.quellen).toBe(0);
    expect(stats.kandidaten).toBe(0);
  });
});

describe("waehleKandidaten — gegen das echte Spannungs-Register", () => {
  const echt = loadSpec(ROOT).spannungen;

  it("ordnet eine Frage mit Register-Wortlaut der richtigen Spannung zu", () => {
    const { kandidaten } = waehleKandidaten(
      [
        quelle({
          id: "REAL",
          prompt: frage("Wie verhält sich der Resonanzimperativ zu resonanzverhindernden Strukturen"),
        }),
      ],
      echt,
    );
    expect(kandidaten[0].spannungen).toContain("resonanzimperativ-kritik");
  });

  it("jede Spannung im Register trägt Schlüsselwörter oder Begriffe", () => {
    for (const s of echt.spannungen) {
      const hat = (s.schluesselwoerter?.length ?? 0) + (s.begriffe?.length ?? 0);
      expect(hat, s.id).toBeGreaterThan(0);
    }
  });
});
