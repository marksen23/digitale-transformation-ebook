/**
 * Option B: der Daten-Branch heißt korpus-live, main behält den Code.
 *
 * Die Workflows müssen das an der Stelle tun, die es ausführt — Checkout,
 * Reset, Push — nicht nur im Kommentar. Ein Sync-PR gegen main übernimmt
 * nur die festgelegten Datenpfade und mergt nicht von selbst.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import YAML from "yaml";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function workflow(rel: string): Record<string, unknown> {
  const doc = YAML.parse(read(rel)) as Record<string, unknown>;
  return doc;
}

function onBlock(doc: Record<string, unknown>): { push?: { branches?: string[]; paths?: string[] } } {
  // `on` ist in YAML 1.1 ein Boolean. Dieselbe Auflösung wie rebuildTrigger.
  return (doc["on"] ?? doc[String(true)] ?? doc[true as unknown as string]) as {
    push?: { branches?: string[]; paths?: string[] };
  };
}

function bashOk(script: string): string {
  const sanitized = script.replace(/\$\{\{[^}]+?\}\}/g, "placeholder");
  const result = spawnSync("bash", ["-n"], { input: sanitized, encoding: "utf8" });
  return result.status === 0 ? "" : result.stderr;
}

function stepRun(doc: Record<string, unknown>, job: string, stepName: string): string {
  const jobs = doc.jobs as Record<string, { steps: Array<{ name?: string; run?: string }> }>;
  const step = jobs[job].steps.find(s => s.name === stepName);
  expect(step?.run, stepName).toBeTruthy();
  return String(step?.run);
}

function heredoc(script: string, name: string): string[] {
  const re = new RegExp(String.raw`${name}=\$\(cat <<'EOF'\n([\s\S]*?)\nEOF\n\)`);
  const match = script.match(re);
  expect(match, `${name} fehlt`).toBeTruthy();
  return match![1].split("\n").map(line => line.trim()).filter(Boolean);
}

describe("validate-corpus arbeitet auf korpus-live", () => {
  const rel = ".github/workflows/validate-corpus.yml";
  const text = read(rel);
  const doc = workflow(rel);
  const decide = stepRun(doc, "gate", "Daten- oder Code-Trigger");

  it("ist gültiges Bash und pusht auf den Daten-Branch", () => {
    expect(bashOk(decide)).toBe("");
    expect(bashOk(stepRun(doc, "validate", "Build-Basis auf aktuellen korpus-live-Tip setzen"))).toBe("");
    expect(bashOk(stepRun(doc, "validate", "Commit snapshot + index + tag last-stable"))).toBe("");
    expect(text).toMatch(/^env:\n {2}DATA_BRANCH: korpus-live\n {2}GITHUB_REPO_BRANCH: korpus-live/m);
    expect(text).toContain("ref: ${{ env.DATA_BRANCH }}");
    expect(text).toContain('git push origin "HEAD:$DATA_BRANCH"');
    expect(text).toContain('git pull --rebase --autostash origin "$DATA_BRANCH"');
    expect(text).toContain('git reset --hard "origin/$DATA_BRANCH"');
    expect(text).not.toContain("git push origin main");
    expect(text).not.toContain("git push origin HEAD:main");
  });

  it("lässt Datenpfade nur auf korpus-live und Codepfade nur auf main durch", () => {
    const push = onBlock(doc).push;
    expect(push?.branches).toEqual(["korpus-live", "main"]);
    const data = heredoc(decide, "DATA_GLOBS");
    const code = heredoc(decide, "CODE_GLOBS");
    expect(data).toContain("content/resonanzen/**");
    expect(data).toContain("client/public/resonanzen-erkenntnisse.json");
    expect(code).toContain("scripts/build-*.ts");
    expect(code).toContain("content/i18n/**");
    expect(new Set([...data, ...code])).toEqual(new Set(push?.paths));
    expect(decide).toContain('refs/heads/$DATA_BRANCH" ] && [ "$data" = true ]');
    expect(decide).toContain('refs/heads/main" ] && [ "$code" = true ]');
  });

  it("der Glob-Vergleich trifft verschachtelte Daten und keine Frontend-Datei", () => {
    const start = decide.indexOf("glob_match()");
    const end = decide.indexOf("data=false");
    const fn = decide.slice(start, end);
    const quote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;
    const script = `
      set -euo pipefail
      ${fn}
      DATA_GLOBS=${quote(heredoc(decide, "DATA_GLOBS").join("\n"))}
      CODE_GLOBS=${quote(heredoc(decide, "CODE_GLOBS").join("\n"))}
      say() {
        local file="$1" kind="none"
        if matches_list "$file" "$DATA_GLOBS"; then kind="data"; fi
        if matches_list "$file" "$CODE_GLOBS"; then kind="code"; fi
        printf '%s %s\n' "$kind" "$file"
      }
      say "content/resonanzen/raw/analyse/x/2026-01-01-ab.md"
      say "client/public/resonanzen-erkenntnisse.json"
      say "scripts/build-resonanzen-index.ts"
      say "scripts/lib/concept-graph-utils.ts"
      say "scripts/verify-concept-voice.mjs"
      say "content/i18n/kernsaetze/en.json"
      say "client/public/ebook_structured.json"
      say "client/src/pages/LandkartePage.tsx"
      say "prompts/metawerk/formprinzipien.md"
    `;
    const result = spawnSync("bash", ["-s"], { input: script, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(
      [
        "data content/resonanzen/raw/analyse/x/2026-01-01-ab.md",
        "data client/public/resonanzen-erkenntnisse.json",
        "code scripts/build-resonanzen-index.ts",
        "code scripts/lib/concept-graph-utils.ts",
        "code scripts/verify-concept-voice.mjs",
        "code content/i18n/kernsaetze/en.json",
        "code client/public/ebook_structured.json",
        "none client/src/pages/LandkartePage.tsx",
        "none prompts/metawerk/formprinzipien.md",
        "",
      ].join("\n"),
    );
  });
});

describe("die anderen Daten-Workflows zielen auf korpus-live", () => {
  it("der Tages-Snapshot checkt korpus-live aus und pusht dorthin", () => {
    const text = read(".github/workflows/daily-history-snapshot.yml");
    expect(text).toContain("ref: korpus-live");
    expect(text).toContain('BRANCH="korpus-live"');
    expect(text).toContain('git push origin "HEAD:$BRANCH"');
    expect(text).not.toContain("github.ref_name");
  });

  it("Erkenntnisse triggern auf korpus-live und pushen dorthin", () => {
    const text = read(".github/workflows/regenerate-erkenntnisse.yml");
    expect(text).toContain("branches: [korpus-live]");
    expect(text).toContain("ref: korpus-live");
    expect(text).toContain('DATA_BRANCH="korpus-live"');
    expect(text).toContain('git push origin "HEAD:$DATA_BRANCH"');
    expect(text).not.toContain("HEAD:main");
  });

  it("die Leitmotiv-Reparatur liest und schreibt korpus-live", () => {
    const text = read(".github/workflows/fix-orphan-leitmotive.yml");
    expect(text).toContain("ref: korpus-live");
    expect(text).toContain("GITHUB_REPO_BRANCH: korpus-live");
  });
});

describe("sync-korpus-live öffnet einen Pull Request und mergt nicht", () => {
  const rel = ".github/workflows/sync-korpus-live.yml";
  const text = read(rel);
  const doc = workflow(rel);
  const run = stepRun(doc, "sync", "Datenpfade übernehmen und Pull Request aktualisieren");

  it("läuft täglich und per Hand, mit Schreibrecht und Token-Fallback", () => {
    const on = onBlock(doc) as { schedule?: Array<{ cron?: string }>; workflow_dispatch?: unknown };
    expect(on.schedule?.[0]?.cron).toBe("0 4 * * *");
    expect(on.workflow_dispatch).not.toBeUndefined();
    expect(doc.permissions).toEqual({ contents: "write", "pull-requests": "write" });
    expect(text).toContain("SYNC_PR_TOKEN");
    expect(text).toContain("secrets.SYNC_PR_TOKEN || secrets.GITHUB_TOKEN");
    expect(text).toContain("ref: main");
    expect(text).toContain("gh pr create --base main");
    expect(text).not.toContain("gh pr merge");
    expect(text).toContain("--force-with-lease=");
    expect(text).not.toMatch(/git push[^ \n]* origin (main|HEAD:main)\b/);
  });

  it("nennt genau die festgelegten Datenpfade", () => {
    for (const fragment of [
      "content/resonanzen",
      "content/history",
      "client/public/exports",
      "versions",
      "client/public/werk-chunks.json",
      "content/admin-config.json",
      ".github/triggers/regenerate-erkenntnisse",
      "client/public/resonanzen-*",
      "client/public/concept-*",
    ]) {
      expect(run, fragment).toContain(fragment);
    }
  });

  it("der erzeugte Pull-Request-Text erfüllt die Vorlage", () => {
    expect(bashOk(run)).toBe("");
    const start = run.indexOf("write_body()");
    const end = run.indexOf("if git diff --cached --quiet");
    const fn = run.slice(start, end);
    const script = `
      set -euo pipefail
      DATA_BRANCH=korpus-live
      SYNC_BRANCH=sync/korpus-live
      LIVE_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
      BASE_SHA=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
      DATE=2026-12-18
      RUN_URL=https://github.com/marksen23/digitale-transformation-ebook/actions/runs/1
      ${fn}
      write_body cccccccccccccccccccccccccccccccccccccccc
    `;
    const written = spawnSync("bash", ["-s"], { input: script, encoding: "utf8" });
    expect(written.status, written.stderr).toBe(0);
    const body = fs.readFileSync("/tmp/sync-pr-body.md", "utf8");
    const template = read(".github/pull_request_template.md");
    const policyUrl = pathToFileURL(path.join(ROOT, ".github/scripts/agent-policy.mjs")).href;
    const templatePath = path.join(ROOT, ".github/pull_request_template.md");
    const check = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", `
        import { readFileSync } from "node:fs";
        import { validatePrBody } from ${JSON.stringify(policyUrl)};
        const body = readFileSync("/tmp/sync-pr-body.md", "utf8");
        const template = readFileSync(${JSON.stringify(templatePath)}, "utf8");
        const result = validatePrBody(body, template);
        if (!result.ok) {
          console.error(result.errors.join("\\n"));
          process.exit(1);
        }
      `],
      { encoding: "utf8" },
    );
    expect(check.status, check.stderr || body).toBe(0);
    expect(body).toContain("## Intent");
    expect(body).toContain("- [x] Merge in main");
    expect(body).not.toContain("- [x] Render live");
    expect(template.length).toBeGreaterThan(0);
  });
});

describe("der Server zieht den Daten-Branch mit, der Dispatch bleibt auf main", () => {
  it("der Korpus-Abruf fällt auf GITHUB_REPO_BRANCH zurück", () => {
    const text = read("server/lib/corpusFiles.ts");
    expect(text).toContain(
      'process.env.CORPUS_REPO_BRANCH || process.env.GITHUB_REPO_BRANCH || "main"',
    );
  });

  it("der Admin-Rebuild dispatched die Workflow-Datei von main", () => {
    const text = read("server/routes/admin/access.ts");
    const start = text.indexOf('router.post("/api/admin/trigger-rebuild"');
    const end = text.indexOf('router.get("/api/admin/workflow-runs"');
    const handler = text.slice(start, end);
    expect(handler).toContain('const workflowRef = "main"');
    expect(handler).toContain("ref: workflowRef");
    expect(handler).not.toContain("process.env.GITHUB_REPO_BRANCH");
  });
});

/**
 * Der Umzug nach korpus-live wurde in den Workflows geprüft (oben) — aber die
 * Stelle, an der eine neue Session nachliest, erfuhr ihn nicht: CLAUDE.md
 * beschrieb am 23.12.2026 noch einen Push auf `main`, während die Daten seit
 * fünf Tagen woanders lagen. Wer dann `client/public/*.json` im Checkout
 * ansieht, hält einen eingefrorenen Stand für den Korpus (Fallstrick #21).
 *
 * Deshalb liest dieser Wächter den Branch aus dem Workflow, nicht aus einer
 * Konstanten: eine Umbenennung bricht ihn, und die Dokumentation muss folgen.
 */
describe("die Dokumentation kennt den Daten-Branch", () => {
  const workflowText = read(".github/workflows/validate-corpus.yml");
  const dataBranch = /^env:\n {2}DATA_BRANCH: (\S+)/m.exec(workflowText)?.[1];
  const claudeMd = read("CLAUDE.md");

  it("der Branch steht im Workflow und ist auslesbar", () => {
    expect(dataBranch, "DATA_BRANCH im env-Block von validate-corpus.yml").toBeTruthy();
  });

  it("CLAUDE.md nennt den Branch, den der Rebuild wirklich benutzt", () => {
    expect(claudeMd).toContain(String(dataBranch));
  });

  it("CLAUDE.md behauptet nicht mehr, der Rebuild triggere auf main", () => {
    expect(claudeMd).not.toContain("Push auf main triggert");
    expect(claudeMd).not.toContain("Commit von corpus-guardian-bot zurück auf main");
  });

  it("CLAUDE.md sagt, dass der Sync-PR nicht von selbst mergt", () => {
    // Ohne diesen Satz liest man den main-Stand für den Korpus-Stand.
    expect(claudeMd).toMatch(/mergt ihn \*\*nicht\*\*|mergt ihn\s+NICHT/);
  });
});
