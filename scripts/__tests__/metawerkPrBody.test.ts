/**
 * Der Metawerk-Entwurfs-PR muss die Steckbrief-Pflicht des Repos erfüllen.
 *
 * Anlass: `agent-policy.mjs` kennt eine Autoren-Ausnahme für
 * `github-actions[bot]` — ausdrücklich für die Metawerk-Entwürfe. Seit
 * `METAWERK_PAT` (Fallstrick #18) legt den PR aber ein Mensch an, und damit
 * greift die Ausnahme nicht mehr: der erste Entwurf nach der Reparatur kam mit
 * rotem `agent-policy` an („Abschnitt Intent fehlt" … fünf Mal).
 *
 * Zwei Fixes desselben Fallstricks kollidierten also. Statt die Ausnahmeliste
 * aufzuweichen, trägt der erzeugte Body die fünf Abschnitte jetzt selbst —
 * und dieser Test prüft das, indem er den `run:`-Block wirklich ausführt und
 * das Ergebnis dem **echten** Prüfer vorlegt. Eine nachgebaute Vorlage würde
 * irgendwann etwas anderes messen als das, was läuft.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error — reines JS-Modul des Policy-Gates, ohne Typen
import { validatePrBody } from "../../.github/scripts/agent-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKFLOW = path.join(ROOT, ".github/workflows/metawerk.yml");

/** Der Body-bauende Teil des PR-Schritts, lauffähig gemacht wie in Actions. */
function bodySkript(): string {
  const t = fs.readFileSync(WORKFLOW, "utf8");
  const start = t.indexOf('          PROSA=$(mktemp)\n');
  const end = t.indexOf("          gh pr create --draft");
  expect(start, "PROSA-Block in metawerk.yml").toBeGreaterThan(-1);
  expect(end, "gh pr create in metawerk.yml").toBeGreaterThan(start);
  const blok = t
    .slice(start, end)
    .split("\n")
    .map((l) => (l.startsWith(" ".repeat(10)) ? l.slice(10) : l))
    .join("\n")
    .replace(/\$\{\{ github\.server_url \}\}/g, "https://github.com")
    .replace(/\$\{\{ github\.repository \}\}/g, "owner/repo")
    .replace(/\$\{\{ github\.run_id \}\}/g, "4711")
    .replace(/\$\{\{ github\.ref_name \}\}/g, "main")
    .replace(/\$\{\{ inputs\.dienst \}\}/g, "$IN_DIENST");
  return `set -euo pipefail\n${blok}\ncat "$BODY"\n`;
}

function baueBody(dienst: string, pruefung = ""): string {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pr-body-"));
  fs.writeFileSync(path.join(temp, "pruefung.txt"), pruefung);
  const r = spawnSync("bash", ["-s"], {
    input: bodySkript(),
    encoding: "utf8",
    env: {
      ...process.env,
      IN_DIENST: dienst,
      SUBJECT: "epistemologische-wendung-rosa",
      GITHUB_SHA: "0123456789abcdef0123456789abcdef01234567",
      GITHUB_ACTOR: "jemand",
      IN_HINWEIS: "",
      RUNNER_TEMP: temp,
    },
  });
  expect(r.stderr?.trim() ?? "", `bash beim Bauen des Bodys (${dienst})`).toBe("");
  expect(r.status, `Exit-Code (${dienst})`).toBe(0);
  return r.stdout;
}

const VORLAGE = () => fs.readFileSync(path.join(ROOT, ".github/pull_request_template.md"), "utf8");

function fehler(body: string): string[] {
  const r: unknown = validatePrBody(body, VORLAGE());
  const e = (r as { errors?: string[] }).errors ?? (r as string[]);
  return Array.isArray(e) ? e : [];
}

describe("Metawerk-Entwurf: der erzeugte PR-Body trägt den Steckbrief", () => {
  const dienste = ["werkfortschreibung", "resonanzstelle", "apparat-thesen", "apparat-einwaende"];

  for (const d of dienste) {
    it(`${d}: agent-policy nimmt den Body an`, () => {
      const body = baueBody(d);
      expect(fehler(body), `Befunde des echten Prüfers für ${d}`).toEqual([]);
    });
  }

  it("jeder Body nennt seinen Gegenstand und hat genau einen Ziel-Haken", () => {
    for (const d of dienste) {
      const body = baueBody(d);
      expect(body, `Gegenstand im Intent von ${d}`).toContain("epistemologische-wendung-rosa");
      const ziel = body.split("## Ziel")[1]?.split("##")[0] ?? "";
      expect((ziel.match(/- \[x\]/g) ?? []).length, `Ziel-Haken in ${d}`).toBe(1);
    }
  });

  it("nennt im Entwurf den Satz, dem eine Einschränkung des Zitats fehlt", () => {
    const pruefung = [
      "  ! ARG-x@v1 unbegruendete-praemisse: Prämisse THS-y@v1 …",
      "  ! THS-z@v1 modalitaet: das Zitat sagt „kann“, der Satz nicht.",
      "✓ Metawerk: 0 Fehler",
    ].join("\n");
    const body = baueBody("apparat-thesen", pruefung);
    expect(body).toContain("- THS-z@v1: das Zitat sagt „kann“, der Satz nicht.");
    expect(body).not.toContain("unbegruendete-praemisse");
    expect(fehler(body)).toEqual([]);
    expect(baueBody("apparat-thesen")).not.toContain("Bitte genau lesen");
    // Der Prüfschritt muss die Datei schreiben, die der PR-Schritt liest, und
    // trotz `tee` rot werden, wenn die Prüfung rot ist.
    const schritt = fs.readFileSync(WORKFLOW, "utf8").split("- name: Schutzwälle")[1]?.split("- name:")[0] ?? "";
    expect(schritt).toMatch(/set -o pipefail\n\s+pnpm metawerk validate .*tee "\$RUNNER_TEMP\/pruefung\.txt"/);
  });

  it("die Zweitstimme wird nicht gemergt, die Entwürfe schon", () => {
    // Der Body sagt bei apparat-einwaende ausdrücklich "wird nicht gemergt" —
    // dann darf der Haken nicht auf "Merge in main" stehen.
    const einwaende = baueBody("apparat-einwaende").split("## Ziel")[1] ?? "";
    expect(einwaende).toMatch(/- \[x\] nur PR/);
    const entwurf = baueBody("werkfortschreibung").split("## Ziel")[1] ?? "";
    expect(entwurf).toMatch(/- \[x\] Merge in main/);
  });

  it("erkennt den alten Body, der rot ankam (sonst ist der Test wertlos)", () => {
    const alt = "Maschinell erzeugt, Status raw, nicht geprüft.\n\nLauf: https://…\n";
    expect(fehler(alt)).toHaveLength(5);
    expect(fehler(alt)[0]).toMatch(/Intent/);
  });
});
