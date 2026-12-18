/**
 * store.ts — Apparat-Dateien lesen. Schreibt nichts: M1 prüft, es erzeugt nicht.
 */
import fs from "node:fs";
import path from "node:path";
import { section, splitFrontmatter } from "../lib/spec.js";
import { ROOT } from "../lib/store.js";
import type { Problem } from "../lib/schema.js";
import {
  apparatKindForRel,
  parseArgument,
  parseBefund,
  parseDefinition,
  parseEinwand,
  parseErwiderung,
  parseOffen,
  parseQuelle,
  parseThese,
  type ApparatDatei,
  type ApparatKind,
  type ApparatRecord,
} from "./schema.js";

export function apparatVerzeichnis(root = ROOT): string {
  return path.join(root, "content/metawerk/apparat");
}

export interface ApparatBestand {
  dateien: ApparatDatei[];
  probleme: Problem[];
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".gitkeep") continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out.sort();
}

function relVon(dir: string, file: string): string {
  return path.relative(dir, file).split(path.sep).join("/");
}

function datei(
  file: string,
  rel: string,
  text: string,
  rec: ApparatRecord,
  fm: Record<string, unknown>
): ApparatDatei {
  return { file, rel, text, rec, fm };
}

function lesen(
  kind: ApparatKind,
  file: string,
  rel: string,
  text: string
): ApparatDatei {
  if (kind === "befund") {
    const { rec, fm } = parseBefund(text);
    return datei(file, rel, text, rec, fm);
  }
  const { fm } = splitFrontmatter(text);
  switch (kind) {
    case "these":
      return datei(file, rel, text, parseThese(text), fm);
    case "definition":
      return datei(file, rel, text, parseDefinition(text), fm);
    case "argument":
      return datei(file, rel, text, parseArgument(text), fm);
    case "quelle":
      return datei(file, rel, text, parseQuelle(text), fm);
    case "einwand":
      return datei(file, rel, text, parseEinwand(text), fm);
    case "erwiderung":
      return datei(file, rel, text, parseErwiderung(text), fm);
    case "offen":
      return datei(file, rel, text, parseOffen(text), fm);
  }
}

/** Liest einen Apparat-Ordner. Fehlender Ordner ist ein leerer Bestand, kein Fehler. */
export function loadApparat(dir = apparatVerzeichnis()): ApparatBestand {
  const probleme: Problem[] = [];
  const dateien: ApparatDatei[] = [];
  for (const file of walk(dir)) {
    const rel = relVon(dir, file);
    if (rel === "README.md") continue;
    const kind = apparatKindForRel(rel);
    if (!kind) {
      probleme.push({
        id: rel,
        schwere: "fehler",
        regel: "pfad",
        detail: `unerwartete Datei ${rel}`,
      });
      continue;
    }
    const text = fs.readFileSync(file, "utf8");
    try {
      dateien.push(lesen(kind, file, rel, text));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      probleme.push({
        id: rel,
        schwere: "fehler",
        regel: "schema",
        detail: `nicht lesbar: ${msg}`,
      });
    }
  }
  return { dateien, probleme };
}

export function loadApparatPrinzipien(root = ROOT): {
  version: number;
  text: string;
} {
  const md = fs.readFileSync(
    path.join(root, "prompts/metawerk/apparatprinzipien.md"),
    "utf8"
  );
  const { fm, body } = splitFrontmatter(md);
  return { version: Number(fm.version), text: section(body, "Prinzipien") };
}

export function zaehle(dateien: ApparatDatei[]): Record<ApparatKind, number> {
  const n: Record<ApparatKind, number> = {
    these: 0,
    definition: 0,
    argument: 0,
    quelle: 0,
    einwand: 0,
    erwiderung: 0,
    befund: 0,
    offen: 0,
  };
  for (const d of dateien) n[d.rec.kind] += 1;
  return n;
}
