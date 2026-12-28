import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import YAML from "yaml";

/**
 * Auto-Curate lief am 17. und 18.12.2026 grün, obwohl das Skript mit
 * Exit 1 endete. Actions startet die Schritte mit `bash -e`, und ohne
 * pipefail ist der Exit-Code einer Pipe der des letzten Befehls — tee.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WF_DIR = path.join(ROOT, ".github/workflows");

function workflowRuns(file: string): string[] {
  const doc = YAML.parse(fs.readFileSync(file, "utf8")) as {
    jobs?: Record<string, { steps?: Array<{ run?: unknown }> }>;
  };
  const runs: string[] = [];
  for (const job of Object.values(doc.jobs ?? {})) {
    for (const step of job?.steps ?? []) {
      if (typeof step.run === "string") runs.push(step.run);
    }
  }
  return runs;
}

function autoCurateRun(): string {
  const doc = YAML.parse(fs.readFileSync(path.join(WF_DIR, "auto-curate.yml"), "utf8")) as {
    jobs: { "auto-curate": { steps: Array<{ name?: string; run?: string }> } };
  };
  const step = doc.jobs["auto-curate"].steps.find(s => s.name === "Run auto-curate --apply");
  expect(step?.run, "Step Run auto-curate --apply fehlt").toEqual(expect.any(String));
  return step!.run!;
}

function runStep(exitCode: number, marker: string, stream: "log" | "error" = "log"): { status: number | null; summary: string } {
  const script = autoCurateRun().replace(
    "pnpm tsx scripts/auto-curate.ts --apply --limit 200",
    `node -e 'console.${stream}(${JSON.stringify(marker)}); process.exit(${exitCode})'`,
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "auto-curate-"));
  const summaryPath = path.join(dir, "summary.md");
  try {
    const result = spawnSync("bash", ["-e", "-c", script], {
      cwd: dir,
      env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath },
      encoding: "utf8",
    });
    return { status: result.status, summary: fs.readFileSync(summaryPath, "utf8") };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("auto-curate: ein Abbruch des Skripts färbt den Step rot", () => {
  it("bash -e ohne pipefail lässt tee den Abbruch verschwinden", () => {
    const masked = spawnSync("bash", ["-e", "-c", "node -e 'process.exit(1)' | tee /dev/null"], { encoding: "utf8" });
    expect(masked.status).toBe(0);
    const loud = spawnSync("bash", ["-e", "-c", "set -o pipefail; node -e 'process.exit(1)' | tee /dev/null"], { encoding: "utf8" });
    expect(loud.status).not.toBe(0);
  });

  it("der Step übernimmt den Exit-Code des Skripts und schreibt die Zusammenfassung trotzdem", () => {
    const failed = runStep(1, "[auto-curate] HTTP 503: Index nicht ladbar");
    expect(failed.status).toBe(1);
    expect(failed.summary).toContain("[auto-curate] HTTP 503: Index nicht ladbar");
    expect(failed.summary).toContain("### Auto-Curate —");

    // auto-curate.ts meldet Abbrüche über console.error.
    expect(runStep(1, "grund-auf-stderr", "error").summary).toContain("grund-auf-stderr");

    const ok = runStep(0, "curated-ok");
    expect(ok.status).toBe(0);
    expect(ok.summary).toContain("curated-ok");
  });

  it("keine Workflow-Pipe über tee ohne vorheriges pipefail", () => {
    const files = fs.readdirSync(WF_DIR).filter(name => name.endsWith(".yml") || name.endsWith(".yaml"));
    expect(files.length).toBeGreaterThan(0);
    let teeSteps = 0;
    for (const name of files) {
      for (const run of workflowRuns(path.join(WF_DIR, name))) {
        const teeAt = run.indexOf("| tee");
        if (teeAt < 0) continue;
        teeSteps++;
        const pipefailAt = run.search(/set -[^\n]*pipefail/);
        expect(pipefailAt, `${name} pipe vor tee ohne pipefail`).toBeGreaterThanOrEqual(0);
        expect(pipefailAt, name).toBeLessThan(teeAt);
      }
    }
    expect(teeSteps, "ohne tee-Schritt prüfte der Test nichts").toBeGreaterThan(0);
  });
});
