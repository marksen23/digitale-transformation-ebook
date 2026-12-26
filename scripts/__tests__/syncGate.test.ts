/**
 * Der Sync-Stand wird geprüft, auch ohne Secret.
 *
 * `sync-korpus-live.yml` öffnet täglich einen Pull Request von `korpus-live`
 * nach `main`. Legt ihn der Actions-`GITHUB_TOKEN` an, startet GitHub daran
 * keine Workflows: `ci.yml` bleibt bei null Checks (gemessen an #239 am
 * 26.12.2026: 0 Checks, kombinierter Status `pending`). Der Datenstand
 * erreichte main damit ungeprüft — so rutschte am 23.12.2026 eine fehlende
 * Kernsatz-Übersetzung durch, #206 war die Reparatur.
 *
 * Die Antwort darauf ist nicht das Secret, sondern der Ort der Prüfung: seit
 * 26.12.2026 fährt der Workflow `pnpm check` + `pnpm test` SELBST, am
 * zusammengesetzten Baum. `SYNC_PR_TOKEN` macht die Checks nur sichtbar.
 *
 * Dieser Test hält das fest — und zwar als Regel: dass geprüft wird und dass
 * ein rotes Gate den Lauf rot macht. Eine Dokumentationszeile allein ist eine
 * Behauptung (CLAUDE.md #23).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const text = fs.readFileSync(path.join(ROOT, ".github/workflows/sync-korpus-live.yml"), "utf8");

/**
 * `rumpf` ist der rohe Block, `befehle` derselbe Block ohne Kommentarzeilen.
 * Der Unterschied ist kein Detail: ein erster Entwurf suchte den Gate-Schritt
 * über `pnpm test` im rohen Block und fand den Compose-Schritt — dessen Block
 * endet erst beim nächsten `- name:` und schluckt die Kommentare dazwischen,
 * die `pnpm test` erwähnen. Ein Wächter, der Text für Ausführung hält, misst
 * seine eigene Dokumentation.
 */
function schritte(): Array<{ name: string; rumpf: string; befehle: string }> {
  return text.split(/\n      - name: /).slice(1).map(teil => ({
    name: teil.split("\n")[0]!.trim(),
    rumpf: teil,
    befehle: teil.split("\n").filter(z => !/^\s*#/.test(z)).join("\n"),
  }));
}

describe("sync-korpus-live · Gate am Stand", () => {
  it("fährt dasselbe Gate wie ci.yml (ohne Playwright)", () => {
    const gate = schritte().find(s => /pnpm test/.test(s.befehle));
    expect(gate, "kein Schritt führt pnpm test aus — der Stand wird nicht geprüft").toBeDefined();
    expect(gate!.befehle).toMatch(/pnpm check/);
    expect(gate!.befehle).not.toMatch(/playwright/i);
  });

  it("macht den Lauf rot, wenn das Gate rot war", () => {
    const melder = schritte().find(s => /Rot melden/.test(s.name));
    expect(melder, "ein rotes Gate bliebe folgenlos").toBeDefined();
    expect(melder!.befehle).toMatch(/exit 1/);
    expect(melder!.befehle).toMatch(/steps\.gate\.outputs\.ok != 'true'/);
  });

  it("bricht am Gate nicht ab, damit das Urteil noch an den PR kommt", () => {
    const gate = schritte().find(s => /pnpm test/.test(s.befehle))!;
    expect(gate.befehle, "ohne continue-on-error stirbt der Lauf vor dem PR-Kommentar")
      .toMatch(/continue-on-error: true/);
  });

  it("hängt die Prüfung NICHT am Secret", () => {
    const gate = schritte().find(s => /pnpm test/.test(s.befehle))!;
    const melder = schritte().find(s => /Rot melden/.test(s.name))!;
    for (const s of [gate, melder]) {
      expect(s.befehle, `„${s.name}" darf nicht von SYNC_PR_TOKEN abhängen`).not.toMatch(/SYNC_PR_TOKEN/);
    }
  });

  it("prüft nur, wenn sich etwas geändert hat", () => {
    const gate = schritte().find(s => /pnpm test/.test(s.befehle))!;
    expect(gate.befehle).toMatch(/steps\.sync\.outputs\.changed == 'true'/);
    // Beide Zweige des Compose-Schritts müssen die Ausgabe setzen, sonst
    // bliebe `changed` leer und das Gate liefe nie.
    expect(text).toMatch(/changed=false/);
    expect(text).toMatch(/changed=true/);
  });

  it("nennt den Test, der den Fall von #206 abdeckt — und es gibt ihn", () => {
    expect(text).toMatch(/kernsatzI18n\.test\.ts/);
    expect(fs.existsSync(path.join(ROOT, "client/src/lib/__tests__/kernsatzI18n.test.ts"))).toBe(true);
  });
});
