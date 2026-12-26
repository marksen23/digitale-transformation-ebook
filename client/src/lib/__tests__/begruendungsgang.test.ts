/**
 * Der Client liest nur die öffentliche Fassung: ein fremder Status fällt beim
 * Parsen weg, und was aufgenommen ist, muss auf der Seite ankommen — auch eine
 * These, die kein Argument trägt (Befund vom 26.12.2026, CLAUDE.md #26).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  argumentKarten,
  freistehendeThesen,
  istLeer,
  parseBegruendungsgang,
  type Begruendungsgang,
} from "@/lib/begruendungsgang";

const ROOT = path.resolve(__dirname, "../../../..");

function gang(extra: Partial<Begruendungsgang> = {}): Begruendungsgang {
  return parseBegruendungsgang({
    art: "begruendungsgang",
    fassung: 1,
    hinweis: "Formale Prüfungen sind gültig relativ zu Prämissen.",
    anzahl: 99,
    thesen: [],
    definitionen: [],
    argumente: [],
    quellen: [],
    einwaende: [],
    erwiderungen: [],
    befunde: [],
    offen: [],
    ...extra,
  });
}

describe("parseBegruendungsgang", () => {
  // Hier stand „liest den committeten Export als leeren Gang" mit `anzahl === 0`.
  // Das war der Pilot-Stand, nicht die Regel — am 26.12.2026 wurden 14 Thesen
  // aufgenommen, und der Test wurde rot, obwohl die Seite genau dann etwas
  // anzuzeigen hat. Geprüft wird jetzt, dass der Leser bekommt, was in der
  // Datei steht, und nichts Halbes.
  it("liest den committeten Export vollständig und ohne Verlust", () => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "client/public/metawerk-apparat.json"), "utf8"));
    const doc = parseBegruendungsgang(raw);
    const inDatei = Object.values(raw).filter(Array.isArray).flat().length;
    expect(doc.anzahl).toBe(inDatei);
    expect(istLeer(doc)).toBe(inDatei === 0);
    // Jeder gelesene Eintrag ist aufgenommen — der Parser ist die letzte Schranke
    // vor der Anzeige, und ein anderer Status dürfte hier nie ankommen.
    for (const gruppe of Object.values(doc) as unknown[]) {
      if (!Array.isArray(gruppe)) continue;
      for (const e of gruppe as { id?: string; status?: string }[]) {
        if (e && typeof e === "object" && "status" in e) {
          expect(e.status, `${e.id ?? "?"} wird angezeigt`).toBe("aufgenommen");
        }
      }
    }
  });

  it("verwirft raw, geprueft, verworfen und Extraktionsprotokolle", () => {
    const doc = gang({
      thesen: [
        {
          id: "THS-offen@v1",
          status: "aufgenommen",
          art: "these",
          satz: "Dieser Satz ist aufgenommen.",
          zitat: "Dieser Satz ist aufgenommen.",
          spannungen: [],
        },
        {
          id: "THS-raw@v1",
          status: "raw" as "aufgenommen",
          art: "these",
          satz: "RAW-SATZ-MARKER-BLEIBT-DRAUSSEN",
          zitat: "",
          spannungen: [],
        },
      ] as Begruendungsgang["thesen"],
      befunde: [
        {
          id: "PRF-intern",
          status: "aufgenommen",
          pruefart: "extraktion",
          ergebnis: "offen",
          reproduzierbar: false,
          protokoll: { dienst: "thesen" },
        } as unknown as Begruendungsgang["befunde"][number],
      ],
    });
    expect(doc.thesen.map(t => t.id)).toEqual(["THS-offen@v1"]);
    expect(doc.befunde).toEqual([]);
    expect(doc.anzahl).toBe(1);
    expect(JSON.stringify(doc)).not.toContain("RAW-SATZ-MARKER");
    expect(JSON.stringify(doc)).not.toContain("protokoll");
  });

  it("lässt eine unbestätigte Quelle und eine unbestätigte Lesart fallen", () => {
    const doc = parseBegruendungsgang({
      art: "begruendungsgang",
      fassung: 1,
      hinweis: "",
      quellen: [
        {
          id: "QLL-ohne",
          status: "aufgenommen",
          typ: "literatur",
          stelle: { angabe: "S. 1", bestaetigt_von: null },
          nachweis: "OHNE-BESTAETIGUNG-MARKER",
        },
        {
          id: "QLL-mit",
          status: "aufgenommen",
          typ: "literatur",
          stelle: { angabe: "S. 48", bestaetigt_von: "Markus Oehring" },
          nachweis: "Beleg",
          titel: "Ein geprüfter Beleg",
        },
      ],
      befunde: [
        {
          id: "PRF-offen",
          status: "aufgenommen",
          pruefart: "formale-gueltigkeit",
          ergebnis: "offen",
          reproduzierbar: true,
          z3: { lesart: "unbestaetigt", notation: "aussagenlogik", hinweis: "UNBESTAETIGT-MARKER" },
        },
      ],
    });
    expect(doc.quellen.map(q => q.id)).toEqual(["QLL-mit"]);
    expect(doc.befunde).toEqual([]);
    expect(JSON.stringify(doc)).not.toContain("OHNE-BESTAETIGUNG");
    expect(JSON.stringify(doc)).not.toContain("UNBESTAETIGT-MARKER");
  });

  it("gibt bei Müll den leeren Gang zurück", () => {
    expect(istLeer(parseBegruendungsgang(null))).toBe(true);
    expect(istLeer(parseBegruendungsgang("nein"))).toBe(true);
    expect(istLeer(parseBegruendungsgang({ art: "anderes" }))).toBe(true);
  });
});

describe("argumentKarten", () => {
  it("hängt Prämissen, Grundsatz, Folgerung und das Badge an die Karte", () => {
    const doc = gang({
      thesen: [
        { id: "THS-g@v1", status: "aufgenommen", art: "grundsatz", satz: "Der Grundsatz.", zitat: "Der Grundsatz.", spannungen: [] },
        { id: "THS-p@v1", status: "aufgenommen", art: "these", satz: "Die Prämisse.", zitat: "Die Prämisse.", spannungen: [] },
        { id: "THS-f@v1", status: "aufgenommen", art: "folgerung", satz: "Die Folgerung.", zitat: "Die Folgerung.", spannungen: [] },
      ],
      argumente: [
        {
          id: "ARG-gang@v1",
          status: "aufgenommen",
          schlussform: "deduktiv",
          praemissen: ["THS-g@v1", "THS-p@v1", "THS-fehlt@v1"],
          folgerung: "THS-f@v1",
          karte: "Die Karte.",
          spannungen: [],
          einwaende: [],
          befunde: ["PRF-gueltig"],
        },
      ],
      befunde: [
        {
          id: "PRF-gueltig",
          status: "aufgenommen",
          pruefart: "formale-gueltigkeit",
          ergebnis: "gueltig-relativ-zu-praemissen",
          reproduzierbar: true,
          ziel: "ARG-gang@v1",
          rahmen: "gültig relativ zu Prämissen",
          kennzeichnung: "gültig relativ zu Prämissen",
          z3: { lesart: "bestaetigt", notation: "aussagenlogik", hinweis: "relativ", formeln: { praemissen: ["P"], folgerung: "Q" } },
        },
      ],
    });
    const [karte] = argumentKarten(doc);
    expect(karte?.praemissen.map(p => p.satz)).toEqual(["Der Grundsatz.", "Die Prämisse."]);
    expect(karte?.grundsaetze.map(p => p.satz)).toEqual(["Der Grundsatz."]);
    expect(karte?.folgerung?.satz).toBe("Die Folgerung.");
    expect(karte?.schlussform).toBe("deduktiv");
    expect(karte?.rahmen).toBe("gültig relativ zu Prämissen");
    expect(JSON.stringify(karte)).not.toContain("THS-fehlt");
  });
});

describe("freistehende Thesen", () => {
  // Der Befund vom 26.12.2026: 14 Thesen aufgenommen, Seite zeigt nichts. Sie
  // kennt Argumente, Einwände, Stellen und offene Punkte — Sätze nur INNERHALB
  // eines Arguments. Eine aufgenommene These ohne aufgenommenes Argument fiel
  // damit zwischen Export und Anzeige, und wegen `anzahl > 0` sagte die Seite
  // nicht einmal mehr „kein Satz aufgenommen".
  const these = (id: string, art = "folgerung") => ({
    id,
    status: "aufgenommen" as const,
    art,
    satz: `Satz von ${id}.`,
    zitat: "",
    spannungen: ["s"],
  });

  it("nennt genau die Thesen, die kein Argument trägt", () => {
    const doc = gang({
      thesen: [these("THS-a"), these("THS-b"), these("THS-c", "grundsatz")],
      argumente: [
        {
          id: "ARG-1",
          status: "aufgenommen",
          schlussform: "deduktiv",
          praemissen: ["THS-a"],
          folgerung: "THS-b",
          befunde: [],
        },
      ],
    });
    const frei = freistehendeThesen(doc);
    expect(frei.map(z => z.id)).toEqual(["THS-c"]);
    expect(frei[0].grundsatz, "ein Grundsatz bleibt als solcher kenntlich").toBe(true);
  });

  it("ohne Argument steht jede aufgenommene These frei — sonst wäre sie unsichtbar", () => {
    const doc = gang({ thesen: [these("THS-a"), these("THS-b")], argumente: [] });
    expect(freistehendeThesen(doc).map(z => z.id)).toEqual(["THS-a", "THS-b"]);
  });

  it("der committete Gang lässt keine aufgenommene These unsichtbar", () => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "client/public/metawerk-apparat.json"), "utf8"));
    const doc = parseBegruendungsgang(raw);
    const inArgumenten = new Set(
      doc.argumente.flatMap(a => [...a.praemissen, ...(a.folgerung ? [a.folgerung] : [])])
    );
    const frei = new Set(freistehendeThesen(doc).map(z => z.id));
    for (const t of doc.thesen) {
      expect(
        inArgumenten.has(t.id) || frei.has(t.id),
        `${t.id} ist aufgenommen und muss irgendwo erscheinen`
      ).toBe(true);
    }
  });
});
