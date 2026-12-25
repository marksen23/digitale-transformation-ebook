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

/**
 * Der Daten-Branch, wie ihn der Rebuild wirklich benutzt — aus dem
 * env-Block von validate-corpus.yml, nicht aus einer Konstante hier.
 */
function datenBranchAusRebuild(): string {
  const treffer = /^env:\n {2}DATA_BRANCH: (\S+)/m.exec(read(".github/workflows/validate-corpus.yml"));
  expect(treffer?.[1], "DATA_BRANCH im env-Block von validate-corpus.yml").toBeTruthy();
  return treffer![1];
}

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
    // Die Liste steht seit 23.12.2026 in .github/scripts/korpus-datenpfade.sh,
    // weil der Spiegel-Sync main → korpus-live ihr Komplement braucht. Der
    // Workflow liest sie; geprüft wird sie dort, wo sie steht.
    expect(run).toContain("source .github/scripts/korpus-datenpfade.sh");
    const liste = read(".github/scripts/korpus-datenpfade.sh");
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
      // Am 23.12.2026 ergänzt: der Rebuild committet sie, keine Sync-Liste
      // kannte sie. Siehe den Spiegel-Sync-Block weiter unten.
      "client/public/concepts-embeddings.json",
      "client/public/philosophers-embeddings.json",
    ]) {
      expect(liste, fragment).toContain(fragment);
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

/**
 * Der Spiegel-Sync main → korpus-live (23.12.2026).
 *
 * Zwei Richtungen, EINE Liste von Datenpfaden: die zweite Richtung trägt
 * deren Komplement. Zwei getrennte Aufzählungen würden auseinanderlaufen,
 * und ein Pfad, der in der einen fehlt und in der anderen steht, wird in
 * beiden Richtungen überschrieben. Dieser Block hält die Workflows an die
 * geteilte Liste und die Liste an das, was auf korpus-live wirklich
 * entsteht.
 */
describe("Spiegel-Sync main nach korpus-live", () => {
  const PFADLISTE = ".github/scripts/korpus-datenpfade.sh";
  const CODE_SYNC = ".github/workflows/sync-code-to-korpus-live.yml";
  const DATEN_SYNC = ".github/workflows/sync-korpus-live.yml";

  /** Fragt den echten Klassifizierer, nicht einen Nachbau. */
  function istDatenpfad(p: string): boolean {
    const res = spawnSync(
      "bash",
      ["-c", `source "${PFADLISTE}"; if is_data_path "$1"; then echo ja; else echo nein; fi`, "_", p],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(res.status, `bash-Fehler für ${p}: ${res.stderr}`).toBe(0);
    return res.stdout.trim() === "ja";
  }

  it("beide Sync-Richtungen lesen dieselbe Pfadliste", () => {
    expect(fs.existsSync(path.join(ROOT, PFADLISTE))).toBe(true);
    for (const wf of [CODE_SYNC, DATEN_SYNC]) {
      expect(read(wf), `${wf} liest die geteilte Pfadliste nicht`).toContain(
        `source ${PFADLISTE}`,
      );
    }
  });

  it("kein Workflow führt die Datenpfade noch einmal selbst auf", () => {
    // Die Namen gehören in die geteilte Liste. Stehen sie als Aufzählung in
    // einer `for`- oder `case`-Zeile eines Sync-Workflows, gibt es wieder
    // zwei Quellen (CLAUDE.md Fallstrick #20: eine Aufzählung altert).
    for (const wf of [CODE_SYNC, DATEN_SYNC]) {
      const zeilen = read(wf)
        .split("\n")
        .filter((l) => !l.trim().startsWith("#"))
        .filter((l) => /^\s*(for p in|case "\$f" in)/.test(l));
      for (const z of zeilen) {
        expect(z, `${wf}: Datenpfad in einer Aufzählung statt in der Liste`).not.toMatch(
          /content\/resonanzen|content\/history|client\/public\/(exports|resonanzen-|concept-|werk-chunks)/,
        );
      }
    }
  });

  it("der Code-Sync läuft auf main und pusht nach korpus-live", () => {
    const text = read(CODE_SYNC);
    const doc = workflow(CODE_SYNC) as {
      jobs: { sync: { steps: Array<Record<string, unknown>>; env?: Record<string, string> } };
    };
    // Er darf nicht VON korpus-live laufen: bei push-Events führt GitHub die
    // Datei des gepushten Branches aus, und genau deshalb muss dieser
    // Workflow auf main liegen.
    const checkout = doc.jobs.sync.steps.find((s) => String(s.uses ?? "").includes("checkout"));
    expect((checkout?.with as { ref?: string } | undefined)?.ref).toBe("main");
    expect(doc.jobs.sync.env?.DATA_BRANCH).toBe(datenBranchAusRebuild());
    expect(text).toContain('git push origin "HEAD:${DATA_BRANCH}"');
    // Kein Push nach main aus diesem Workflow.
    expect(text).not.toMatch(/git push[^\n]*\bHEAD:main\b/);
    expect(text).not.toMatch(/git push[^\n]*\borigin main\b/);
  });

  it("der Code-Sync bricht ab, wenn ein Datenpfad im Commit landet", () => {
    // Der Baum ist so gebaut, dass das nicht passieren kann. Die Prüfung
    // steht trotzdem drin, weil ein Fehler hier stillen Datenverlust
    // bedeutete — und sie muss VOR dem Push stehen.
    //
    // Und vor dem dry_run-Ausstieg: am 24.12.2026 stand sie dahinter, der
    // erste Trockenlauf bewies damit nur die Zusammensetzung (71 Pfade),
    // nicht den Schutzwall. Eine Probe, die den geprüften Teil auslässt,
    // ist keine.
    const text = read(CODE_SYNC);
    const pruefung = text.indexOf("Datenpfad im Code-Sync-Commit");
    const push = text.indexOf("git push origin");
    const dryAusstieg = text.indexOf('if [ "$DRY_RUN" = "1" ]');
    expect(pruefung, "die Abbruch-Prüfung fehlt").toBeGreaterThan(-1);
    expect(dryAusstieg, "der dry_run-Ausstieg fehlt").toBeGreaterThan(-1);
    expect(pruefung).toBeLessThan(push);
    expect(pruefung, "die Prüfung steht hinter dem dry_run-Ausstieg").toBeLessThan(dryAusstieg);
  });

  it("alles, was ein korpus-live-Workflow schreibt, gilt als Datenpfad", () => {
    // Der eigentliche Wächter. `concepts-embeddings.json` und
    // `philosophers-embeddings.json` standen am 23.12.2026 in keiner
    // Sync-Liste, obwohl der Rebuild sie committet: der Glob trifft
    // `concept-*`, nicht `concepts-*`. Gemessen waren beide Fassungen an
    // dem Tag identisch (Embedding-Reuse schreibt sie ohne
    // Begriffsänderung nicht neu) — beim nächsten erhobenen Begriff hätte
    // der Code-Sync die frischen Vektoren überschrieben.
    const WORKFLOWS = [
      "validate-corpus",
      "daily-history-snapshot",
      "regenerate-erkenntnisse",
      "fix-orphan-leitmotive",
    ];
    // Pfade, die diese Workflows nur LESEN. Die Voreinstellung ist bewusst
    // „muss Datenpfad sein"; eine Ausnahme braucht einen Grund.
    const NUR_GELESEN = new Map<string, string>([
      [
        "client/public/ebook_structured.json",
        "Eingabe von build-werk-chunks, vom Rebuild gelesen und nie geschrieben (CLAUDE.md #17/#20)",
      ],
      [
        "content/i18n",
        "englische Kernsatz-Quelle, von Hand auf main gepflegt — build-kernsatz-en ergänzt sie nicht, es meldet nur (validate-corpus CODE_GLOBS stuft sie ebenso ein)",
      ],
    ]);

    const kandidaten = new Set<string>();
    for (const w of WORKFLOWS) {
      const text = read(`.github/workflows/${w}.yml`);
      for (const m of text.matchAll(
        /(?:client\/public|content|versions|\.github\/triggers)\/[a-z0-9][A-Za-z0-9._/-]*/g,
      )) {
        kandidaten.add(m[0].replace(/\/+$/, ""));
      }
    }
    expect(kandidaten.size).toBeGreaterThan(20);

    const unerfasst: string[] = [];
    for (const p of kandidaten) {
      if (NUR_GELESEN.has(p)) continue;
      // Glob-Rümpfe wie `client/public/resonanzen-` oder `versions/snapshot-`
      // deckt die Liste über ihr Präfix ab; der Klassifizierer sagt es.
      if (!istDatenpfad(p)) unerfasst.push(p);
    }
    expect(
      unerfasst,
      `Diese Pfade nennt ein korpus-live-Workflow, aber die geteilte Liste erfasst sie nicht. ` +
        `Entweder in ${PFADLISTE} eintragen oder mit Grund in NUR_GELESEN aufnehmen.`,
    ).toEqual([]);
  });

  it("der Klassifizierer trennt Daten von Code", () => {
    for (const p of [
      "content/resonanzen/raw/analyse/x.md",
      "content/history/2026-12-23.json",
      "versions/snapshot-1.json",
      "client/public/exports/resonanzvernunft.pdf",
      "client/public/resonanzen-index.json",
      "client/public/concept-gravitation.json",
      "client/public/concept-nodes.json",
      "client/public/werk-chunks.json",
      "client/public/concepts-embeddings.json",
      "client/public/philosophers-embeddings.json",
      "content/admin-config.json",
      ".github/triggers/regenerate-erkenntnisse",
    ]) {
      expect(istDatenpfad(p), `${p} müsste Datenpfad sein`).toBe(true);
    }
    for (const p of [
      "scripts/lib/frontmatter.ts",
      "scripts/validate-resonanzen.ts",
      "server/app.ts",
      "client/src/pages/WerkPage.tsx",
      "client/public/ebook_structured.json",
      "client/public/robots.txt",
      "content/i18n/kernsaetze.en.json",
      "content/metawerk/apparat/x.md",
      ".github/workflows/validate-corpus.yml",
      "CLAUDE.md",
    ]) {
      expect(istDatenpfad(p), `${p} müsste Code sein`).toBe(false);
    }
  });
});

/**
 * Ein fehlendes Secret darf kein stummer Zustand sein — die Lehre aus den
 * Fallstricken #14 und #18. Geprüft wird deshalb nicht „diese zwei Dateien
 * warnen", sondern die Regel: **wer auf GITHUB_TOKEN zurückfällt, muss es
 * sagen.** Eine Aufzählung von Namen altert, eine Regel nicht (#20).
 */
describe("der Rückfall auf GITHUB_TOKEN ist nie stumm", () => {
  /** Workflows, die `secrets.SYNC_PR_TOKEN || secrets.GITHUB_TOKEN` benutzen. */
  function mitTokenRueckfall(): string[] {
    const dir = path.join(ROOT, ".github/workflows");
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
      .filter((f) =>
        /secrets\.SYNC_PR_TOKEN\s*\|\|\s*secrets\.GITHUB_TOKEN/.test(
          fs.readFileSync(path.join(dir, f), "utf8"),
        ),
      )
      .sort();
  }

  it("findet überhaupt Workflows mit diesem Rückfall", () => {
    // Fängt den Fall ab, dass ein Umbau die Suche ins Leere laufen lässt und
    // die folgenden Prüfungen dann nichts mehr prüfen.
    expect(mitTokenRueckfall()).toEqual([
      "sync-code-to-korpus-live.yml",
      "sync-korpus-live.yml",
    ]);
  });

  it.each(mitTokenRueckfall())("%s meldet die Token-Lage", (datei) => {
    const text = read(`.github/workflows/${datei}`);

    // Die Anwesenheit wird aus dem Secret selbst abgeleitet, nicht geraten.
    expect(text, "Präsenz-Flag aus secrets.SYNC_PR_TOKEN").toMatch(
      /HAS_PAT:\s*\$\{\{\s*secrets\.SYNC_PR_TOKEN\s*!=\s*''\s*\}\}/,
    );

    // Fehlt das Secret, steht eine sichtbare Warnung im Log — kein echo,
    // das in 300 Zeilen Lauf-Ausgabe untergeht.
    const warnung = /::warning title=Kein SYNC_PR_TOKEN::([^"]+)/.exec(text);
    expect(warnung?.[1], "::warning bei fehlendem SYNC_PR_TOKEN").toBeTruthy();

    // Und sie sagt, was zu tun ist. Eine Warnung ohne Abhilfe verschiebt das
    // Rätsel nur.
    expect(warnung![1]).toContain("SYNC_PR_TOKEN setzen");
    expect(warnung![1]).toMatch(/Contents: write.*Pull requests: write/);
  });

  it("nennt beide Male die richtige Folge, nicht dieselbe Floskel", () => {
    // Die zwei Verluste sind verschieden: beim Daten-Sync fehlen dem PR die
    // Checks, beim Code-Sync startet der Push keinen Rebuild. Eine
    // gemeinsame Formulierung wäre für je einen der beiden falsch.
    const daten = read(".github/workflows/sync-korpus-live.yml");
    const code = read(".github/workflows/sync-code-to-korpus-live.yml");

    expect(daten).toMatch(/::warning title=Kein SYNC_PR_TOKEN::[^"]*null Checks/);
    expect(code).toMatch(/::warning title=Kein SYNC_PR_TOKEN::[^"]*validate-corpus-Lauf/);

    const satz = (t: string) => /::warning title=Kein SYNC_PR_TOKEN::([^"]+)/.exec(t)![1];
    expect(satz(daten)).not.toEqual(satz(code));
  });

  it("die Warn-Schritte laufen vor dem Schritt, der den Token braucht", () => {
    for (const datei of mitTokenRueckfall()) {
      const text = read(`.github/workflows/${datei}`);
      const warn = text.indexOf("- name: Token-Lage melden");
      const nutzung = text.indexOf("token: ${{ secrets.SYNC_PR_TOKEN");
      expect(warn, `Token-Lage-Schritt in ${datei}`).toBeGreaterThan(-1);
      expect(warn, `Warnung vor der Nutzung in ${datei}`).toBeLessThan(nutzung);
    }
  });
});
