/**
 * Aus „kann“ darf nicht unbemerkt „ist“ werden (28.12.2026, #283).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verloreneEinschraenkung } from "../metawerk/apparat/modalitaet";
import { loadApparat, loadApparatPrinzipien } from "../metawerk/apparat/store";
import { validateApparat, type ApparatKontext } from "../metawerk/apparat/validate";
import { renderThese, type TheseRecord } from "../metawerk/apparat/schema";

const ROOT = path.resolve(__dirname, "../..");
const fassung = (ref: string): TheseRecord => {
  const t = loadApparat()
    .dateien.map(d => d.rec)
    .find((r): r is TheseRecord => r.kind === "these" && `${r.id}@v${r.version}` === ref);
  if (!t) throw new Error(ref);
  return t;
};
const FALL = "THS-aus-relational-ontologischer-sicht-erweist-sich";

describe("verlorene Einschränkung", () => {
  it("findet den Fall, an dem sie auffiel, und lässt die berichtigte Fassung durch", () => {
    const [v1, v2] = [fassung(`${FALL}@v1`), fassung(`${FALL}@v2`)];
    expect(verloreneEinschraenkung(v1.satz, v1.zitat)).toBe("kann");
    expect(verloreneEinschraenkung(v2.satz, v2.zitat)).toBeNull();
  });

  it("erkennt verneinte Notwendigkeit, aber keine einfache Notwendigkeit", () => {
    expect(verloreneEinschraenkung("Antwort ist frei von Absicht.", "Antwort muss nicht gemeint sein.")).toBe("muss nicht");
    expect(verloreneEinschraenkung("Antwort ist frei.", "dass Antwort nicht an Absicht gebunden sein muss")).toBe("muss nicht");
    expect(verloreneEinschraenkung("Antwort verlangt Absicht.", "Antwort muss gemeint sein.")).toBeNull();
  });

  it("nimmt eine andere Wendung für dieselbe Einschränkung an", () => {
    expect(verloreneEinschraenkung("Gestaltung ermöglicht Resonanz.", "Gestaltung kann Resonanz eröffnen.")).toBeNull();
    expect(verloreneEinschraenkung("Absicht ist nicht notwendig.", "Absicht muss nicht vorliegen.")).toBeNull();
  });

  it("liest „kann nicht“ als Verneinung, nicht als offene Aussage", () => {
    // Der Fehlalarm aus dem ersten Lauf mit dieser Prüfung (#290).
    expect(verloreneEinschraenkung("Das Dritte entzieht sich der Herstellung.", "Es kann nicht hergestellt werden.")).toBeNull();
    expect(verloreneEinschraenkung("Es bleibt unverfügbar.", "weil es sich nicht erzwingen lassen kann.")).toBeNull();
    // Offen bleibt offen, auch wenn ein „nicht“ in der Nähe steht.
    expect(verloreneEinschraenkung("Sie wirkt.", "Sie kann nicht nur stören, sondern öffnen.")).toBe("kann");
    expect(verloreneEinschraenkung("Sie ist konstitutiv.", "dass sie nicht akzidentell, sondern konstitutiv sein kann.")).toBe("kann");
    // Und aus einer Möglichkeit darf auch keine Unmöglichkeit werden.
    expect(verloreneEinschraenkung("Sie kann nicht antworten.", "Sie kann antworten.")).toBe("kann");
  });

  it("hält Wortteile nicht für Einschränkungen", () => {
    expect(verloreneEinschraenkung("Das ist bekannt.", "Das ist bekannt und unmöglich zu leugnen.")).toBeNull();
  });
});

describe("Warnung am Entwurf", () => {
  const regeln = (status: TheseRecord["status"]) => {
    const rec = { ...fassung(`${FALL}@v1`), status };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apparat-modal-"));
    fs.mkdirSync(path.join(dir, `thesen/${rec.id}`), { recursive: true });
    fs.writeFileSync(path.join(dir, `thesen/${rec.id}/v1.md`), renderThese(rec));
    const kontext: ApparatKontext = {
      werkTexte: new Map(),
      begriffe: new Set(),
      korpus: new Set(),
      erkenntnisse: new Set(),
      spannungen: new Set(),
      metawerkResonanzen: new Set(),
    };
    return validateApparat({ dir, kontext, prinzipienVersion: loadApparatPrinzipien(ROOT).version })
      .filter(p => p.regel === "modalitaet")
      .map(p => p.schwere);
  };

  it("warnt am rohen Satz und schweigt, sobald ein Mensch entschieden hat", () => {
    expect(regeln("raw")).toEqual(["warnung"]);
    expect(regeln("geprueft")).toEqual([]);
  });
});

describe("Regel im Prompt", () => {
  it("steht im Ausgabeteil beider Prompts, die Sätze aus Zitaten bilden", () => {
    for (const name of ["thesen", "begriffe"]) {
      const text = fs.readFileSync(path.join(ROOT, `prompts/metawerk/apparat/${name}-extraktion.md`), "utf8");
      const ausgabe = text.split("AUSGABE.")[1] ?? "";
      expect(ausgabe, name).toContain("Hält das Zitat eine Aussage offen, hält der Satz sie auch offen.");
      expect(ausgabe, name).toContain("nicht mehr behauptet als das Zitat");
    }
  });
});
