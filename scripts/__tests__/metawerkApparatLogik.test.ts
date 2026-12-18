/**
 * Formelsyntax und Eingabe-Hash der Z3-Prüfung. Kein Solver.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  eingabeHashHex,
  kanonisch,
  kanonischeGueltigkeit,
  parseFormel,
} from "../metawerk/apparat/logik";

const FIX = path.join(__dirname, "fixtures/metawerk/apparat/z3-reproduzierbar/kanonisch.txt");

function muss(text: string) {
  const geparst = parseFormel(text, "aussagenlogik");
  if (!geparst.ok) throw new Error(geparst.fehler);
  return geparst.formel;
}

describe("Formelsyntax", () => {
  it("kanonisiert ASCII und Unicode auf dieselben Operatoren", () => {
    expect(kanonisch(muss("P -> Q"))).toBe("P → Q");
    expect(kanonisch(muss("(P → Q) & Q"))).toBe("(P → Q) ∧ Q");
    expect(kanonisch(muss("~P"))).toBe("¬P");
    expect(kanonisch(muss("P <-> Q"))).toBe("P ↔ Q");
    expect(kanonisch(muss("P /\\ Q \\/ R"))).toBe("P ∧ Q ∨ R");
    expect(kanonisch(muss("(P \\/ Q) & R"))).toBe("(P ∨ Q) ∧ R");
  });

  it("lässt Modaloperatoren nur in der Modallogik zu", () => {
    expect(parseFormel("[]P", "aussagenlogik").ok).toBe(false);
    const modal = parseFormel("[]P -> P", "modallogik");
    expect(modal.ok).toBe(true);
    if (modal.ok) expect(kanonisch(modal.formel)).toBe("□P → P");
    expect(parseFormel("<>P", "modallogik").ok).toBe(true);
  });

  it("bindet die Implikation nach rechts", () => {
    expect(kanonisch(muss("P -> Q -> R"))).toBe("P → Q → R");
    expect(kanonisch(muss("(P -> Q) -> R"))).toBe("(P → Q) → R");
  });
});

describe("Eingabe-Hash", () => {
  const formel = (): ReturnType<typeof kanonischeGueltigkeit> => {
    const p = parseFormel("P", "aussagenlogik");
    const impl = parseFormel("P → Q", "aussagenlogik");
    const q = parseFormel("Q", "aussagenlogik");
    if (!p.ok || !impl.ok || !q.ok) throw new Error("Fixture-Formel");
    return kanonischeGueltigkeit({
      notation: "aussagenlogik",
      lesartBestaetigt: true,
      praemissen: [p.formel, impl.formel],
      folgerung: q.formel,
    });
  };

  it("trifft die Fixture und bleibt bei Wiederholung gleich", () => {
    const text = formel();
    expect(text).toBe(fs.readFileSync(FIX, "utf8").trimEnd());
    const hash = eingabeHashHex(text);
    expect(hash).toBe(eingabeHashHex(text));
    expect(hash).toBe(crypto.createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16));
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    const andere = parseFormel("Q", "aussagenlogik");
    if (!andere.ok) throw new Error("Q");
    const p = parseFormel("P", "aussagenlogik");
    const impl = parseFormel("P → Q", "aussagenlogik");
    if (!p.ok || !impl.ok) throw new Error("P");
    const abweichend = kanonischeGueltigkeit({
      notation: "aussagenlogik",
      lesartBestaetigt: false,
      praemissen: [p.formel, impl.formel],
      folgerung: andere.formel,
    });
    expect(eingabeHashHex(abweichend)).not.toBe(hash);
  });
});
