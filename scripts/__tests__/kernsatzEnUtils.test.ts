import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { matchTranslations, needsKernsatzEnBuild, sameExceptTimestamp } from "../lib/kernsatz-en-utils.js";

/** Die fünf am 14.12.2026 akzeptierten Kernsätze, die ohne englische
 *  Entsprechung auf main lagen. */
const DRIFT_IDS = ["ERK-1409JRR", "ERK-1INK5UR", "ERK-VAEZQP", "ERK-1VFQ7G5", "ERK-531BB"];

const de = (id: string, kernsatz = `DE ${id}`) => ({ id, kernsatz });
const en = (id: string, text = `EN ${id}`) => ({ id, text });

describe("matchTranslations", () => {
  it("ordnet jedem Kernsatz seine Übersetzung zu", () => {
    const r = matchTranslations([de("A"), de("B")], [en("A"), en("B")]);
    expect(r.missing).toEqual([]);
    expect(r.items).toEqual([
      { id: "A", text: "EN A", translated: true, sourceLang: "de" },
      { id: "B", text: "EN B", translated: true, sourceLang: "de" },
    ]);
  });

  it("meldet Fehlende MIT deutschem Text — sonst muss man nachschlagen", () => {
    const r = matchTranslations([de("A", "Ein deutscher Satz."), de("B")], [en("B")]);
    expect(r.items.map(i => i.id)).toEqual(["B"]);
    expect(r.missing).toEqual([{ id: "A", kernsatz: "Ein deutscher Satz." }]);
  });

  it("folgt der Reihenfolge des Kanons, nicht der Quelle", () => {
    const r = matchTranslations([de("A"), de("B"), de("C")], [en("C"), en("A"), en("B")]);
    expect(r.items.map(i => i.id)).toEqual(["A", "B", "C"]);
  });

  it("ignoriert Übersetzungen ohne veröffentlichten Kernsatz", () => {
    const r = matchTranslations([de("A")], [en("A"), en("VERWAIST")]);
    expect(r.items.map(i => i.id)).toEqual(["A"]);
    expect(r.missing).toEqual([]);
  });

  it("trimmt den Übersetzungstext", () => {
    const r = matchTranslations([de("A")], [{ id: "A", text: "  EN A  " }]);
    expect(r.items[0].text).toBe("EN A");
  });

  it("verträgt einen Kernsatz ohne Text", () => {
    const r = matchTranslations([{ id: "A" }], []);
    expect(r.missing).toEqual([{ id: "A", kernsatz: "" }]);
  });

  it("kommt mit leeren Eingaben klar", () => {
    expect(matchTranslations([], [])).toEqual({ items: [], missing: [] });
  });
});

const covered = (id: string, text = `EN ${id} — lang genug für den Lesertest.`) =>
  ({ id, text, translated: true as const });

describe("needsKernsatzEnBuild", () => {
  it("baut nicht, wenn jede veröffentlichte ID gedeckt ist und die deutsche Datei steht", () => {
    const plan = needsKernsatzEnBuild({
      germanIds: ["A", "B"],
      englishItems: [covered("A"), covered("B")],
      germanFileChanged: false,
    });
    expect(plan).toEqual({ needed: false, missingIds: [] });
  });

  it("baut, wenn der Lauf die deutsche Datei geändert hat, auch ohne fehlende ID", () => {
    const plan = needsKernsatzEnBuild({
      germanIds: ["A"],
      englishItems: [covered("A")],
      germanFileChanged: true,
    });
    expect(plan.needed).toBe(true);
    expect(plan.missingIds).toEqual([]);
  });

  it("baut bei changed=false, sobald eine veröffentlichte ID fehlt", () => {
    const plan = needsKernsatzEnBuild({
      germanIds: ["A", "B"],
      englishItems: [covered("B")],
      germanFileChanged: false,
    });
    expect(plan).toEqual({ needed: true, missingIds: ["A"] });
  });

  it("zählt kurze oder unmarkierte Einträge als fehlend", () => {
    const plan = needsKernsatzEnBuild({
      germanIds: ["A", "B", "C"],
      englishItems: [
        { id: "A", text: "zu kurz", translated: true },
        { id: "B", text: "Dieser Satz ist lang genug, aber nicht als Übersetzung markiert." },
        covered("C"),
      ],
      germanFileChanged: false,
    });
    expect(plan.missingIds).toEqual(["A", "B"]);
  });

  it("folgt der Reihenfolge des deutschen Kanons", () => {
    const plan = needsKernsatzEnBuild({
      germanIds: ["C", "A", "B"],
      englishItems: [],
      germanFileChanged: false,
    });
    expect(plan.missingIds).toEqual(["C", "A", "B"]);
  });

  it("würde die fünf Kernsätze vom 14.12. melden, sobald sie in der englischen Datei fehlen", () => {
    const root = path.resolve(__dirname, "../..");
    const german = JSON.parse(fs.readFileSync(path.join(root, "client/public/resonanzen-erkenntnisse.json"), "utf8")) as {
      erkenntnisse: Array<{ id: string }>;
    };
    const english = JSON.parse(fs.readFileSync(path.join(root, "client/public/resonanzen-erkenntnisse-en.json"), "utf8")) as {
      items: Array<{ id: string; text: string; translated: boolean }>;
    };
    const germanIds = german.erkenntnisse.map(entry => entry.id);
    for (const id of DRIFT_IDS) expect(germanIds, id).toContain(id);

    const present = needsKernsatzEnBuild({
      germanIds,
      englishItems: english.items,
      germanFileChanged: false,
    });
    expect(present).toEqual({ needed: false, missingIds: [] });

    const drop = new Set(DRIFT_IDS);
    const stale = needsKernsatzEnBuild({
      germanIds,
      englishItems: english.items.filter(item => !drop.has(item.id)),
      germanFileChanged: false,
    });
    expect(stale.needed).toBe(true);
    expect(stale.missingIds).toEqual(DRIFT_IDS);
  });

  it("--plan schreibt die öffentliche Datei nicht und meldet den aktuellen Stand", () => {
    const root = path.resolve(__dirname, "../..");
    const enPath = path.join(root, "client/public/resonanzen-erkenntnisse-en.json");
    const before = fs.readFileSync(enPath);
    const output = path.join(os.tmpdir(), `kernsatz-en-plan-${process.pid}.txt`);
    const env = { ...process.env, GITHUB_OUTPUT: output };
    delete env.GITHUB_STEP_SUMMARY;
    const result = spawnSync("pnpm", ["exec", "tsx", "scripts/build-kernsatz-en.ts", "--plan"], {
      cwd: root,
      encoding: "utf8",
      env,
    });
    expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(fs.readFileSync(enPath)).toEqual(before);
    const written = fs.readFileSync(output, "utf8");
    fs.unlinkSync(output);
    expect(written).toContain("run=false\n");
    expect(written).toContain("missing=0\n");
    expect(result.stdout).toContain("plan run=false missing=0 germanChanged=false");
  });
});

