import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FORTSCHREIBUNG_LIMITS, checkFortschreibung, messeFortschreibung } from "../metawerk/lib/fortschreibung";
import { befundeAlsKorrektur } from "../metawerk/lib/guardrails";
import { loadRecords } from "../metawerk/lib/store";

const bs = loadRecords().bestimmungen.map(b => b.rec);
const get = (slug: string, v: number) => bs.find(b => b.slug === slug && b.version === v)!;
const regeln = (b: Array<{ regel: string }>) => b.map(x => x.regel);

// #161 (Rosa v2, verworfen): übernimmt v1 weitgehend wörtlich. Muss durchfallen.
const rosaV1 = get("vierfache-abgrenzung-und-epistemologische-wendung-gegenueber", 1);
const rosaV2Verworfen = fs.readFileSync(path.resolve(__dirname, "fixtures/metawerk-rosa-v2-verworfen.md"), "utf8").split("## Bestimmung")[1]!.trim();

describe("Fortschreibungs-Schutzwall: Eichung an echten Fassungen", () => {
  it("verworfenes Rosa v2 (#161) fällt in allen drei Prüfungen durch", () => {
    const m = messeFortschreibung(rosaV1.text, rosaV1.offene_fragen, rosaV2Verworfen);
    expect(m.uebernommen).toBeGreaterThan(FORTSCHREIBUNG_LIMITS.maxUebernommen);
    expect(m.shingleJaccard).toBeGreaterThan(FORTSCHREIBUNG_LIMITS.maxShingleJaccard);
    expect(m.absatzKopien.some(k => k.letzter)).toBe(true);
    const r = regeln(checkFortschreibung(rosaV1.text, rosaV1.offene_fragen, rosaV2Verworfen));
    expect(r).toEqual(expect.arrayContaining(["fortschreibung-abschrift", "fortschreibung-aehnlich", "fortschreibung-absatzkopie", "fortschreibung-oeffnung"]));
  });
  it("Schattenlicht v1 → v2 (auf main) besteht ohne Befund", () => {
    const v1 = get("schattenlicht-prinzip-und-weltfaltung", 1), v2 = get("schattenlicht-prinzip-und-weltfaltung", 2);
    expect(checkFortschreibung(v1.text, v1.offene_fragen, v2.text)).toEqual([]);
    const m = messeFortschreibung(v1.text, v1.offene_fragen, v2.text);
    expect(m.uebernommen).toBeLessThan(0.1);
    expect(m.shingleJaccard).toBeLessThan(0.1);
  });
});

describe("Fortschreibungs-Schutzwall: Einzelfälle", () => {
  const v1 = [
    "Wenn Erkenntnis sich als Wechselspiel von Sichtbarem und Entzogenem vollzieht, zeigt sich die Weltfaltung als ein Geschehen, in dem das Mögliche erst durch Berührung Kontur gewinnt und doch im Schatten bleibt.",
    "Die Bestimmung bleibt offen, inwiefern das Schattenlicht eine Grenze des Entfaltens verlangt, damit der Kontrast nicht in einer Überblendung des Berechenbaren erlischt, die das Verborgene schattenlos überwältigt.",
  ].join("\n\n");
  const fragen = ["Verlangt das Schattenlicht eine Grenze des Entfaltens?"];

  it("ein einzelner kopierter Schlussabsatz reicht für einen Fehler", () => {
    const neu = [
      "Hier zeigt sich ein ganz anderer Einsatz, der das Geschehen von seinen Rändern her liest und die Latenz nicht als Vorrat, sondern als Zumutung an die Urteilskraft begreift, die sich im Vollzug selbst verändert.",
      v1.split("\n\n")[1],
    ].join("\n\n");
    expect(regeln(checkFortschreibung(v1, fragen, neu))).toContain("fortschreibung-absatzkopie");
  });
  it("neu gesprochener Text, der die offene Frage mit eigenen Worten aufnimmt, besteht", () => {
    const neu = [
      "Hier zeigt sich, dass die Faltung der Welt im digitalen Raum eine eigene Schärfe gewinnt, weil jede Antwort einen Kontrast stiftet, der den Fragenden an seine Ränder führt und dort verwundbar lässt.",
      "Ob das Entfalten eine Grenze verlangt, bleibt in der Schwebe: Wo der Kontrast im Berechenbaren zu erlöschen droht, wird die Überblendung selbst zum Schatten, der das Verborgene schützt, ohne es zu beruhigen.",
    ].join("\n\n");
    expect(checkFortschreibung(v1, fragen, neu)).toEqual([]);
  });
  it("neuer Text ohne jede Aufnahme der Öffnung bekommt nur eine Warnung (kein Ablehnungsgrund)", () => {
    const neu = "Hier zeigt sich eine Stimme, die von etwas völlig anderem spricht, von Wegen und Brücken und der Müdigkeit nach langen Reisen durch fremde Städte, in denen niemand wartet, und die doch nie ankommt.\n\nDie Strecke bleibt offen, und was sich entzieht, ist das Ziel, das keiner kennt und das trotzdem ruft.";
    const b = checkFortschreibung(v1, fragen, neu);
    expect(b.map(x => x.schwere)).toEqual(["warnung"]);
    expect(regeln(b)).toEqual(["fortschreibung-oeffnung"]);
  });
  it("Korrekturprompt trägt den Fortschreibungs-Hinweis", () => {
    const b = checkFortschreibung(rosaV1.text, rosaV1.offene_fragen, rosaV2Verworfen);
    const k = befundeAlsKorrektur(b);
    expect(k).toContain("FORTSCHREIBUNG: Schreibe fort statt zu wiederholen");
    expect(k).toContain("fortschreibung-absatzkopie");
  });
});
