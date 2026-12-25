/**
 * Jeder `run:`-Block eines Workflows muss syntaktisch gültige Shell sein.
 *
 * Anlass: `metawerk.yml` konnte vom 12.12. bis 25.12.2026 keinen Draft-PR mehr
 * anlegen. In einer Warn-Meldung stand deutsche Typografie — öffnend `„`,
 * schließend aber ein gerades `"`. Das beendete die Bash-Zeichenkette mitten
 * im Satz, die folgende `)` kippte den Parser, und der Schritt starb vor
 * seinem ersten Befehl: `syntax error near unexpected token ')'`.
 *
 * Bitter daran: eingeführt hat die Zeile ausgerechnet der Commit, der
 * Fallstrick #18 beheben sollte — CI soll am Entwurfs-PR laufen wie bei einem
 * Menschen. Gemerkt hat es 13 Tage niemand, weil den Workflow in der Zeit
 * niemand startete; die Erzeugung selbst lief, nur das Abliefern nicht.
 *
 * Eine Zählung gerader Anführungszeichen hätte den Fall NICHT gefunden: ihre
 * Zahl war gerade. Es fängt nur, was die Shell selbst sagt — `bash -n`.
 * GitHub-Ausdrücke `${{ … }}` sind für Bash keine gültige Syntax; sie werden
 * vor dem Lauf ersetzt, hier also durch ein Platzhalterwort.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import YAML from "yaml";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, ".github/workflows");

/** Wie GitHub: Ausdrücke sind vor dem Lauf durch Werte ersetzt. */
function ohneAusdruecke(skript: string): string {
  return skript.replace(/\$\{\{[^}]*\}\}/g, "GHEXPR");
}

function pruefe(skript: string): { ok: boolean; meldung: string } {
  const r = spawnSync("bash", ["-n"], { input: ohneAusdruecke(skript), encoding: "utf8" });
  return { ok: r.status === 0, meldung: (r.stderr || "").trim() };
}

interface Block {
  datei: string;
  job: string;
  schritt: string;
  skript: string;
}

function runBloecke(): Block[] {
  const out: Block[] = [];
  for (const datei of fs.readdirSync(DIR).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))) {
    const doc = YAML.parse(fs.readFileSync(path.join(DIR, datei), "utf8")) as {
      jobs?: Record<string, { steps?: Array<{ name?: string; run?: string; shell?: string }> }>;
    };
    for (const [job, def] of Object.entries(doc.jobs ?? {})) {
      for (const [i, schritt] of (def.steps ?? []).entries()) {
        if (typeof schritt.run !== "string") continue;
        // Nur Shell-Schritte. Andere Sprachen prüft bash nicht sinnvoll.
        if (schritt.shell && !/^(bash|sh)$/.test(schritt.shell)) continue;
        out.push({ datei, job, schritt: schritt.name ?? `Schritt ${i + 1}`, skript: schritt.run });
      }
    }
  }
  return out;
}

describe("Workflows: jeder run-Block ist gültige Shell", () => {
  const bloecke = runBloecke();

  it("findet überhaupt run-Blöcke (sonst prüft der Test nichts)", () => {
    expect(bloecke.length).toBeGreaterThanOrEqual(20);
    expect(bloecke.some((b) => b.datei === "metawerk.yml")).toBe(true);
  });

  it("bash -n nimmt jeden Block an", () => {
    const kaputt = bloecke
      .map((b) => ({ b, r: pruefe(b.skript) }))
      .filter((x) => !x.r.ok)
      .map((x) => `${x.b.datei} · ${x.b.job} · ${x.b.schritt}\n    ${x.r.meldung}`);
    expect(kaputt, `Diese Schritte sterben vor ihrem ersten Befehl:\n  ${kaputt.join("\n  ")}`).toEqual([]);
  });

  it("erkennt den Fall, der ihn ausgelöst hat (sonst ist er wertlos)", () => {
    // Deutsche Typografie mit gerade schließendem Anführungszeichen.
    const echteZeile = [
      'if [ "${HAS_PAT:-false}" = "true" ]; then',
      '  echo "ok"',
      "else",
      '  echo "::warning::sieht aus wie „wartet auf Review"), bis jemand klickt."',
      "fi",
    ].join("\n");
    const r = pruefe(echteZeile);
    expect(r.ok).toBe(false);
    expect(r.meldung).toMatch(/syntax error/);

    // Dieselbe Zeile, typografisch geschlossen: in Ordnung.
    expect(pruefe(echteZeile.replace('Review"),', "Review“),")).ok).toBe(true);
  });
});
