import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { extractFrageAntwort, parseFrontmatter } from "../../shared/frontmatter.js";
import {
  autoKernsaetzeToPublish,
  cleanKernsatz,
  contentHashFor,
  freshMasterFm,
  masterIdForAnchor,
  masterRelPath,
  planKernsatzCandidates,
  planMaster,
  renderMasterMarkdown,
  voiceViolations,
} from "../lib/insightRegen.js";

describe("cleanKernsatz", () => {
  it("nimmt den Satz und streift Anführungszeichen", () => {
    expect(cleanKernsatz("„Freiheit ist Bindung an das Unvollkommene.“")).toBe(
      "Freiheit ist Bindung an das Unvollkommene.",
    );
  });

  it("verwirft einen zweiten Absatz, wenn der erste schon schließt", () => {
    expect(cleanKernsatz("Der Kern steht hier.\n\nUnd noch ein Nachsatz.")).toBe("Der Kern steht hier.");
  });
});

describe("voiceViolations", () => {
  it("lässt einen geschlossenen Satz durch", () => {
    expect(voiceViolations("Die Grenze wird erst im Sprung sichtbar.")).toEqual([]);
  });

  it("meldet Autorname, Floskel und Abbruch", () => {
    expect(voiceViolations("Markus Oehring denkt den Begriffsraum tiefgründig")).toEqual(
      expect.arrayContaining(["Oehring", "Markus", "Begriffsraum", "tiefgründig", "unvollständig"]),
    );
    expect(voiceViolations("So schreibt der Autor den Satz zu Ende.")).toContain("Autor");
  });
});

describe("renderMasterMarkdown", () => {
  it("behält die id und der content_hash deckt die ganze Antwort", () => {
    const fm = [
      "id: MASTER-ABCDEF01",
      "ts: 2026-01-01T00:00:00.000Z",
      "created_at: 2026-01-01T00:00:00.000Z",
      "endpoint: dialog",
      "anchor: dialog:erkenntnis+werden",
      "is_master: true",
      "master_of: [A, B]",
      "variant_count: 2",
      "nodeIds: [erkenntnis, werden]",
      "status: published",
      "auto_published: true",
      "content_hash: 0000000000000000",
      "llm: gemini-2.5-pro",
      "audit_trail:",
      "  - event: synthesized",
      "    ts: 2026-01-01T00:00:00.000Z",
      "    actor: admin",
      "    source_ids: [A, B]",
    ].join("\n");
    const synthesis = "## Synthese\n\nEin geschlossener Gedanke.\n\n## Offene Frage\n\nWas folgt daraus?";
    const md = renderMasterMarkdown({
      fmRaw: fm,
      now: "2026-11-06T22:00:00.000Z",
      variantIds: ["A", "B"],
      synthesisText: synthesis,
      model: "gemini-2.5-pro",
    });
    expect(md).toContain("id: MASTER-ABCDEF01");
    expect(md).toContain("auto_published: true");
    expect(md).toContain("event: re-synthesized");
    expect(md).toContain("actor: regenerate-erkenntnisse");
    const { fm: parsed, body } = parseFrontmatter(md);
    const { prompt, response } = extractFrageAntwort(body);
    expect(response).toContain("Ein geschlossener Gedanke.");
    expect(response.trimEnd().endsWith("Was folgt daraus?")).toBe(true);
    expect(parsed.content_hash).toBe(contentHashFor(prompt, response));
  });
});

