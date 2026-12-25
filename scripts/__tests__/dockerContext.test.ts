/**
 * Der Server darf nur importieren, was im Docker-Build-Kontext liegt.
 *
 * Anlass: `.dockerignore` schließt `scripts` aus, mit dem Kommentar „Nicht
 * Teil von build:frontend / build:server". Der Satz war wahr, als er
 * geschrieben wurde. Am 19.12.2026 begann `server/routes/admin/synthesis.ts`,
 * aus `scripts/lib/` zu importieren — und die Zeile erfuhr es nicht. Seit dem
 * 20.12. scheiterte jeder Image-Build an `Could not resolve`, 15 Läufe lang,
 * ohne dass es jemandem auffiel: `pnpm check` und `pnpm test` sehen die Datei,
 * der Build-Kontext nicht.
 *
 * Geprüft wird die Regel, nicht die Datei: was der Server erreicht, muss im
 * Kontext liegen — wer morgen einen neuen Import zieht, merkt es hier.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

/** Verzeichnisse, die `.dockerignore` als Ganzes ausschließt. */
function ignoredDirs(): string[] {
  const txt = fs.readFileSync(path.join(ROOT, ".dockerignore"), "utf-8");
  const out: string[] = [];
  for (const raw of txt.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) continue;
    if (line.includes("*") || line.includes("/") || line.startsWith(".")) continue;
    if (fs.existsSync(path.join(ROOT, line)) && fs.statSync(path.join(ROOT, line)).isDirectory()) {
      out.push(line);
    }
  }
  return out;
}

/** Folgt relativen Importen ab den Einstiegspunkten des Servers. */
function serverGraph(): string[] {
  const seen = new Set<string>();
  const queue = ["server/index.ts"];
  while (queue.length) {
    const rel = queue.shift()!;
    if (seen.has(rel)) continue;
    seen.add(rel);
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const txt = fs.readFileSync(abs, "utf-8");
    for (const m of txt.matchAll(/from "(\.[^"]+)"/g)) {
      const ziel = path.join(path.dirname(rel), m[1]).replace(/\.js$/, ".ts");
      const norm = ziel.split(path.sep).join("/");
      for (const kandidat of [norm, norm.replace(/\.ts$/, "/index.ts")]) {
        if (fs.existsSync(path.join(ROOT, kandidat))) {
          queue.push(kandidat);
          break;
        }
      }
    }
  }
  seen.delete("server/index.ts");
  return Array.from(seen).sort();
}

describe("Image-Build: der Server erreicht nur, was im Kontext liegt", () => {
  const ignoriert = ignoredDirs();
  const graph = serverGraph();

  it("findet überhaupt einen Graphen (sonst prüft der Test nichts)", () => {
    expect(graph.length).toBeGreaterThanOrEqual(30);
    expect(graph).toContain("server/app.ts");
    expect(graph).toContain("server/routes/admin/synthesis.ts");
  });

  it("kennt die ausgeschlossenen Verzeichnisse", () => {
    expect(ignoriert).toContain("scripts");
    expect(ignoriert).toContain("content");
  });

  it("kein Server-Import liegt in einem ausgeschlossenen Verzeichnis", () => {
    const draussen = graph.filter((f) => ignoriert.some((d) => f === d || f.startsWith(`${d}/`)));
    expect(
      draussen,
      `Diese Dateien erreicht der Server, aber das Image kopiert sie nicht: ${draussen.join(", ")}. `
        + `Geteilten Code nach shared/ legen — oder .dockerignore bewusst öffnen.`,
    ).toEqual([]);
  });

  it("shared/ ist nicht ausgeschlossen — dort gehört geteilter Code hin", () => {
    expect(ignoriert).not.toContain("shared");
    expect(graph.some((f) => f.startsWith("shared/"))).toBe(true);
  });
});
