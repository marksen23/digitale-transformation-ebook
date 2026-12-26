/**
 * Ein Prüf-Lauf schreibt nichts nach außen.
 *
 * `metawerk.yml` läuft per `workflow_dispatch` auf jedem Ref. Auf `main` ist das
 * der echte Lauf: er pusht einen Entwurfs-Branch und öffnet einen Draft-PR. Auf
 * jedem anderen Ref ist es ein reiner Prüf-Lauf — Ergebnis als Artefakt, sonst
 * nichts (CLAUDE.md #16, „Prüf-Lauf statt Merge-zuerst").
 *
 * Bis zum 26.12.2026 stimmte davon die Hälfte: der Artefakt-Schritt trug
 * `if: github.ref != 'refs/heads/main'`, der PR-Schritt trug GAR KEINE
 * Bedingung. Jeder Prüf-Lauf öffnete dadurch zusätzlich einen Draft-PR gegen
 * main — beobachtet an #241 (Lauf 51939256870), dessen Argument der eigentliche
 * Lauf auf main danach ein zweites Mal baute.
 *
 * Geprüft wird deshalb nicht dieser eine Schritt, sondern die Regel: JEDER
 * Schritt, der nach außen schreibt (pusht oder einen PR öffnet), hängt am
 * main-Ref. Ein künftiger Schritt, der das vergisst, fällt hier auf.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const YML = path.resolve(__dirname, "../../.github/workflows/metawerk.yml");
const text = fs.readFileSync(YML, "utf8");

/** Befehle, die diesen Lauf verlassen. */
const NACH_AUSSEN = [/\bgit push\b/, /\bgh pr create\b/, /\bgh api -X (POST|PUT|PATCH|DELETE)\b/];

/** Schritte als Blöcke: Name, Bedingung, Rumpf. Kein YAML-Parser nötig und keiner gewollt — die Datei ist flach. */
function schritte(): Array<{ name: string; wenn: string | null; rumpf: string }> {
  const teile = text.split(/\n      - name: /).slice(1);
  return teile.map(teil => {
    const name = teil.split("\n")[0]!.trim();
    const wenn = /^\s{8}if:\s*(.+)$/m.exec(teil)?.[1]?.trim() ?? null;
    return { name, wenn, rumpf: teil };
  });
}

describe("metawerk.yml · Prüf-Lauf", () => {
  it("findet die Schritte überhaupt (sonst prüft der Rest nichts)", () => {
    const alle = schritte();
    expect(alle.length).toBeGreaterThan(5);
    expect(alle.map(s => s.name)).toContain("Draft-PR zur Prüfung");
  });

  it("hängt jeden nach außen schreibenden Schritt an den main-Ref", () => {
    const schreibend = schritte().filter(s => NACH_AUSSEN.some(re => re.test(s.rumpf)));
    expect(schreibend.length, "kein schreibender Schritt gefunden — Muster veraltet?").toBeGreaterThan(0);
    for (const s of schreibend) {
      expect(s.wenn, `„${s.name}" schreibt nach außen und hat keine Ref-Bedingung`).not.toBeNull();
      expect(s.wenn, `„${s.name}" ist nicht auf main begrenzt`).toContain("refs/heads/main");
      expect(s.wenn, `„${s.name}" läuft NUR außerhalb von main — das ist verkehrt herum`).not.toMatch(/!=\s*'refs\/heads\/main'/);
    }
  });

  // Es gibt mehrere upload-artifact-Schritte (einer sichert Entwürfe bei
  // `failure()`). Gemeint ist der, der den Prüf-Lauf trägt — erkennbar an seiner
  // Bedingung, nicht an seiner Stelle in der Datei.
  const pruefArtefakt = () =>
    schritte().filter(s => /upload-artifact/.test(s.rumpf))
      .find(s => s.wenn === "github.ref != 'refs/heads/main'");

  it("legt auf einem anderen Ref stattdessen ein Artefakt ab", () => {
    expect(
      pruefArtefakt(),
      "kein Artefakt-Schritt am Nicht-main-Ref — ein Prüf-Lauf hinterließe gar nichts"
    ).toBeDefined();
  });

  it("schließt Artefakt und PR gegenseitig aus", () => {
    const pr = schritte().find(s => s.name === "Draft-PR zur Prüfung")!;
    expect(pr.wenn).toBe("github.ref == 'refs/heads/main'");
    expect(pruefArtefakt()!.wenn).toBe("github.ref != 'refs/heads/main'");
  });
});
