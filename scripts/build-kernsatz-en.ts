/**
 * Baut die englischen Kernsatz-Übersetzungen aus content/i18n/kernsaetze.en.json.
 * Kein Laufzeit-Aufruf von /api/translate. Die Datei ist eine Übersetzung,
 * nicht die Stimme des Werks. Ein Modellschlüssel ändert an diesem Script
 * nichts: fehlende Sätze werden in der Quelldatei ergänzt, nicht generiert.
 *
 * Drei Modi:
 *   (Default)       streng — fehlt eine Übersetzung, Exit 1 und NICHTS wird
 *                   geschrieben. Für lokale Läufe und harte Gates.
 *   --report-only   meldend — schreibt, was vorhanden ist, listet die fehlenden
 *                   mit deutschem Kernsatz auf und endet mit 0. Für
 *                   validate-corpus.yml und regenerate-erkenntnisse.yml: ein frisch veröffentlichter Kernsatz
 *                   ohne Übersetzung darf die Korpus-Automatik (Tages-Snapshot,
 *                   Live-Append-Rebuild) nicht blockieren — sichtbar werden
 *                   muss er trotzdem, und genau das war bis 2026-12-02 nicht
 *                   der Fall: das Script lief nirgends, der Rückstand wuchs
 *                   unbemerkt auf 15 Kernsätze.
 *   --plan          entscheidet nur, ob der strenge Lauf nötig ist, und
 *                   schreibt nichts. Exit 0. Für regenerate-erkenntnisse.yml:
 *                   der Erzeugungslauf meldet changed=false, sobald er selbst
 *                   nichts destilliert hat — auch dann, wenn die öffentliche
 *                   englische Datei dem schon committeten deutschen Kanon
 *                   hinterherhinkt. Genau dieser Rückstand hat am 14.12.2026
 *                   fünf Kernsätze ohne Übersetzung auf main gelassen.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { matchTranslations, needsKernsatzEnBuild, sameExceptTimestamp, type EnglishCoverageItem } from "./lib/kernsatz-en-utils.js";

const REPORT_ONLY = process.argv.includes("--report-only");
const PLAN = process.argv.includes("--plan");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const sourcePath = path.join(root, "content/i18n/kernsaetze.en.json");
const germanPath = path.join(root, "client/public/resonanzen-erkenntnisse.json");
const outPath = path.join(root, "client/public/resonanzen-erkenntnisse-en.json");

interface GermanFile { erkenntnisse?: Array<{ id: string; kernsatz: string }> }
interface SourceFile { items?: Array<{ id: string; text: string }> }
interface EnglishFile { items?: EnglishCoverageItem[] }

function germanErkenntnisseChanged(): boolean {
  try {
    const out = execFileSync(
      "git",
      ["diff", "HEAD", "--name-only", "--", "client/public/resonanzen-erkenntnisse.json"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

function writeOutput(key: string, value: string): void {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  fs.appendFileSync(file, `${key}=${value}\n`);
}

if (PLAN) {
  const german = JSON.parse(fs.readFileSync(germanPath, "utf8")) as GermanFile;
  const english: EnglishFile = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, "utf8")) as EnglishFile
    : { items: [] };
  const germanChanged = germanErkenntnisseChanged();
  const plan = needsKernsatzEnBuild({
    germanIds: (german.erkenntnisse ?? []).map(entry => entry.id),
    englishItems: english.items ?? [],
    germanFileChanged: germanChanged,
  });
  writeOutput("run", plan.needed ? "true" : "false");
  writeOutput("missing", String(plan.missingIds.length));
  console.log(`[kernsatz-en] plan run=${plan.needed} missing=${plan.missingIds.length} germanChanged=${germanChanged}`);
  for (const id of plan.missingIds) console.log(`  ${id}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = plan.missingIds.length
      ? `\n\n${plan.missingIds.map(id => `- \`${id}\``).join("\n")}`
      : "";
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Englische Kernsätze\n\nBau nötig: ${plan.needed ? "ja" : "nein"}, fehlend: ${plan.missingIds.length}${lines}\n`,
    );
  }
  process.exit(0);
}

const german = JSON.parse(fs.readFileSync(germanPath, "utf8")) as GermanFile;
const source = JSON.parse(fs.readFileSync(sourcePath, "utf8")) as SourceFile;
const { items, missing } = matchTranslations(german.erkenntnisse ?? [], source.items ?? []);
writeOutput("open", String(missing.length));

if (missing.length) {
  // Direkt verwertbar: ID + deutscher Kernsatz, damit die Übersetzung ohne
  // Nachschlagen geschrieben werden kann. Ergänzt wird in
  // content/i18n/kernsaetze.en.json unter `items` als { id, text }.
  console.error(`[kernsatz-en] ${missing.length} Kernsatz/Kernsätze ohne englische Übersetzung:`);
  for (const m of missing) {
    console.error(`  ${m.id}`);
    console.error(`    DE: ${m.kernsatz}`);
  }
  if (!REPORT_ONLY) process.exit(1);
  // GitHub-Annotation, damit der Rückstand im Actions-Lauf sichtbar ist.
  if (process.env.GITHUB_ACTIONS) {
    console.log(`::warning title=Kernsatz-Übersetzungen fehlen::${missing.length} veröffentlichte Kernsätze haben keine englische Entsprechung in content/i18n/kernsaetze.en.json (${missing.map(m => m.id).join(", ")})`);
  }
}

const payload = {
  generatedAt: new Date().toISOString(),
  kind: "translation",
  sourceLang: "de",
  note: "Englische Übersetzungen der Kernsätze. Nicht die Stimme des Werks.",
  items,
};
// Nur schreiben, wenn sich inhaltlich etwas geändert hat — der Zeitstempel
// allein zählt nicht. Sonst erzeugte jeder Korpus-Lauf einen leeren Diff und
// damit einen Commit. Muster wie bei check-concept-graph.ts.
const serialized = JSON.stringify(payload, null, 2) + "\n";
const unchanged = fs.existsSync(outPath)
  && sameExceptTimestamp(fs.readFileSync(outPath, "utf8"), serialized);
if (unchanged) {
  console.log("[kernsatz-en] unverändert — nicht neu geschrieben");
} else {
  fs.writeFileSync(outPath, serialized);
}
console.log(`[kernsatz-en] ${items.length} Übersetzungen${missing.length ? `, ${missing.length} fehlen` : ""}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `### Kernsatz-Übersetzungen\n\n${items.length} übersetzt, **${missing.length} offen**` + (missing.length ? `:\n\n${missing.map(m => `- \`${m.id}\` — ${m.kernsatz.slice(0, 120)}…`).join("\n")}\n` : "\n"));
}
