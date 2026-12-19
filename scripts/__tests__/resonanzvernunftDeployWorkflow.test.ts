/**
 * Der Resonanzvernunft-Deploy darf den Hook weder doppelt auslösen noch
 * die Secret-URL ins Log schreiben. Der Test liest die Workflow-Datei und
 * führt den Deploy-Schritt mit einem Fake-curl aus.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import YAML from "yaml";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WF = path.join(ROOT, ".github/workflows/resonanzvernunft-deploy.yml");
const FAKE_HOOK = "https://api.render.example/deploy/srv-do-not-leak?key=hook-secret-value";

type WorkflowDoc = {
  on?: {
    push?: { branches?: string[]; paths?: string[] };
    workflow_dispatch?: {
      inputs?: {
        dry_run?: { description?: string; type?: string; default?: boolean };
      };
    };
  };
  concurrency?: { group?: string; "cancel-in-progress"?: boolean };
  jobs?: Record<string, { steps?: Array<{ name?: string; run?: string; env?: Record<string, string> }> }>;
};

function readWorkflow(): string {
  return fs.readFileSync(WF, "utf8");
}

function parseWorkflow(): WorkflowDoc {
  const doc = YAML.parse(readWorkflow()) as Record<string, unknown>;
  // `on:` ist in YAML 1.1 ein Boolean — je nach Parser steht der Block unter
  // `true` oder unter "on".
  const on = (doc["on"] ?? doc[String(true)] ?? doc[true as unknown as string]) as WorkflowDoc["on"];
  return { ...(doc as WorkflowDoc), on };
}

function deployRun(): string {
  const doc = parseWorkflow();
  const step = doc.jobs?.hook?.steps?.find(s => s.name === "Deploy-Hook");
  expect(step?.run, "Step Deploy-Hook fehlt").toEqual(expect.any(String));
  return step!.run!;
}

function runDeploy(opts: {
  eventName: string;
  dryRun?: string;
  secret?: string;
  curlHttp?: string;
  curlExit?: number;
  curlStderr?: string;
}): { status: number | null; stdout: string; stderr: string; summary: string; curlCalled: boolean; curlArgs: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-deploy-"));
  const summaryPath = path.join(dir, "summary.md");
  const curlMarker = path.join(dir, "curl-called");
  const curlArgsPath = path.join(dir, "curl-args");
  const fakeCurl = path.join(dir, "curl");
  fs.writeFileSync(summaryPath, "");
  fs.writeFileSync(
    fakeCurl,
    `#!/bin/sh
printf '%s\\n' "$@" > "${curlArgsPath}"
touch "${curlMarker}"
if [ -n "\${FAKE_CURL_STDERR:-}" ]; then
  printf '%s\\n' "$FAKE_CURL_STDERR" >&2
fi
printf '%s' "\${FAKE_CURL_HTTP:-200}"
exit "\${FAKE_CURL_EXIT:-0}"
`,
    { mode: 0o755 },
  );

  try {
    const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", deployRun()], {
      cwd: dir,
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH ?? ""}`,
        GITHUB_STEP_SUMMARY: summaryPath,
        EVENT_NAME: opts.eventName,
        DRY_RUN: opts.dryRun ?? "",
        RENDER_DEPLOY_HOOK_RESONANZVERNUNFT: opts.secret ?? "",
        FAKE_CURL_HTTP: opts.curlHttp ?? "200",
        FAKE_CURL_EXIT: String(opts.curlExit ?? 0),
        FAKE_CURL_STDERR: opts.curlStderr ?? "",
      },
      encoding: "utf8",
    });
    return {
      status: result.status,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
      summary: fs.readFileSync(summaryPath, "utf8"),
      curlCalled: fs.existsSync(curlMarker),
      curlArgs: fs.existsSync(curlArgsPath) ? fs.readFileSync(curlArgsPath, "utf8") : "",
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function leaked(text: string): boolean {
  return text.includes(FAKE_HOOK) || text.includes("hook-secret-value") || text.includes("srv-do-not-leak");
}

describe("resonanzvernunft-deploy: Trigger und Concurrency", () => {
  it("behält den Push-Trigger auf main mit den drei Pfaden", () => {
    const on = parseWorkflow().on;
    expect(on?.push?.branches).toEqual(["main"]);
    expect(on?.push?.paths).toEqual([
      "content/metawerk/**",
      "prompts/metawerk/spannungen.json",
      "client/src/data/conceptGraph.ts",
    ]);
    expect(JSON.stringify(on)).not.toContain("werk-chunks");
    expect(JSON.stringify(on)).not.toContain("pull_request");
  });

  it("nimmt workflow_dispatch mit optionalem dry_run auf", () => {
    const input = parseWorkflow().on?.workflow_dispatch?.inputs?.dry_run;
    expect(input?.type).toBe("boolean");
    expect(input?.default).toBe(false);
    expect(input?.description).toBe(
      "Nur prüfen, ob das Secret gesetzt ist, ohne den Render-Deploy-Hook auszulösen",
    );
  });

  it("serialisiert Läufe ohne den laufenden abzubrechen", () => {
    const concurrency = parseWorkflow().concurrency;
    expect(concurrency?.group).toBe("resonanzvernunft-deploy");
    expect(concurrency?.["cancel-in-progress"]).toBe(false);
  });

  it("schreibt weder set -x noch das Secret ins Log", () => {
    const text = readWorkflow();
    const run = deployRun();
    expect(text).not.toMatch(/set\s+-x/);
    expect(run).not.toMatch(/set\s+-x/);
    expect(text).not.toMatch(/echo\s+.*\$\{?RENDER_DEPLOY_HOOK_RESONANZVERNUNFT/);
    expect(run).not.toMatch(/echo\s+.*\$\{?RENDER_DEPLOY_HOOK_RESONANZVERNUNFT/);
    expect(run).not.toMatch(/printf\s+.*\$\{?RENDER_DEPLOY_HOOK_RESONANZVERNUNFT/);
    expect(run).not.toMatch(/cat\s+.*err_file/);
    expect(run).toContain("curl --silent --show-error --max-time 30 --retry 2 --retry-delay 3 -X POST");
    expect(run).toContain('-o /dev/null -w "%{http_code}"');
    expect(run).toContain('"${RENDER_DEPLOY_HOOK_RESONANZVERNUNFT}"');
  });
});

describe("resonanzvernunft-deploy: Ausführung", () => {
  it("überspringt einen Push ohne Secret weich und schreibt den Hinweis", () => {
    const result = runDeploy({ eventName: "push" });
    expect(result.status).toBe(0);
    expect(result.curlCalled).toBe(false);
    expect(result.summary).toContain("RENDER_DEPLOY_HOOK_RESONANZVERNUNFT");
    expect(result.summary.toLowerCase()).toContain("übersprungen");
    expect(leaked(result.stdout + result.stderr + result.summary)).toBe(false);
  });

  it("lässt einen manuellen Start ohne Secret laut fehlschlagen", () => {
    const result = runDeploy({ eventName: "workflow_dispatch", dryRun: "false" });
    expect(result.status).toBe(1);
    expect(result.curlCalled).toBe(false);
    expect(result.stdout + result.stderr).toMatch(/fehlt/i);
    expect(result.summary).toContain("RENDER_DEPLOY_HOOK_RESONANZVERNUNFT");
    expect(result.summary.toLowerCase()).toContain("fehlt");
    expect(leaked(result.stdout + result.stderr + result.summary)).toBe(false);
  });

  it("bestätigt im Dry-Run nur das vorhandene Secret und ruft curl nicht auf", () => {
    const result = runDeploy({
      eventName: "workflow_dispatch",
      dryRun: "true",
      secret: FAKE_HOOK,
    });
    expect(result.status).toBe(0);
    expect(result.curlCalled).toBe(false);
    expect(result.summary.toLowerCase()).toContain("dry-run");
    expect(result.summary.toLowerCase()).toMatch(/gesetzt|vorhanden/);
    expect(leaked(result.stdout + result.stderr + result.summary)).toBe(false);
  });

  it("lässt einen Dry-Run ohne Secret ebenfalls fehlschlagen", () => {
    const result = runDeploy({ eventName: "workflow_dispatch", dryRun: "true" });
    expect(result.status).toBe(1);
    expect(result.curlCalled).toBe(false);
    expect(result.summary.toLowerCase()).toContain("fehlt");
  });

  it("postet den Hook, schreibt Status und Zeitstempel und bleibt bei 2xx grün", () => {
    const result = runDeploy({
      eventName: "push",
      secret: FAKE_HOOK,
      curlHttp: "201",
    });
    expect(result.status).toBe(0);
    expect(result.curlCalled).toBe(true);
    expect(result.curlArgs).toContain("--silent");
    expect(result.curlArgs).toContain("--show-error");
    expect(result.curlArgs).toContain("--max-time");
    expect(result.curlArgs).toContain("30");
    expect(result.curlArgs).toContain("--retry");
    expect(result.curlArgs).toContain("2");
    expect(result.curlArgs).toContain("--retry-delay");
    expect(result.curlArgs).toContain("3");
    expect(result.curlArgs).toContain("-X");
    expect(result.curlArgs).toContain("POST");
    expect(result.curlArgs).toContain("-o");
    expect(result.curlArgs).toContain("/dev/null");
    expect(result.curlArgs).toContain("-w");
    expect(result.curlArgs).toContain("%{http_code}");
    expect(result.summary).toContain("HTTP-Status: 201");
    expect(result.summary).toMatch(/Zeitstempel: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/);
    expect(leaked(result.stdout + result.stderr + result.summary)).toBe(false);
  });

  it("bricht bei einer Nicht-2xx-Antwort ab, ohne die URL zu zeigen", () => {
    const result = runDeploy({
      eventName: "workflow_dispatch",
      dryRun: "false",
      secret: FAKE_HOOK,
      curlHttp: "503",
    });
    expect(result.status).toBe(1);
    expect(result.curlCalled).toBe(true);
    expect(result.summary).toContain("HTTP-Status: 503");
    expect(leaked(result.stdout + result.stderr + result.summary)).toBe(false);
  });

  it("zeigt bei einem curl-Fehler die URL nicht, auch wenn curl sie auf stderr schreibt", () => {
    const result = runDeploy({
      eventName: "push",
      secret: FAKE_HOOK,
      curlExit: 6,
      curlStderr: `curl: (6) Could not resolve host: ${FAKE_HOOK}`,
    });
    expect(result.status).toBe(1);
    expect(result.curlCalled).toBe(true);
    expect(result.stdout + result.stderr).toMatch(/curl-Exit 6/);
    expect(leaked(result.stdout + result.stderr + result.summary)).toBe(false);
  });
});
