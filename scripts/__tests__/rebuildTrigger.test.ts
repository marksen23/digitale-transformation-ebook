import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

/**
 * Der Trigger des Korpus-Rebuilds muss alles kennen, was der Rebuild
 * AUSFÜHRT — sonst ändert jemand geteilte Build-Logik und es läuft nichts.
 *
 * Das war am 12.12.2026 der Fall: von 12 ausgeführten Skripten standen 7 in
 * der `paths`-Liste, von 9 importierten Modulen unter scripts/lib genau eines.
 * Vier Commits änderten Build-Logik und lösten null Läufe aus; einer davon
 * (PR #151, ebook-structure.ts) ist der Grund, warum CLAUDE.md #17 einen
 * manuellen `workflow_dispatch` vorschreibt.
 *
 * Eine Namensliste hinkt dem Workflow immer nach. Dieser Test prüft nicht die
 * Liste, sondern die Deckung — und schlägt fehl, sobald der Rebuild etwas
 * ausführt, das ihn nicht auslöst.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WF = path.join(ROOT, ".github/workflows/validate-corpus.yml");

/** GitHubs Pfad-Filter als Regex. `*` bleibt in einem Segment, `**` greift
 *  über Segmente hinweg — mehr Syntax braucht diese Datei nicht. */
function globToRegExp(glob: string): RegExp {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  const body = esc.replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*");
  return new RegExp(`^${body}$`);
}

function triggerPaths(): string[] {
  const doc = YAML.parse(fs.readFileSync(WF, "utf-8")) as Record<string, unknown>;
  // `on:` ist in YAML 1.1 ein Boolean — je nach Parser steht der Block unter
  // `true` oder unter "on". Beide Fälle, damit der Test nicht an der
  // Parser-Version hängt.
  const on = (doc["on"] ?? doc[String(true)] ?? doc[true as unknown as string]) as
    { push?: { paths?: string[] } } | undefined;
  const paths = on?.push?.paths;
  expect(Array.isArray(paths), "push.paths im Workflow nicht gefunden").toBe(true);
  return paths!;
}

function covered(file: string, patterns: RegExp[]): boolean {
  return patterns.some(re => re.test(file));
}

/** Alle Skripte, die der Workflow in einem `run:` startet. */
function executedScripts(): string[] {
  const txt = fs.readFileSync(WF, "utf-8");
  const found = new Set<string>();
  for (const m of txt.matchAll(/(?:pnpm tsx|npx tsx|node)\s+(scripts\/[\w./-]+)/g)) found.add(m[1]);
  // pnpm-Aliase (pnpm verify:x) über package.json auflösen.
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf-8")) as
    { scripts: Record<string, string> };
  for (const m of txt.matchAll(/pnpm ([\w:-]+)/g)) {
    const cmd = pkg.scripts[m[1]];
    if (!cmd) continue;
    for (const s of cmd.matchAll(/(scripts\/[\w./-]+)/g)) found.add(s[1]);
  }
  return Array.from(found).sort();
}

/** Module unter scripts/lib bzw. shared, die diese Skripte importieren. */
function importedModules(scripts: string[]): string[] {
  const found = new Set<string>();
  for (const s of scripts) {
    const abs = path.join(ROOT, s);
    if (!fs.existsSync(abs)) continue;
    const txt = fs.readFileSync(abs, "utf-8");
    for (const m of txt.matchAll(/from "\.\/lib\/([\w.-]+)\.js"/g)) found.add(`scripts/lib/${m[1]}.ts`);
    for (const m of txt.matchAll(/from "\.\.\/shared\/([\w.-]+)\.js"/g)) found.add(`shared/${m[1]}.ts`);
  }
  return Array.from(found).sort();
}

describe("validate-corpus: der Trigger kennt, was der Rebuild ausführt", () => {
  const patterns = triggerPaths().map(globToRegExp);
  const scripts = executedScripts();

  it("findet überhaupt die ausgeführten Skripte (sonst prüft der Test nichts)", () => {
    expect(scripts.length).toBeGreaterThanOrEqual(10);
    expect(scripts).toContain("scripts/build-resonanzen-index.ts");
    expect(scripts).toContain("scripts/verify-concept-gravitation.ts");
  });

  it("jedes ausgeführte Skript löst den Rebuild aus", () => {
    const fehlend = scripts.filter(s => fs.existsSync(path.join(ROOT, s)) && !covered(s, patterns));
    expect(fehlend, `nicht im Trigger: ${fehlend.join(", ")}`).toEqual([]);
  });

  it("jedes geteilte Modul, das sie importieren, löst ihn ebenfalls aus", () => {
    const mods = importedModules(scripts);
    expect(mods.length).toBeGreaterThanOrEqual(8);
    const fehlend = mods.filter(m => fs.existsSync(path.join(ROOT, m)) && !covered(m, patterns));
    expect(fehlend, `nicht im Trigger: ${fehlend.join(", ")}`).toEqual([]);
  });

  it("die gelesene Werk-Struktur löst ihn aus — sonst bleibt werk-chunks alt", () => {
    // build-werk-chunks.ts liest client/public/ebook_structured.json und
    // schreibt sie nie. Fehlte der Pfad, blieben die RAG-Chunks nach einer
    // Änderung des Werktexts stehen, bis jemand von Hand dispatchte.
    const chunker = fs.readFileSync(path.join(ROOT, "scripts/build-werk-chunks.ts"), "utf-8");
    expect(chunker).toContain('"client/public/ebook_structured.json"');
    expect(covered("client/public/ebook_structured.json", patterns)).toBe(true);
  });

  it("der Korpus selbst bleibt der Haupttrigger", () => {
    expect(covered("content/resonanzen/raw/analyse/x/2026-01-01-ab.md", patterns)).toBe(true);
  });

  it("deckt nicht einfach alles ab — ein Frontend-Commit baut den Korpus nicht neu", () => {
    for (const f of ["client/src/pages/LandkartePage.tsx", "server/routes/ask.ts", "README.md", "tasks/todo.md"]) {
      expect(covered(f, patterns), `${f} sollte den Rebuild NICHT auslösen`).toBe(false);
    }
  });
});