describe("planMaster", () => {
  it("legt einen Master erst ab zwei Varianten an", () => {
    expect(planMaster({
      endpoint: "dialog",
      anchor: "dialog:freiheit",
      variantIds: ["a"],
      masterOf: null,
    }).action).toBe("skip");
    const created = planMaster({
      endpoint: "dialog",
      anchor: "dialog:freiheit+werden",
      variantIds: ["a", "b"],
      masterOf: null,
    });
    expect(created.action).toBe("create");
    expect(created.newIds).toEqual(["a", "b"]);
  });

  it("schreibt einen bestehenden Master nur bei genug neuen Varianten neu", () => {
    expect(planMaster({
      endpoint: "analyse",
      anchor: "analyse:echo+werden",
      variantIds: ["a", "b", "c"],
      masterOf: ["a", "b"],
    })).toMatchObject({ action: "skip", reason: "unchanged", newIds: ["c"] });
    const updated = planMaster({
      endpoint: "analyse",
      anchor: "analyse:echo+werden",
      variantIds: ["a", "b", "c", "d"],
      masterOf: ["a", "b"],
    });
    expect(updated.action).toBe("update");
    expect(updated.newIds).toEqual(["c", "d"]);
    expect(updated.variantIds).toEqual(["a", "b", "c", "d"]);
  });

  it("lässt Sammel-Anker ohne Begriffspaar aus", () => {
    expect(planMaster({
      endpoint: "enkidu",
      anchor: "enkidu",
      variantIds: ["a", "b", "c"],
      masterOf: null,
    }).reason).toBe("skipped-endpoint");
    expect(planMaster({
      endpoint: "graph-chat",
      anchor: "graph",
      variantIds: ["a", "b"],
      masterOf: null,
    }).reason).toBe("skipped-endpoint");
  });

  it("fasst abgelehnte und zurückgenommene Master nicht an", () => {
    expect(planMaster({
      endpoint: "dialog",
      anchor: "dialog:freiheit+werden",
      variantIds: ["a", "b", "c", "d"],
      masterOf: ["a", "b"],
      blocked: true,
    }).reason).toBe("human");
  });
});

describe("planKernsatzCandidates", () => {
  const candidates = [
    { id: "ERK-1", answerId: "A", questionSourceId: "Q", conceptAnchor: "freiheit", distinctness: 0.3 },
    { id: "ERK-2", answerId: "B", questionSourceId: "Q", conceptAnchor: null, distinctness: 0.2 },
    { id: "ERK-3", answerId: "C", questionSourceId: "Q", conceptAnchor: null, distinctness: 0.2 },
  ];
  const hashes = new Map([["A", "ha"], ["B", "hb"], ["C", "hc"]]);

  it("nimmt nur Kandidaten ohne Bestätigung und ohne gleichen Entwurf", () => {
    const picked = planKernsatzCandidates({
      candidates,
      confirmedAnswerIds: ["A"],
      drafts: [{ answerId: "B", sourceHash: "hb" }],
      answerHashById: hashes,
    });
    expect(picked.map(c => c.answerId)).toEqual(["C"]);
  });

  it("lässt zurückgenommene Antworten aus", () => {
    const picked = planKernsatzCandidates({
      candidates,
      confirmedAnswerIds: [],
      withdrawnAnswerIds: ["A", "B"],
      drafts: [],
      answerHashById: hashes,
    });
    expect(picked.map(c => c.answerId)).toEqual(["C"]);
  });

  it("destilliert einen Entwurf neu, wenn die Antwort sich geändert hat", () => {
    const picked = planKernsatzCandidates({
      candidates,
      confirmedAnswerIds: [],
      drafts: [{ answerId: "A", sourceHash: "alt" }],
      answerHashById: hashes,
      limit: 1,
    });
    expect(picked.map(c => c.answerId)).toEqual(["A"]);
  });
});

describe("autoKernsaetzeToPublish", () => {
  const draft = {
    id: "ERK-1",
    answerId: "A",
    questionSourceId: "Q",
    kernsatz: "Die Grenze wird erst im Sprung sichtbar.",
    conceptAnchor: "freiheit",
    distinctness: 0.3,
    distilledAt: "2026-11-11T16:00:00.000Z",
  };

  it("veröffentlicht einen stimmigen Entwurf und lässt Bestehendes stehen", () => {
    const published = autoKernsaetzeToPublish({
      drafts: [draft],
      existing: [{ id: "ERK-ALT", answerId: "Z", actor: "admin" }],
      withdrawnAnswerIds: [],
    });
    expect(published.map(e => e.answerId)).toEqual(["A"]);
    expect(published[0].actor).toBe("auto");
  });

  it("hält den ganzen Schwung zurück, wenn die Eval unter der Schwelle liegt", () => {
    expect(autoKernsaetzeToPublish({
      drafts: [draft, { ...draft, id: "ERK-2", answerId: "B", kernsatz: "Markus schreibt unvollständig" }],
      existing: [],
      withdrawnAnswerIds: [],
    })).toEqual([]);
  });

  it("veröffentlicht einen zurückgenommenen Satz nicht wieder", () => {
    expect(autoKernsaetzeToPublish({
      drafts: [draft],
      existing: [],
      withdrawnAnswerIds: [],
      withdrawnKernsatzIds: ["ERK-1"],
    })).toEqual([]);
  });

  it("überschreibt weder Bestätigtes noch Zurückgenommenes", () => {
    expect(autoKernsaetzeToPublish({
      drafts: [draft],
      existing: [{ id: "ERK-1", answerId: "A", actor: "admin" }],
      withdrawnAnswerIds: [],
    })).toEqual([]);
    expect(autoKernsaetzeToPublish({
      drafts: [draft],
      existing: [],
      withdrawnAnswerIds: ["A"],
    })).toEqual([]);
  });
});

