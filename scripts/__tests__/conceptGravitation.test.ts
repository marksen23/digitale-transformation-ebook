import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CURATED_STATUSES, GRAVITATION_SCHEMA, appendSnapshot, computeGravitationSnapshot,
  advanceGravitation, emptyHistory, loadGravitationContext, pairKey, parseHistory,
  serializeHistory,
  type GravitationSnapshot,
} from "../lib/concept-gravitation-utils.js";

/** Kurzschreibweise für einen Eintrag. */
function entry(status: string, ...nodeIds: string[]) {
  return { status, nodeIds };
}

const KNOWN = ["resonanz", "echo", "freiheit", "welt"];

function snap(over: Partial<Parameters<typeof computeGravitationSnapshot>[0]> = {}) {
  return computeGravitationSnapshot({
    entries: [], knownNodeIds: KNOWN, canonicalPairs: [], promotedPairs: [],
    date: "2026-12-12", minCo: 2, ...over,
  });
}

describe("computeGravitationSnapshot", () => {
  it("zählt nur kuratierte Einträge — das ist die Basis-Entscheidung, nicht ein Detail", () => {
    const s = snap({ entries: [
      entry("published", "resonanz"),
      entry("approved", "resonanz"),
      entry("raw", "resonanz"),
      entry("rejected", "resonanz"),
    ] });
    expect(s.nodes.resonanz).toBe(2);
    expect(s.curated).toBe(2);
    expect(s.total).toBe(4);
  });

  it("kuratiert heißt genau approved + published", () => {
    expect(Array.from(CURATED_STATUSES).sort()).toEqual(["approved", "published"]);
  });

  it("ignoriert nodeIds, die das Netz nicht führt", () => {
    const s = snap({ entries: [entry("published", "resonanz", "gibtsnicht")] });
    expect(s.nodes).toEqual({ resonanz: 1 });
    expect(s.knownNodes).toBe(4);
  });

  it("zählt einen Begriff pro Eintrag einmal, auch wenn er doppelt steht", () => {
    const s = snap({ entries: [entry("published", "echo", "echo", "echo")] });
    expect(s.nodes.echo).toBe(1);
  });

  it("werdende Verbindung erst ab minCo", () => {
    const two = [entry("published", "resonanz", "echo"), entry("published", "resonanz", "echo")];
    expect(snap({ entries: [two[0]] }).emerging).toEqual({});
    expect(snap({ entries: two }).emerging).toEqual({ "echo|resonanz": 2 });
    expect(snap({ entries: two, minCo: 3 }).emerging).toEqual({});
  });

  it("kanonische und erhobene Kanten sind keine werdenden Verbindungen", () => {
    const entries = [
      entry("published", "resonanz", "echo"), entry("published", "resonanz", "echo"),
      entry("published", "freiheit", "welt"), entry("published", "freiheit", "welt"),
    ];
    expect(Object.keys(snap({ entries }).emerging).sort()).toEqual(["echo|resonanz", "freiheit|welt"]);
    expect(snap({ entries, canonicalPairs: ["echo|resonanz"] }).emerging).toEqual({ "freiheit|welt": 2 });
    expect(snap({ entries, promotedPairs: ["freiheit|welt"] }).emerging).toEqual({ "echo|resonanz": 2 });
  });

  it("pairKey ist symmetrisch — sonst zählte dasselbe Paar zweimal", () => {
    expect(pairKey("echo", "resonanz")).toBe(pairKey("resonanz", "echo"));
    expect(pairKey("resonanz", "echo")).toBe("echo|resonanz");
  });

  it("Schlüssel sind sortiert, damit ‚unverändert' auch unverändert heißt", () => {
    const s = snap({ entries: [entry("published", "welt", "echo", "resonanz")] });
    expect(Object.keys(s.nodes)).toEqual(["echo", "resonanz", "welt"]);
  });

  it("commit steht nur drin, wenn es eines gibt", () => {
    expect(snap().commit).toBeUndefined();
    expect(snap({ commit: "abc12345" }).commit).toBe("abc12345");
  });
});

