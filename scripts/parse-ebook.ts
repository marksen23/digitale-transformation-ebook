#!/usr/bin/env tsx
/**
 * Erzeugt client/public/ebook_structured.json aus client/public/ebook_content.md.
 * Logik: scripts/lib/ebook-structure.ts (dort auch die Struktur-Prüfung).
 *
 *   pnpm build:ebook          # schreiben
 *   pnpm build:ebook --check  # nur prüfen: committed JSON == frisch erzeugt?
 *
 * Bricht mit Exit 1 ab, wenn verifyBookStructure() Befunde meldet — lieber ein
 * roter Build als ein Reader mit vertauschten Reflexionen.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildStructuredEbook, verifyBookStructure } from "./lib/ebook-structure.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "client/public/ebook_content.md");
const OUT = path.join(ROOT, "client/public/ebook_structured.json");

const raw = fs.readFileSync(SRC, "utf-8");
const data = buildStructuredEbook(raw);

const problems = verifyBookStructure(data.chapters, raw);
if (problems.length) {
  console.error("[parse-ebook] Struktur-Befunde:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

const json = JSON.stringify(data, null, 2);
if (process.argv.includes("--check")) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf-8") : "";
  if (current !== json) {
    console.error("[parse-ebook] ebook_structured.json ist nicht aktuell — 'pnpm build:ebook' ausführen.");
    process.exit(1);
  }
  console.log("[parse-ebook] ebook_structured.json ist aktuell (" + data.chapters.length + " Kapitel).");
} else {
  fs.writeFileSync(OUT, json, "utf-8");
  console.log("[parse-ebook] " + data.chapters.length + " Kapitel → " + path.relative(ROOT, OUT));
  console.log("[parse-ebook] " + data.chapters.map(c => c.id).join(", "));
}
