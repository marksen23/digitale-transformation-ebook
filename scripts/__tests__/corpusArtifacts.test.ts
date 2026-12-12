/**
 * Wächter: jedes Artefakt, das die Build-Skripte nach `client/public/`
 * schreiben, muss der Commit-Step von `validate-corpus.yml` auch adden.
 *
 * Anlass: `concept-gravitation.json` (Phase A) und `concept-ripeness.json`
 * (Phase B) fallen BEIDE nicht unter den Glob `client/public/resonanzen-*.json`,
 * mit dem der Step die meisten Artefakte einsammelt. Ein Artefakt, das der
 * Build rechnet und niemand committet, ist im Rebuild da und live nicht —
 * und nichts schlägt dabei fehl. Dieselbe Klasse Fehler wie Fallstrick #14,
 * #16, #18 und #19: die Regel existiert, aber die Stelle, die sie erfüllen
 * soll, erfährt sie nicht.
 *
 * **Die Voreinstellung ist „muss committet werden".** Ein erster Entwurf
 * dieses Tests sammelte nur Konstanten, die wörtlich als `writeFileSync(X, …)`
 * auftauchen — und übersah damit beide Skripte, die anders schreiben:
 * `build-search-index.ts` schreibt über einen Parameter (`writeFileSync(outFile)`),
 * `build-werk-pdf.ts` baut seinen Pfad aus `OUT_DIR` statt aus `ROOT`. Ein
 * Wächter, dessen unerkannte Fälle stillschweigend durchgehen, ist genau der
 * Fehler, den er verhindern soll. Deshalb gilt jetzt: JEDER `client/public/`-
 * Pfad in einem Build-Skript muss in der add-Liste stehen — es sei denn, er
 * steht unten in `READ_ONLY` und sagt, warum er nur gelesen wird.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const WORKFLOW = path.join(ROOT, ".github/workflows/validate-corpus.yml");

/** Pfade, die Build-Skripte nur LESEN. Jeder Eintrag trägt seinen Grund; wer
 *  hier etwas hinzufügt, trifft eine Entscheidung, statt eine Lücke zu
 *  erben. */
const READ_ONLY: Record<string, string> = {
  "client/public/concept-nodes.json": "vom Server geschrieben (propose-concept), Build liest nur",
  "client/public/concept-edges.json": "vom Server geschrieben (promote-edge), Build liest nur",
  "client/public/ebook_structured.json": "von build:ebook erzeugt, hier nur Quelle",
  "client/public/ebook_content.md": "Werktext, Quelle",
  "client/public/resonanzen-erkenntnisse.json": "kuratiert/Server, Build liest nur",
};

/** Jeder `client/public/`-Pfad, den ein Build-Skript nennt — aus
 *  `path.join(ROOT, "…")` und aus `path.join(<KONSTANTE>, "…")`, eine Ebene
 *  Umweg aufgelöst (`OUT_DIR` in `build-werk-pdf.ts`). */