describe("appendSnapshot — append-only ab dem Vortag", () => {
  const a: GravitationSnapshot = { date: "2026-12-10", curated: 10, total: 20, knownNodes: 4, nodes: { echo: 3 }, emerging: {} };
  const b: GravitationSnapshot = { date: "2026-12-11", curated: 12, total: 22, knownNodes: 4, nodes: { echo: 4 }, emerging: {} };

  it("der erste Punkt wird angelegt", () => {
    const r = appendSnapshot(emptyHistory(2), a);
    expect(r.action).toBe("appended");
    expect(r.history.snapshots).toEqual([a]);
  });

  it("ein neuer Tag kommt hinten dran", () => {
    const r = appendSnapshot({ ...emptyHistory(2), snapshots: [a] }, b);
    expect(r.action).toBe("appended");
    expect(r.history.snapshots.map(s => s.date)).toEqual(["2026-12-10", "2026-12-11"]);
  });

  it("derselbe Tag mit anderen Zahlen präzisiert den heutigen Punkt, statt einen zweiten anzulegen", () => {
    const refined = { ...b, curated: 13 };
    const r = appendSnapshot({ ...emptyHistory(2), snapshots: [a, b] }, refined);
    expect(r.action).toBe("refined");
    expect(r.history.snapshots).toEqual([a, refined]);
  });

  it("derselbe Tag mit denselben Zahlen schreibt nichts — kein Commit-Rauschen", () => {
    const r = appendSnapshot({ ...emptyHistory(2), snapshots: [a, b] }, { ...b, commit: "deadbeef" });
    expect(r.action).toBe("unchanged");
    expect(r.history.snapshots).toEqual([a, b]);
  });

  it("ein älterer Snapshot wird abgelehnt, nicht eingefügt", () => {
    const history = { ...emptyHistory(2), snapshots: [a, b] };
    const r = appendSnapshot(history, { ...a, curated: 99 });
    expect(r.action).toBe("refused");
    expect(r.reason).toContain("2026-12-10");
    expect(r.history).toBe(history);
  });

  it("ältere Punkte bleiben Zeichen für Zeichen stehen — das ist die ganze Zusage", () => {
    const before = JSON.stringify([a, b]);
    for (const s of [{ ...b, curated: 99 }, { date: "2026-12-12", curated: 14, total: 24, knownNodes: 5, nodes: {}, emerging: {} }]) {
      const r = appendSnapshot({ ...emptyHistory(2), snapshots: [a, b] }, s as GravitationSnapshot);
      expect(JSON.stringify(r.history.snapshots.filter(x => x.date < s.date))).toBe(
        JSON.stringify([a, b].filter(x => x.date < s.date)),
      );
    }
    expect(JSON.stringify([a, b])).toBe(before);
  });
});

describe("parseHistory — null heißt unlesbar, nicht leer", () => {
  const good = { ...emptyHistory(2), snapshots: [{ date: "2026-12-10", curated: 1, total: 2, knownNodes: 4, nodes: {}, emerging: {} }] };

  it("liest, was serializeHistory schreibt", () => {
    expect(parseHistory(serializeHistory(good))).toEqual(good);
  });

  it("gibt null bei kaputtem JSON, fehlenden snapshots, fehlendem minCo und kaputtem Punkt", () => {
    expect(parseHistory("{ kaputt")).toBeNull();
    expect(parseHistory("null")).toBeNull();
    expect(parseHistory(JSON.stringify({ minCo: 2 }))).toBeNull();
    expect(parseHistory(JSON.stringify({ snapshots: [] }))).toBeNull();
    expect(parseHistory(JSON.stringify({ minCo: 2, snapshots: [{ date: "x" }] }))).toBeNull();
  });

  it("eine leere, aber gültige Datei ist lesbar — und kein Verlustfall", () => {
    const h = parseHistory(serializeHistory(emptyHistory(2)));
    expect(h?.snapshots).toEqual([]);
    expect(h?.schema).toBe(GRAVITATION_SCHEMA);
  });
});

describe("serializeHistory", () => {
  const p = (d: string): GravitationSnapshot => ({ date: d, curated: 1, total: 2, knownNodes: 4, nodes: { echo: 1 }, emerging: {} });

  it("ein Punkt pro Zeile — ein neuer Tag ist genau eine Zeile im Diff", () => {
    const one = serializeHistory({ ...emptyHistory(2), snapshots: [p("2026-12-10")] }).split("\n");
    const two = serializeHistory({ ...emptyHistory(2), snapshots: [p("2026-12-10"), p("2026-12-11")] }).split("\n");
    expect(two.length).toBe(one.length + 1);
    // Die alte Zeile ändert sich nur um das Komma am Ende.
    expect(two[6].replace(/,$/, "")).toBe(one[6]);
  });

  it("endet mit einem Zeilenumbruch", () => {
    expect(serializeHistory(emptyHistory(2)).endsWith("}\n")).toBe(true);
  });
});