/**
 * Server-Abhängigkeiten des Rebuilds sind eine Entscheidung, kein Zufall.
 *
 * `importedModules` oben sammelt nur `scripts/lib` und `shared`. Ein Import
 * aus `server/` ist dort **unsichtbar**, während der Test „baut den Korpus
 * nicht neu" festhält, dass `server/**` keinen Rebuild auslöst. Eine neue
 * Server-Abhängigkeit entstünde also stillschweigend — dasselbe Muster wie
 * in den Fallstricken #14/#16/#18/#19/#20.
 *
 * Hier stand zuerst die Regel „kein Skript im Rebuild importiert aus
 * server/". Die ist falsch, und zwar nachweislich: drei Build-Skripte
 * importieren `server/lib/embeddingClient.js`, und CLAUDE.md nennt es
 * ausdrücklich als EINZIGE Quelle für Embeddings. Der Test hält deshalb den
 * **gemessenen Stand** fest, statt eine Regel zu behaupten: eine neue
 * Server-Abhängigkeit lässt ihn fehlschlagen und verlangt eine
 * Entscheidung — Trigger-Pfad ergänzen, Logik nach `scripts/lib` ziehen oder
 * hier mit Grund eintragen.
 */
describe("Server-Abhängigkeiten des Rebuilds", () => {
  /**
   * Bekannte und bewusste Server-Importe der Rebuild-Skripte.
   * Grund: `embeddingClient` ist die einzige Stelle, die Gemini-Embeddings
   * holt (Key-Rotation, Billing-Klassifizierung). Ein Rebuild ohne sie gäbe
   * es nicht. Sie steht NICHT in den Trigger-Pfaden, und das ist vertretbar:
   * eine Änderung dort ändert, *wie* eingebettet wird, nicht die Texte —
   * und ohne Textänderung bettet der Reuse (#9) ohnehin nichts neu ein.
   */
  const BEKANNT = [
    "scripts/build-resonanzen-index.ts → ../server/lib/embeddingClient.js",
    "scripts/build-search-index.ts → ../server/lib/embeddingClient.js",
    "scripts/build-werk-chunks.ts → ../server/lib/embeddingClient.js",
  ];

  /** Importe aus `server/` in den Skripten, die der Workflow startet. */
  function serverImporte(scripts: string[]): string[] {
    const treffer: string[] = [];
    for (const rel of scripts) {
      const abs = path.join(ROOT, rel);
      if (!fs.existsSync(abs)) continue;
      const txt = fs.readFileSync(abs, "utf8");
      for (const m of txt.matchAll(/from\s+"((?:\.\.\/)+server\/[\w./-]+)"/g)) {
        treffer.push(`${rel} → ${m[1]}`);
      }
    }
    return treffer.sort();
  }

  it("hat genau die bekannten Server-Importe, keinen neuen", () => {
    expect(
      serverImporte(executedScripts()),
      "Neue Server-Abhängigkeit im Rebuild: entweder Trigger-Pfad ergänzen, " +
        "die reine Logik nach scripts/lib ziehen, oder hier mit Grund eintragen.",
    ).toEqual(BEKANNT);
  });

  it("findet Server-Importe, wo es welche gibt", () => {
    // Gegenprobe gegen ein kaputtes Suchmuster: verify-auto-curate.ts hat so
    // einen Import (es misst den echten Klassifizierer, #19) und läuft genau
    // deshalb NICHT im Rebuild, sondern auf Zuruf.
    const gefunden = serverImporte(["scripts/verify-auto-curate.ts"]);
    expect(gefunden.length).toBeGreaterThan(0);
    expect(gefunden.join("\n")).toContain("server/routes/admin/helpers.js");
    expect(executedScripts()).not.toContain("scripts/verify-auto-curate.ts");
  });
});
