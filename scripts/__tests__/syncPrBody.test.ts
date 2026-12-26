/**
 * Der Sync-PR muss die Steckbrief-Pflicht erfüllen, SOBALD ein Mensch ihn anlegt.
 *
 * Heute legt ihn der Actions-`GITHUB_TOKEN` an, und `agent-policy.mjs` kennt für
 * `github-actions[bot]` eine Autoren-Ausnahme — der Body wird also gar nicht
 * geprüft. Mit dem Secret `SYNC_PR_TOKEN` kommt derselbe PR als **Mensch** an,
 * die Ausnahme greift nicht mehr, und `agent-policy` läuft daran.
 *
 * Genau diese Kollision ist beim `METAWERK_PAT` schon einmal eingetreten
 * (CLAUDE.md #18/#24): die Behebung des einen Fallstricks machte den Entwurfs-PR
 * rot. Dieser Test stellt sicher, dass das Setzen von `SYNC_PR_TOKEN` diesen
 * Preis nicht hat — geprüft am echten `run:`-Block gegen den echten Prüfer, wie
 * in `metawerkPrBody.test.ts`. Eine nachgebaute Vorlage würde irgendwann etwas
 * anderes messen als das, was läuft.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error — reines JS-Modul des Policy-Gates, ohne Typen
import { isTemplateExemptLogin, validatePrBody } from "../../.github/scripts/agent-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKFLOW = path.join(ROOT, ".github/workflows/sync-korpus-live.yml");

/** Die body-bauende Funktion des Sync-Schritts, lauffähig gemacht wie in Actions. */
function baueBody(): string {
  const zeilen = fs.readFileSync(WORKFLOW, "utf8").split("\n");
  const start = zeilen.findIndex(l => l.trim().startsWith("write_body() {"));
  const ende = zeilen.findIndex(l => l.includes("if git diff --cached --quiet;"));
  expect(start, "write_body() in sync-korpus-live.yml").toBeGreaterThan(-1);
  expect(ende, "Abschluss des write_body-Blocks").toBeGreaterThan(start);
  const blok = zeilen
    .slice(start, ende)
    .map(l => (l.startsWith(" ".repeat(10)) ? l.slice(10) : l))
    .join("\n");
  const r = spawnSync("bash", ["-s"], {
    input: `set -euo pipefail\n${blok}\nwrite_body "0123456789abcdef0123456789abcdef01234567"\ncat /tmp/sync-pr-body.md\n`,
    encoding: "utf8",
    env: {
      ...process.env,
      DATA_BRANCH: "korpus-live",
      SYNC_BRANCH: "sync/korpus-live",
      LIVE_SHA: "1111111",
      BASE_SHA: "2222222",
      DATE: "2026-12-26",
      RUN_URL: "https://github.com/owner/repo/actions/runs/4711",
    },
  });
  expect(r.stderr?.trim() ?? "", "bash beim Bauen des Sync-Bodys").toBe("");
  expect(r.status, "Exit-Code").toBe(0);
  return r.stdout;
}

function fehler(body: string): string[] {
  const r: unknown = validatePrBody(body, fs.readFileSync(path.join(ROOT, ".github/pull_request_template.md"), "utf8"));
  const e = (r as { errors?: string[] }).errors ?? (r as string[]);
  return Array.isArray(e) ? e : [];
}

describe("Sync-PR · Steckbrief", () => {
  it("besteht den echten Prüfer, auch wenn ein Mensch den PR anlegt", () => {
    expect(fehler(baueBody())).toEqual([]);
  });

  it("die Autoren-Ausnahme deckt den Bot, nicht einen Menschen", () => {
    // Damit der obige Test nicht nur zufällig wertlos grün ist: er misst einen
    // Fall, der mit SYNC_PR_TOKEN wirklich eintritt.
    expect(isTemplateExemptLogin("github-actions[bot]")).toBe(true);
    expect(isTemplateExemptLogin("marksen23")).toBe(false);
  });

  it("trägt genau einen Haken im Abschnitt Ziel", () => {
    const ziel = baueBody().split("## Ziel")[1]!.split("\n## ")[0]!;
    expect(ziel.match(/^- \[x\]/gm)?.length, "agent-policy verlangt genau eine Wahl").toBe(1);
  });
});
