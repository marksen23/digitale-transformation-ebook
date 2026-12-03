/**
 * Baut die englischen Kernsatz-Übersetzungen aus content/i18n/kernsaetze.en.json.
 * Kein Laufzeit-Aufruf von /api/translate. Die Datei ist eine Übersetzung,
 * nicht die Stimme des Werks.
 *
 * Zwei Modi:
 *   (Default)       streng — fehlt eine Übersetzung, Exit 1 und NICHTS wird
 *                   geschrieben. Für lokale Läufe und harte Gates.
 *   --report-only   meldend — schreibt, was vorhanden ist, listet die fehlenden
 *                   mit deutschem Kernsatz auf und endet mit 0. Für
 *                   validate-corpus.yml: ein frisch veröffentlichter Kernsatz
 *                   ohne Übersetzung darf die Korpus-Automatik (Tages-Snapshot,
 *                   Live-Append-Rebuild) nicht blockieren — sichtbar werden
 *                   muss er trotzdem, und genau das war bis 2026-12-02 nicht
 *                   der Fall: das Script lief nirgends, der Rückstand wuchs
 *                   unbemerkt auf 15 Kernsätze.
 */
import fs from "node:fs";
import path from "node:path";
import { matchTranslations, sameExceptTimestamp } from "./lib/kernsatz-en-utils.js";

const REPORT_ONLY = process.argv.includes("--report-only");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const sourcePath = path.join(root, "content/i18n/kernsaetze.en.json");
const germanPath = path.join(root, "client/public/resonanzen-erkenntnisse.json");
const outPath = path.join(root, "client/public/resonanzen-erkenntnisse-en.json");

interface GermanFile { erkenntnisse?: Array<{ id: string; kernsatz: string }> }
interface SourceFile { items?: Array<{ id: string; text: string }> }

const german = JSON.parse(fs.readFileSync(germanPath, "utf8")) as GermanFile;
const source = JSON.parse(fs.readFileSync(sourcePath, "utf8")) as SourceFile;
const { items, missing } = matchTranslations(german.erkenntnisse ?? [], source.items ?? []);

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
