/**
 * spec.ts — lädt die versionierten Spezifikationen und Prompt-Vorlagen des
 * Metawerks aus prompts/metawerk/. Eine Quelle für beide Dienste.
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

export interface WerkAnkerSpec { chunk: string; zitat: string }

export interface SpannungBewegungSpec { id: string; titel: string; woerter: string[] }

export interface SpannungSpec {
  id: string;
  nummer: number;
  titel: string;
  wortlaut: string;
  schluesselwoerter: string[];
  /** Charakteristische Bewegungen; wenn gesetzt, prüft der Schutzwall diese statt nur der flachen Schlüsselwörter. */
  bewegungen?: SpannungBewegungSpec[];
  begriffe: string[];
  werkAnker: WerkAnkerSpec[];
}

export interface SpannungenSpec { version: number; spannungen: SpannungSpec[] }

export interface PromptTemplate { version: number; dienst: string; system: string; user: string }

export interface MetawerkSpec {
  formprinzipienVersion: number;
  /** Der in die Prompts eingebettete Teil der Formprinzipien. */
  formprinzipienText: string;
  spannungen: SpannungenSpec;
  prompts: { resonanzstelle: PromptTemplate; werkfortschreibung: PromptTemplate };
}

export function splitFrontmatter(md: string): { fm: Record<string, unknown>; body: string } {
  const s = md.replace(/\r\n?/g, "\n");
  const m = s.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { fm: {}, body: s };
  return { fm: (parseYaml(m[1]) ?? {}) as Record<string, unknown>, body: m[2] };
}

/** Holt den Inhalt eines `## Titel`-Abschnitts (bis zum nächsten `## `). */
export function section(body: string, title: string): string {
  const lines = body.split("\n");
  const start = lines.findIndex(l => l.trim() === `## ${title}`);
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(l => /^## /.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

export function parseFormprinzipien(md: string): { version: number; text: string } {
  const { fm, body } = splitFrontmatter(md);
  const parts = ["Prinzipien", "Weitere Festlegungen", "Schreibregeln für die Maschine (abgeleitet, im Prompt eingebettet)"]
    .map(t => section(body, t))
    .filter(Boolean);
  return { version: Number(fm.version), text: parts.join("\n\n") };
}

export function parsePromptTemplate(md: string): PromptTemplate {
  const { fm, body } = splitFrontmatter(md);
  return { version: Number(fm.version), dienst: String(fm.dienst), system: section(body, "SYSTEM"), user: section(body, "USER") };
}

export function loadSpec(root: string): MetawerkSpec {
  const dir = path.join(root, "prompts/metawerk");
  const fp = parseFormprinzipien(fs.readFileSync(path.join(dir, "formprinzipien.md"), "utf8"));
  const sp = JSON.parse(fs.readFileSync(path.join(dir, "spannungen.json"), "utf8")) as SpannungenSpec;
  return {
    formprinzipienVersion: fp.version,
    formprinzipienText: fp.text,
    spannungen: sp,
    prompts: {
      resonanzstelle: parsePromptTemplate(fs.readFileSync(path.join(dir, "resonanzstelle.md"), "utf8")),
      werkfortschreibung: parsePromptTemplate(fs.readFileSync(path.join(dir, "werkfortschreibung.md"), "utf8")),
    },
  };
}

export function keywordsFor(spec: SpannungenSpec, ids: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const id of ids) {
    const s = spec.spannungen.find(x => x.id === id);
    if (s) out[id] = s.schluesselwoerter;
  }
  return out;
}

/** Bewegungsfamilien der deklarierten Spannungen (leer, wo keine hinterlegt sind). */
export function bewegungenFor(spec: SpannungenSpec, ids: string[]): Record<string, SpannungBewegungSpec[]> {
  const out: Record<string, SpannungBewegungSpec[]> = {};
  for (const id of ids) {
    const s = spec.spannungen.find(x => x.id === id);
    if (s?.bewegungen?.length) out[id] = s.bewegungen;
  }
  return out;
}

/** Spannungs-Anker (Begriffe + Werkstellen) als Anker-Strings. */
export function spannungAnker(s: SpannungSpec): string[] {
  return [...s.begriffe.map(b => `begriff:${b}`), ...s.werkAnker.map(w => `werk:${w.chunk}`)];
}