describe("neuer Master", () => {
  it("behält eine stabile Id zum Anker", () => {
    expect(masterIdForAnchor("dialog:freiheit+werden")).toBe(masterIdForAnchor("dialog:freiheit+werden"));
    expect(masterRelPath("dialog", "dialog:freiheit+werden")).toBe(
      "content/resonanzen/master/dialog/dialog_freiheit-werden.md",
    );
    const fm = freshMasterFm({ endpoint: "dialog", anchor: "dialog:freiheit+werden", now: "2026-11-11T00:00:00.000Z" });
    expect(fm).toContain("status: published");
    expect(fm).toContain("auto_published: true");
    expect(fm).toContain("is_master: true");
  });
});

describe("Workflow Erkenntnisse neu erzeugen", () => {
  const yml = () => fs.readFileSync(".github/workflows/regenerate-erkenntnisse.yml", "utf8");

  it("läuft sonntags, über die Trigger-Datei auf korpus-live, und pusht dorthin", () => {
    const text = yml();
    expect(text).toMatch(/cron:\s*'0 5 \* \* 0'/);
    expect(text).toContain(".github/triggers/regenerate-erkenntnisse");
    expect(text).toContain("branches: [korpus-live]");
    expect(text).toContain("ref: korpus-live");
    expect(text).toContain('git push origin "HEAD:$DATA_BRANCH"');
    expect(text).toContain('DATA_BRANCH="korpus-live"');
    expect(text).not.toContain("git push origin HEAD:main");
    expect(text).toContain("scripts/validate-resonanzen.ts");
    expect(text).toContain("insightVoice.test.ts");
    expect(text).toContain("insightEval.test.ts");
    expect(text).not.toContain("gh pr create");
    expect(fs.existsSync(".github/triggers/regenerate-erkenntnisse")).toBe(true);
  });

  it("zieht die englischen Kernsätze mit, auch wenn der Lauf selbst nichts geändert hat", () => {
    const text = yml();
    const planAt = text.indexOf("scripts/build-kernsatz-en.ts --plan");
    const validatorAt = text.indexOf("scripts/validate-resonanzen.ts");
    const buildAt = text.indexOf("- name: Englische Kernsätze bauen");
    const testAt = text.indexOf("client/src/lib/__tests__/kernsatzI18n.test.ts");
    const commitAt = text.indexOf("- name: Commit und Push auf korpus-live");
    expect(planAt).toBeGreaterThan(text.indexOf("scripts/regenerate-erkenntnisse.ts"));
    expect(buildAt).toBeGreaterThan(validatorAt);
    expect(testAt).toBeGreaterThan(buildAt);
    expect(commitAt).toBeGreaterThan(testAt);

    const build = text.slice(buildAt, testAt);
    expect(build).toContain("steps.en.outputs.run == 'true'");
    expect(build).toContain("GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}");
    expect(build).toContain("GEMINI_API_KEY_FALLBACK: ${{ secrets.GEMINI_API_KEY_FALLBACK }}");
    expect(build).toContain("GEMINI_API_KEYS: ${{ secrets.GEMINI_API_KEYS }}");
    // Meldend, nicht streng: eine fehlende Übersetzung verwarf am 20.12.2026
    // eine geprüfte Master-Synthese (#202).
    expect(build).toMatch(/pnpm tsx scripts\/build-kernsatz-en\.ts --report-only\n/);
    expect(build).toContain("id: en_build");

    const testStep = text.slice(text.lastIndexOf("- name:", testAt), commitAt);
    expect(testStep).toContain("always()");
    expect(testStep).toContain("steps.en_build.outputs.open == '' || steps.en_build.outputs.open == '0'");
    expect(testStep).toContain("steps.regen.outputs.changed == 'true' || steps.en.outputs.run == 'true'");

    const commit = text.slice(commitAt, text.indexOf("- name: Issue bei Fehlschlag", commitAt));
    expect(commit).toContain("steps.regen.outputs.changed == 'true' || steps.en.outputs.run == 'true'");
    expect(commit).toContain("client/public/resonanzen-erkenntnisse-en.json");
    expect(commit).toContain('if [ "${{ steps.regen.outputs.changed }}" = "true" ]; then');
    expect(commit).toContain("feat(i18n): englische Kernsätze an den veröffentlichten Kanon angeglichen");
  });

  it("schließt nach einem grünen Lauf das Issue, das ein roter geöffnet hat", async () => {
    const doc = YAML.parse(yml()) as {
      jobs: { regenerate: { steps: Array<{ name?: string; if?: string; with?: { script?: string } }> } };
    };
    const step = doc.jobs.regenerate.steps.find(s => s.name === "Issue nach grünem Lauf schließen");
    expect(step?.if).toBe("success()");
    const prefix = /const titlePrefix = '([^']+)'/.exec(
      doc.jobs.regenerate.steps.find(s => s.name === "Issue bei Fehlschlag")?.with?.script ?? "",
    )?.[1];
    expect(prefix).toBeTruthy();

    const closed: number[] = [];
    const github = { rest: { issues: {
      listForRepo: async () => ({ data: [
        { number: 202, title: `${prefix} Lauf fehlgeschlagen (b4f68ee)` },
        { number: 188, title: "Leser-Lauf: seit über 48 Stunden kein neuer Korpus-Eintrag" },
        { number: 300, title: `${prefix} ein PR`, pull_request: {} },
      ] }),
      createComment: async () => {},
      update: async (a: { issue_number: number; state: string }) => { if (a.state === "closed") closed.push(a.issue_number); },
    } } };
    const context = { repo: { owner: "o", repo: "r" }, serverUrl: "https://github.com", runId: 1 };
    const run = new Function("github", "context", "core", `return (async () => {${step?.with?.script}})()`);
    await run(github, context, { info: () => {} });
    expect(closed).toEqual([202]);
  });

  it("der Commit-Schritt bleibt gültiges Bash", () => {
    const doc = YAML.parse(yml()) as {
      jobs: { regenerate: { steps: Array<{ name?: string; run?: string }> } };
    };
    const commit = doc.jobs.regenerate.steps.find(step => step.name === "Commit und Push auf korpus-live");
    expect(commit?.run).toContain("git commit -m \"$MSG\"");
    const script = String(commit?.run).replace(/\$\{\{[^}]+?\}\}/g, "placeholder");
    const result = spawnSync("bash", ["-n"], { input: script, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  });
});

describe("bestehende Master", () => {
  it("der content_hash deckt die Antwort inklusive Synthese-Abschnitte", () => {
    const dir = path.resolve("content/resonanzen/master");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const abs = path.join(d, ent.name);
        if (ent.isDirectory()) walk(abs);
        else if (ent.name.endsWith(".md")) files.push(abs);
      }
    };
    walk(dir);
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const file of files) {
      const raw = fs.readFileSync(file, "utf-8");
      const { fm, body } = parseFrontmatter(raw);
      const { prompt, response } = extractFrageAntwort(body);
      expect(response.length, file).toBeGreaterThan(400);
      const hash = crypto.createHash("sha256").update(prompt).update("\n---\n").update(response).digest("hex").slice(0, 16);
      expect(hash, file).toBe(fm.content_hash);
      expect(voiceViolations(response), file).toEqual([]);
    }
  });
});