describe("loadGravitationContext — Build und Verify teilen diese Funktion", () => {
  const base = {
    nodes: [{ id: "resonanz" }, { id: "echo" }, { id: "raumfaltung" }],
    prinzipGroups: [{ id: "schattenlicht", memberIds: ["schatten", "licht"] }],
    edges: [{ source: "resonanz", target: "echo" }],
    dynamicNodesFile: "/nodes.json",
    promotedEdgesFile: "/edges.json",
  };
  const files = (m: Record<string, string>) => (p: string) => (p in m ? m[p] : null);

  it("führt Knoten, Prinzip-Gruppen und erhobene Begriffe", () => {
    const ctx = loadGravitationContext({
      ...base,
      readFile: files({ "/nodes.json": JSON.stringify({ nodes: [{ id: "gelassenheit" }] }) }),
    });
    expect(Array.from(ctx.knownNodeIds).sort()).toEqual(
      ["echo", "gelassenheit", "raumfaltung", "resonanz", "schattenlicht"],
    );
    expect(ctx.sources.dynamicNodes).toBe(1);
  });

  it("Mitglieder einer Prinzip-Gruppe gelten untereinander als verbunden", () => {
    const ctx = loadGravitationContext({ ...base, readFile: files({}) });
    expect(ctx.canonicalPairs.has(pairKey("schatten", "licht"))).toBe(true);
    expect(ctx.canonicalPairs.has(pairKey("echo", "resonanz"))).toBe(true);
  });

  it("liest die erhobenen Kanten", () => {
    const ctx = loadGravitationContext({
      ...base,
      readFile: files({ "/edges.json": JSON.stringify({ edges: [{ source: "echo", target: "raumfaltung" }] }) }),
    });
    expect(Array.from(ctx.promotedPairs)).toEqual(["echo|raumfaltung"]);
    expect(ctx.sources.promotedEdges).toBe(1);
  });

  it("fehlende oder kaputte Schichten halten nichts auf — der Kanon bleibt der statische", () => {
    for (const bad of [{}, { "/nodes.json": "{ kaputt" }, { "/edges.json": JSON.stringify({ edges: "nope" }) }]) {
      const ctx = loadGravitationContext({ ...base, readFile: files(bad as Record<string, string>) });
      expect(ctx.knownNodeIds.size).toBe(4);
      expect(ctx.promotedPairs.size).toBe(0);
    }
  });

  it("Rohzahlen und eindeutige Menge dürfen auseinandergehen — eine Gruppe darf wie ein Knoten heißen", () => {
    const ctx = loadGravitationContext({
      ...base,
      prinzipGroups: [{ id: "raumfaltung", memberIds: ["raumfaltung", "weltfaltung"] }],
      readFile: files({}),
    });
    expect(ctx.sources.staticNodes + ctx.sources.prinzipGroups).toBe(4);
    expect(ctx.knownNodeIds.size).toBe(3);
  });
});

/** Der wiederkehrende Fehler in diesem Repo ist nicht die fehlende Regel,
 *  sondern die Stelle, die sie erfüllen soll und nichts davon erfährt
 *  (CLAUDE.md #14, #16, #18, #19). Beim Verlauf wäre genau das fatal: der Build
 *  schreibt ihn, aber wenn der Commit-Step ihn nicht addet, baut ihn jeder Lauf
 *  neu — und ein Verlauf, der bei jedem Lauf von vorn beginnt, ist keiner. */
describe("der Verlauf erreicht den Commit", () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const FILE = "client/public/concept-gravitation.json";

  it("der Build schreibt genau diesen Pfad", () => {
    const build = fs.readFileSync(path.join(ROOT, "scripts/build-resonanzen-index.ts"), "utf-8");
    expect(build).toContain(`path.join(ROOT, "${FILE}")`);
    expect(build).toContain("writeConceptGravitation(entries)");
  });

  it("validate-corpus addet ihn und misst ihn", () => {
    const wf = fs.readFileSync(path.join(ROOT, ".github/workflows/validate-corpus.yml"), "utf-8");
    const addList = wf.slice(wf.indexOf("for f in \\"), wf.indexOf("git add -f client/public/resonanzen-*.json"));
    expect(addList).toContain(FILE);
    expect(wf).toContain("pnpm verify:concept-gravitation");
  });

  it("der Glob der resonanzen-*.json fängt ihn NICHT — darum steht er in der Liste", () => {
    expect(FILE.startsWith("client/public/resonanzen-")).toBe(false);
  });
});

