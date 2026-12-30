/** @vitest-environment happy-dom */
/**
 * Der Admin-Bereich muss entfernte Kanten kennen: mit Grund, und so, dass sie
 * nicht unter den Kandidaten wiederkehren.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ErhobeneKantenPanel from "@/components/admin/ErhobeneKantenPanel";
import { ADMIN_TOKEN_KEY } from "@/lib/adminAuth";
import type { ConceptRipenessFile } from "@/lib/conceptRipeness";
import { decidedPairs, edgePairKey, invalidatePromotedEdges, loadEdgeLayer, parseEdgeLayer, type EdgeLayer } from "@/lib/promotedEdges";
import { C_LIGHT } from "@/lib/theme";

const kante = { source: "moment", target: "zwischen", note: "Zeit des Kairós", createdAt: "2026-10-20T10:57:18.050Z", actor: "admin" };
const entfernt = { source: "stimme", target: "zwischen", createdAt: "2026-06-09T10:09:06.122Z", actor: "admin", reason: "keine Stelle im Werk", removedAt: "2026-12-26T14:16:43.135Z", removedBy: "admin" };
const layer: EdgeLayer = { edges: [kante], removed: [entfernt] };

let anfragen: Array<{ url: string; body: Record<string, unknown> }> = [];
let antwort: () => Response;

beforeEach(() => {
  anfragen = [];
  localStorage.setItem(ADMIN_TOKEN_KEY, "t");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    anfragen.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    return antwort();
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); invalidatePromotedEdges(); });

function zeige(onLayer = vi.fn(), ripeness: ConceptRipenessFile | null = null) {
  render(<ErhobeneKantenPanel C={C_LIGHT} layer={layer} ripeness={ripeness} onLayer={onLayer} />);
  return onLayer;
}

describe("ErhobeneKantenPanel", () => {
  it("zeigt Notiz der erhobenen und Grund der entfernten Kante", () => {
    zeige();
    expect(screen.getByText("Zeit des Kairós")).toBeTruthy();
    expect(screen.getByText("keine Stelle im Werk")).toBeTruthy();
    expect(screen.queryByText(/inzwischen reif/)).toBeNull();
  });

  it("sagt, welche Kante der Automat erhoben hat", () => {
    const auto = { ...kante, source: "gelassenheit", target: "schweigen", actor: "auto" };
    render(<ErhobeneKantenPanel C={C_LIGHT} layer={{ edges: [kante, auto], removed: [] }} ripeness={null} onLayer={vi.fn()} />);
    expect(screen.getAllByText(/^automatisch erhoben /)).toHaveLength(1);
    expect(screen.getAllByText(/^erhoben /)).toHaveLength(1);
  });

  it("entfernt erst mit Grund und übernimmt den Stand des Servers", async () => {
    const neu = { edges: [], removed: [entfernt, { ...entfernt, ...kante, reason: "doch nicht" }] };
    antwort = () => new Response(JSON.stringify({ ok: true, layer: neu }), { status: 200 });
    const onLayer = zeige();
    fireEvent.click(screen.getByRole("button", { name: /Moment — .*Zwischen entfernen/ }));
    const absenden = screen.getByRole("button", { name: "Kante entfernen" }) as HTMLButtonElement;
    expect(absenden.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Grund für das Entfernen"), { target: { value: "doch nicht" } });
    fireEvent.click(absenden);
    await waitFor(() => expect(onLayer).toHaveBeenCalledWith(neu));
    expect(anfragen).toEqual([{ url: "/api/admin/demote-edge", body: { source: "moment", target: "zwischen", reason: "doch nicht" } }]);
    // Auch die Landkarte liest danach den neuen Stand, nicht den Cache.
    expect(await loadEdgeLayer()).toEqual(neu);
  });

  it("erhebt eine entfernte Kante nur ausdrücklich wieder", async () => {
    antwort = () => new Response(JSON.stringify({ ok: true, layer: { edges: [kante], removed: [] } }), { status: 200 });
    const onLayer = zeige();
    fireEvent.click(screen.getByRole("button", { name: /wieder erheben/ }));
    await waitFor(() => expect(onLayer).toHaveBeenCalled());
    expect(anfragen[0]).toEqual({ url: "/api/admin/promote-edge", body: { source: "stimme", target: "zwischen", restore: true } });
  });

  it("meldet einen Fehler, statt die Liste zu ändern", async () => {
    antwort = () => new Response(JSON.stringify({ error: "Schreibkonflikt" }), { status: 502 });
    const onLayer = zeige();
    fireEvent.click(screen.getByRole("button", { name: /wieder erheben/ }));
    expect((await screen.findByRole("status")).textContent).toContain("Schreibkonflikt");
    expect(onLayer).not.toHaveBeenCalled();
  });

  it("sagt, wenn der Korpus eine entfernte Kante inzwischen trägt", () => {
    zeige(vi.fn(), { edges: [{ a: "zwischen", b: "stimme", ripe: true }] } as unknown as ConceptRipenessFile);
    expect(screen.getByText(/inzwischen reif/)).toBeTruthy();
  });
});

describe("entschiedene Paare", () => {
  it("umfassen erhobene und entfernte, richtungslos", () => {
    const p = decidedPairs(layer);
    expect(p.has(edgePairKey("zwischen", "moment"))).toBe(true);
    expect(p.has(edgePairKey("zwischen", "stimme"))).toBe(true);
  });

  it("eine Datei ohne `removed` bleibt lesbar", () => {
    expect(parseEdgeLayer({ edges: [kante] })).toEqual({ edges: [kante], removed: [] });
    expect(parseEdgeLayer(null)).toEqual({ edges: [], removed: [] });
  });

  it("beide Listen offener Paare ziehen sie ab", () => {
    // Aufrufe zählen, nicht Erwähnungen: die Import-Zeile allein genügt nicht.
    for (const datei of ["LandkartePage.tsx", "admin/AdminHealthPage.tsx"]) {
      const text = fs.readFileSync(path.resolve(__dirname, "../../../pages", datei), "utf8");
      expect(text, datei).toMatch(/decidedPairs\(edgeLayer\)/);
      expect(text, datei).toMatch(/settled(Pairs)?\.has\(/);
    }
  });
});
