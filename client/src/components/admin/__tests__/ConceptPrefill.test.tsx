/** @vitest-environment happy-dom */
/**
 * „Als Vorschlag übernehmen" muss sichtbar etwas tun. Das Formular liegt unter
 * der Kandidatenliste, im Browser gemessen drei Bildschirmhöhen tiefer: der
 * Klick füllte es, und niemand sah es.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ConceptCandidatesPanel from "@/components/admin/ConceptCandidatesPanel";
import ProposeConceptPanel, { type ConceptPrefill } from "@/components/admin/ProposeConceptPanel";
import { C_LIGHT } from "@/lib/theme";

const kandidat = (suggestedLabel: string, nearestConcept: string) => ({
  suggestedLabel, nearestConcept, nearestSim: 0.7, evidence: 3, distinctness: 0.3, keywords: [], sampleEntryIds: [],
});
const DATEI = {
  generatedAt: "2026-12-31T13:34:46.162Z", thresholds: {}, stats: {},
  candidates: [kandidat("zwischenraum", "zeit"), kandidat("verantwortung", "antwort")],
  gravitation: [{ ...kandidat("echo", "echo"), belongsTo: "echo" }],
};

/** Beide Panels so verdrahtet wie in AdminCurationPage. */
function Seite() {
  const [prefill, setPrefill] = useState<ConceptPrefill | null>(null);
  return (
    <>
      <ConceptCandidatesPanel C={C_LIGHT} onPrefill={setPrefill} lookupPrompt={() => undefined} />
      <ProposeConceptPanel C={C_LIGHT} prefill={prefill} />
    </>
  );
}

let scroll: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(DATEI), { status: 200 }));
  scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll as unknown as Element["scrollIntoView"];
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Begriffs-Kandidat übernehmen", () => {
  it("füllt das Formular, springt hin und setzt den Fokus in die Definition", async () => {
    render(<Seite />);
    const knoepfe = await screen.findAllByRole("button", { name: /Als Vorschlag übernehmen/ });
    // Gravitation zu einem bestehenden Begriff hat keinen Knopf.
    expect(knoepfe).toHaveLength(2);
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.click(knoepfe[0]);

    expect((screen.getByLabelText("id (a-z, 0-9, -)") as HTMLInputElement).value).toBe("zwischenraum");
    expect((screen.getByLabelText("Voller Begriff") as HTMLInputElement).value).toBe("Zwischenraum");
    expect((screen.getByLabelText("Anker-Begriff") as HTMLSelectElement).value).toBe("zeit");
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(screen.getByLabelText("Definition").closest("section"));
    expect(document.activeElement).toBe(screen.getByLabelText("Definition"));
    expect(screen.getByRole("status").textContent).toContain("„Zwischenraum\" übernommen");
  });

  it("springt bei jedem Klick erneut, auch auf denselben Kandidaten", async () => {
    render(<Seite />);
    const knoepfe = await screen.findAllByRole("button", { name: /Als Vorschlag übernehmen/ });
    fireEvent.click(knoepfe[0]);
    fireEvent.click(knoepfe[1]);
    expect(screen.getByRole("status").textContent).toContain("„Verantwortung\"");
    await new Promise(r => setTimeout(r, 5));   // der Schlüssel der Übernahme hängt an der Uhr
    fireEvent.click(knoepfe[1]);
    expect(scroll).toHaveBeenCalledTimes(3);
  });
});