function referencedPaths(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const dir = path.join(ROOT, "scripts");
  for (const file of fs.readdirSync(dir).filter(f => /^build-.*\.ts$/.test(f))) {
    const src = fs.readFileSync(path.join(dir, file), "utf-8");
    const bases = new Map<string, string>([["ROOT", ""]]);
    // Erst die Zwischen-Konstanten (OUT_DIR = path.join(ROOT, "client/public/exports")).
    for (const m of src.matchAll(/const\s+([A-Z][A-Z0-9_]*)\s*=\s*path\.join\(\s*ROOT\s*,\s*["']([^"']+)["']\s*\)/g)) {
      bases.set(m[1], m[2]);
    }
    const add = (rel: string) => {
      const clean = rel.replace(/\\/g, "/");
      if (!clean.startsWith("client/public/")) return;
      // Verzeichnis-Konstanten (OUT_DIR) sind keine Artefakte.
      if (!/\.[a-z0-9]+$/.test(clean)) return;
      out.set(clean, [...new Set([...(out.get(clean) ?? []), file])]);
    };
    for (const m of src.matchAll(/path\.join\(\s*([A-Z][A-Z0-9_]*)\s*,\s*["']([^"']+)["']/g)) {
      const base = bases.get(m[1]);
      if (base === undefined) continue;          // unbekannte Basis: siehe Test unten
      add(base ? `${base}/${m[2]}` : m[2]);
    }
  }
  return out;
}

/** Die Pfade, die der Commit-Step addet: die ausdrückliche Liste plus den
 *  Glob `client/public/resonanzen-*.json`. */
function addedPaths(): { explicit: Set<string>; glob: RegExp } {
  const wf = fs.readFileSync(WORKFLOW, "utf-8");
  const explicit = new Set(
    Array.from(wf.matchAll(/^\s*(client\/public\/[^\s\\]+)\s*\\?$/gm)).map(m => m[1]));
  expect(/git add -f client\/public\/resonanzen-\*\.json/.test(wf),
    "der Glob auf resonanzen-*.json fehlt im Commit-Step").toBe(true);
  return { explicit, glob: /^client\/public\/resonanzen-[^/]*\.json$/ };
}

describe("Korpus-Artefakte landen im Commit", () => {
  it("findet überhaupt Artefakte — sonst prüft der Test nichts", () => {
    const refs = referencedPaths();
    expect(refs.size).toBeGreaterThan(15);
    // Vier Belege, je eine andere Schreibweise im Skript:
    expect([...refs.keys()]).toContain("client/public/resonanzen-index.json");   // Glob
    expect([...refs.keys()]).toContain("client/public/concept-gravitation.json"); // nur Liste
    expect([...refs.keys()]).toContain("client/public/concepts-embeddings.json"); // via Parameter
    expect([...refs.keys()]).toContain("client/public/exports/resonanzvernunft.pdf"); // via OUT_DIR
  });

  it("addet jeden Pfad, der nicht ausdrücklich als nur-gelesen erklärt ist", () => {
    const { explicit, glob } = addedPaths();
    const missing: string[] = [];
    for (const [rel, files] of referencedPaths()) {
      if (rel in READ_ONLY) continue;
      if (explicit.has(rel) || glob.test(rel)) continue;
      missing.push(`${rel} (in ${files.join(", ")})`);
    }
    expect(missing, "Build-Artefakte ohne git add — im Rebuild da, live nicht. "
      + "Entweder in die add-Liste von validate-corpus.yml, oder mit Grund "
      + "in READ_ONLY dieses Tests").toEqual([]);
  });

  it("hält READ_ONLY ehrlich: nichts darin wird tatsächlich geschrieben", () => {
    const dir = path.join(ROOT, "scripts");
    const written = new Set<string>();
    for (const file of fs.readdirSync(dir).filter(f => /^build-.*\.ts$/.test(f))) {
      const src = fs.readFileSync(path.join(dir, file), "utf-8");
      for (const m of src.matchAll(/writeFileSync\(\s*([A-Z][A-Z0-9_]*)/g)) {
        // Faul (`*?`), nicht gierig: `[^)]*` würde den Pfad selbst
        // verschlucken und das erste Anführungszeichen auf das SCHLIESSENDE
        // legen — die Fundstelle wäre dann der Dateitext danach. Genau daran
        // ging dieser Test zuerst still durch.
        const d = new RegExp(`const\\s+${m[1]}\\s*=\\s*path\\.join\\([^)]*?["']([^"'\\n]+)["']\\s*\\)`).exec(src);
        if (d) written.add(d[1].replace(/\\/g, "/"));
      }
    }
    for (const rel of Object.keys(READ_ONLY)) {
      expect(written.has(rel), `${rel} steht in READ_ONLY, wird aber geschrieben`).toBe(false);
    }
  });

  it("addet die Phase-A/B-Artefakte ausdrücklich, weil kein Glob sie fängt", () => {
    const { explicit, glob } = addedPaths();
    for (const rel of ["client/public/concept-gravitation.json",
                       "client/public/concept-ripeness.json"]) {
      expect(glob.test(rel), `${rel} fällt unerwartet unter den Glob`).toBe(false);
      expect(explicit, `${rel} fehlt in der add-Liste`).toContain(rel);
    }
  });
});
