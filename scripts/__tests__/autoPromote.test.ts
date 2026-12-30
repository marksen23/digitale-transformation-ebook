/**
 * Der Lauf „Reife Kanten erheben": was er meldet und wann er rot wird.
 * Ein grüner Lauf, der nichts tun konnte, wäre der stille Zustand aus
 * CLAUDE.md #14 — deshalb ist „eingeschaltet, aber gesperrt" ein Fehler.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeAutoPromote, type AutoPromoteResponse } from "../lib/auto-promote-utils";

const bereit = { a: "gelassenheit", b: "schweigen", evidence: 3, lift: 7.29, persistence: 14 };
const antwort = (mehr: Partial<AutoPromoteResponse>): AutoPromoteResponse => ({
  mode: "apply", enabled: true, max: 1, blocked: null, generatedAt: "2026-12-28T03:08:15.407Z",
  ripe: 1, candidates: [bereit], selected: [bereit], skipped: [], applied: [], ...mehr,
});

describe("summarizeAutoPromote", () => {
  it("meldet ausgeschaltet, was wartet, und bleibt grün", () => {
    const s = summarizeAutoPromote(antwort({ enabled: false, max: 0, selected: [] }));
    expect(s.exitCode).toBe(0);
    expect(s.notices.join(" ")).toContain("gelassenheit ↔ schweigen");
    expect(s.lines.join("\n")).toContain("ausgeschaltet");
  });

  it("bleibt ausgeschaltet auch bei gesperrter Datei grün und still", () => {
    const s = summarizeAutoPromote(antwort({ enabled: false, max: 0, selected: [], candidates: [], blocked: "älter als 7 Tage" }));
    expect(s).toMatchObject({ exitCode: 0, notices: [], errors: [] });
  });

  it("wird rot, wenn der Automat eingeschaltet ist und nicht erheben darf", () => {
    const s = summarizeAutoPromote(antwort({ selected: [], blocked: "die Datei ist älter als 7 Tage" }));
    expect(s.exitCode).toBe(1);
    expect(s.errors.join(" ")).toContain("älter als 7 Tage");
  });

  it("nennt jede Erhebung und den Weg zurück", () => {
    const s = summarizeAutoPromote(antwort({ applied: [{ a: "gelassenheit", b: "schweigen", ok: true, already: false }] }));
    expect(s.exitCode).toBe(0);
    expect(s.notices).toEqual([expect.stringContaining("Automatisch erhoben: gelassenheit ↔ schweigen")]);
    expect(s.notices[0]).toContain("/admin/health");
  });

  it("wird rot, wenn eine Erhebung scheitert", () => {
    const s = summarizeAutoPromote(antwort({ applied: [{ a: "gelassenheit", b: "schweigen", ok: false, error: "PUT concept-edges: 502" }] }));
    expect(s.exitCode).toBe(1);
    expect(s.errors[0]).toContain("502");
  });

  it("sagt, was auf den nächsten Lauf wartet", () => {
    const zwei = [bereit, { ...bereit, a: "dasein", b: "resonanz" }];
    const s = summarizeAutoPromote(antwort({ ripe: 2, candidates: zwei, applied: [{ a: "gelassenheit", b: "schweigen", ok: true }] }));
    expect(s.lines.join("\n")).toContain("1 weitere reife Verbindung(en) warten");
  });
});

describe("Workflow auto-promote-edges.yml", () => {
  const yml = fs.readFileSync(path.join(process.cwd(), ".github/workflows/auto-promote-edges.yml"), "utf-8");
  const runs = yml.split(/\n\s*- name: /).slice(1).map(b => b.split("\n").filter(l => !l.trim().startsWith("#")).join("\n"));

  it("ruft das Skript auf, das es gibt, und prüft den Token davor", () => {
    const aufruf = runs.findIndex(r => /pnpm tsx (scripts\/[\w-]+\.ts) --apply/.test(r));
    expect(aufruf).toBeGreaterThan(-1);
    const skript = /pnpm tsx (scripts\/[\w-]+\.ts)/.exec(runs[aufruf])![1];
    expect(fs.existsSync(path.join(process.cwd(), skript)), skript).toBe(true);
    const token = runs.findIndex(r => r.includes("TOKEN_CHECK") && r.includes("exit 1"));
    expect(token).toBeGreaterThan(-1);
    expect(token).toBeLessThan(aufruf);
  });

  it("schreibt nicht selbst ins Repo", () => {
    expect(yml).toMatch(/permissions:\s*\n\s*contents: read/);
    expect(runs.join("\n")).not.toMatch(/git push|gh api/);
  });
});