describe("Bau mit einer fehlenden Übersetzung", () => {
  /** Das echte Script in einem Verzeichnis mit einem übersetzten und einem offenen Kernsatz. */
  function baue(...args: string[]) {
    const root = path.resolve(__dirname, "../..");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kernsatz-en-"));
    const schreibe = (rel: string, inhalt: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), inhalt);
    };
    for (const rel of ["scripts/build-kernsatz-en.ts", "scripts/lib/kernsatz-en-utils.ts"]) {
      schreibe(rel, fs.readFileSync(path.join(root, rel), "utf8"));
    }
    schreibe("package.json", JSON.stringify({ type: "module" }));
    schreibe("client/public/resonanzen-erkenntnisse.json", JSON.stringify({ erkenntnisse: [de("A"), de("B")] }));
    schreibe("content/i18n/kernsaetze.en.json", JSON.stringify({ items: [en("A")] }));
    const output = path.join(dir, "output.txt");
    const env = { ...process.env, GITHUB_OUTPUT: output };
    delete env.GITHUB_STEP_SUMMARY;
    const result = spawnSync("pnpm", ["exec", "tsx", path.join(dir, "scripts/build-kernsatz-en.ts"), ...args], {
      cwd: root, encoding: "utf8", env,
    });
    const datei = path.join(dir, "client/public/resonanzen-erkenntnisse-en.json");
    const ids = fs.existsSync(datei)
      ? (JSON.parse(fs.readFileSync(datei, "utf8")) as { items: Array<{ id: string }> }).items.map(i => i.id)
      : null;
    const outputs = fs.readFileSync(output, "utf8");
    fs.rmSync(dir, { recursive: true });
    return { status: result.status, stderr: result.stderr, ids, outputs };
  }

  it("meldend: schreibt die vorhandenen, nennt die offene und bricht nicht ab", () => {
    const r = baue("--report-only");
    expect(r.status, r.stderr).toBe(0);
    expect(r.ids).toEqual(["A"]);
    expect(r.outputs).toContain("open=1\n");
    expect(r.stderr).toContain("DE: DE B");
  });

  it("streng: bricht ab und schreibt nichts", () => {
    const r = baue();
    expect(r.status).toBe(1);
    expect(r.ids).toBeNull();
  });
});

describe("sameExceptTimestamp", () => {
  const payload = (ts: string, n: number) =>
    JSON.stringify({ generatedAt: ts, kind: "translation", items: Array(n).fill({ id: "A" }) });

  it("wertet einen reinen Zeitstempel-Unterschied als unverändert", () => {
    expect(sameExceptTimestamp(payload("2026-01-01", 1), payload("2026-12-31", 1))).toBe(true);
  });
  it("erkennt eine inhaltliche Änderung", () => {
    expect(sameExceptTimestamp(payload("2026-01-01", 1), payload("2026-01-01", 2))).toBe(false);
  });
  it("fällt bei kaputtem JSON auf Textvergleich zurück", () => {
    expect(sameExceptTimestamp("{kaputt", "{kaputt")).toBe(true);
    expect(sameExceptTimestamp("{kaputt", "{anders")).toBe(false);
  });
});