describe("advanceGravitation — die Schutzregeln für die eine unersetzliche Datei", () => {
  const point = (date: string, curated: number): GravitationSnapshot =>
    ({ date, curated, total: curated * 2, knownNodes: 4, nodes: { echo: curated }, emerging: {} });
  const file = (...pts: GravitationSnapshot[]) =>
    serializeHistory({ ...emptyHistory(2), generatedAt: "2026-12-10T00:00:00.000Z", snapshots: pts });
  const run = (existing: string | null, snapshot: GravitationSnapshot, minCo = 2) =>
    advanceGravitation({ existing, snapshot, minCo, generatedAt: "2026-12-12T12:00:00.000Z" });

  it("ohne Datei legt sie den ersten Punkt an", () => {
    const r = run(null, point("2026-12-12", 353));
    expect(r.action).toBe("appended");
    expect(parseHistory(r.text!)?.snapshots).toHaveLength(1);
    expect(parseHistory(r.text!)?.generatedAt).toBe("2026-12-12T12:00:00.000Z");
  });

  it("eine unlesbare Datei wird NICHT überschrieben — sie ist nicht rekonstruierbar", () => {
    const r = run("{ halb geschrieben", point("2026-12-12", 353));
    expect(r.action).toBe("unreadable");
    expect(r.text).toBeUndefined();
    expect(r.warning).toContain("unlesbar");
  });

  it("null kuratierte Einträge schreiben keinen Nullpunkt", () => {
    const r = run(file(point("2026-12-11", 350)), point("2026-12-12", 0));
    expect(r.action).toBe("no-curated");
    expect(r.text).toBeUndefined();
    expect(r.warning).toContain("Nullpunkt");
  });

  it("auch ganz ohne Verlauf nicht — ein leerer Lauf ist kein Anfang", () => {
    const r = run(null, point("2026-12-12", 0));
    expect(r.action).toBe("no-curated");
    expect(r.text).toBeUndefined();
  });

  it("derselbe Tag, gleiche Zahlen: kein Schreiben, also kein Commit-Rauschen", () => {
    const existing = file(point("2026-12-11", 350), point("2026-12-12", 353));
    const r = run(existing, point("2026-12-12", 353));
    expect(r.action).toBe("unchanged");
    expect(r.text).toBeUndefined();
  });

  it("derselbe Tag, neue Zahlen: der heutige Punkt wird präzisiert, der gestrige bleibt", () => {
    const existing = file(point("2026-12-11", 350), point("2026-12-12", 353));
    const r = run(existing, point("2026-12-12", 356));
    expect(r.action).toBe("refined");
    const pts = parseHistory(r.text!)!.snapshots;
    expect(pts).toHaveLength(2);
    expect(pts[0].curated).toBe(350);
    expect(pts[1].curated).toBe(356);
  });

  it("ein Lauf auf altem Stand schreibt nicht in die Vergangenheit", () => {
    const r = run(file(point("2026-12-11", 350), point("2026-12-12", 353)), point("2026-12-10", 9));
    expect(r.action).toBe("refused");
    expect(r.text).toBeUndefined();
    expect(r.warning).toContain("2026-12-12");
  });

  it("ein geändertes minCo wird sichtbar gemacht, hält den Verlauf aber nicht auf", () => {
    const r = run(file(point("2026-12-11", 350)), point("2026-12-12", 353), 3);
    expect(r.action).toBe("appended");
    expect(r.warning).toContain("minCo wechselt von 2 auf 3");
    expect(parseHistory(r.text!)?.minCo).toBe(3);
  });

  it("jeder Fall bringt eine Log-Zeile mit — kein stiller Zustand", () => {
    for (const r of [
      run(null, point("2026-12-12", 1)),
      run("{ kaputt", point("2026-12-12", 1)),
      run(null, point("2026-12-12", 0)),
      run(file(point("2026-12-12", 1)), point("2026-12-12", 1)),
      run(file(point("2026-12-12", 1)), point("2026-12-11", 1)),
    ]) expect(r.log.length).toBeGreaterThan(10);
  });
});
