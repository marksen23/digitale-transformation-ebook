/**
 * ProposeConceptPanel — Admin-UI zum Vorschlagen neuer Begriffe (Phase 5c.4).
 *
 * Formular (id, Label, Definition, Kategorie, Anker-Begriff) → „Prüfen"
 * (mode=preview, zeigt das Schutzwall-Verdikt: Distinktheit + Korpus-Evidenz)
 * → „In den Kanon aufnehmen" (mode=accept). Reuse callAdminAction.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NODES, CAT_LABEL, type NodeCategory } from "@/data/conceptGraph";
import { callAdminAction } from "@/lib/adminAuth";
import { invalidateDynamicNodes } from "@/lib/dynamicNodes";
import { invalidatePromotedEdges } from "@/lib/promotedEdges";
import { SEMANTIC, MONO, SERIF, type Palette } from "@/lib/theme";
import SectionLabel from "@/components/SectionLabel";

interface Verdict {
  pass: boolean;
  distinctness: number;
  nearestConcept: string | null;
  nearestSim: number;
  evidence: number;
  reason: string;
}

const CATEGORIES = Object.keys(CAT_LABEL) as NodeCategory[];

/** Vorbefüllung aus einem Begriffs-Kandidaten (ConceptCandidatesPanel).
 *  Eine neue Objekt-Identität (z. B. via `nonce`) triggert das Übernehmen. */
export interface ConceptPrefill {
  id: string;
  fullLabel: string;
  description?: string;
  category?: NodeCategory;
  anchorId?: string;
  nonce: number;
}

export default function ProposeConceptPanel({ C, prefill }: { C: Palette; prefill?: ConceptPrefill | null }) {
  const [id, setId] = useState("");
  const [fullLabel, setFullLabel] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<NodeCategory>("relational");
  const [anchorId, setAnchorId] = useState("");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [loading, setLoading] = useState<"preview" | "accept" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [takenFrom, setTakenFrom] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const definitionRef = useRef<HTMLTextAreaElement>(null);

  // Kandidat-Übernahme: setzt die mechanischen Felder (id/Label/Anker/Kategorie);
  // die Definition bleibt bewusst leer — der Mensch formuliert sie selbst
  // (Kern des 5c-Schutzwalls). nonce als dep, damit auch dasselbe Label erneut greift.
  useEffect(() => {
    if (!prefill) return;
    setId(prefill.id);
    setFullLabel(prefill.fullLabel);
    if (prefill.description !== undefined) setDescription(prefill.description);
    if (prefill.category) setCategory(prefill.category);
    if (prefill.anchorId) setAnchorId(prefill.anchorId);
    setVerdict(null);
    setMsg(null);
    setTakenFrom(prefill.fullLabel);
    // Das Formular liegt unter der Kandidatenliste, gemessen drei Bildschirmhöhen
    // tiefer. Ohne Sprung und Fokus füllte der Klick es unsichtbar, und es sah
    // aus, als löse der Knopf nichts aus.
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sectionRef.current?.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth", block: "start" });
    definitionRef.current?.focus({ preventScroll: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.nonce]);

  const anchors = useMemo(
    () => [...NODES].sort((a, b) => a.fullLabel.localeCompare(b.fullLabel)),
    [],
  );

  const body = () => ({
    id: id.trim(), fullLabel: fullLabel.trim(), label: fullLabel.trim(),
    description: description.trim(), category, anchorId,
  });
  const canSubmit = id.trim() && fullLabel.trim() && description.trim().length > 10 && anchorId;

  async function run(mode: "preview" | "accept") {
    setLoading(mode);
    setMsg(null);
    const r = await callAdminAction<{
      verdict?: Verdict; applied?: boolean; node?: { id: string };
      anchorEdge?: { ok: boolean; already?: boolean; canonical?: boolean; error?: string };
    }>("propose-concept", { mode, ...body() });
    setLoading(null);
    if (r.ok && r.data) {
      if (r.data.verdict) setVerdict(r.data.verdict);
      if (mode === "accept" && r.data.applied) {
        // Die Anker-Kante entsteht im selben Vorgang (Phase C). Schlägt NUR
        // sie fehl, steht der Begriff im Netz ohne Verbindung — das muss hier
        // stehen, sonst erfährt es erst der Topologie-Wächter im CI.
        const edge = r.data.anchorEdge;
        const anchorHint = !edge
          ? ""
          : edge.ok
            ? (edge.canonical || edge.already ? " Die Anker-Kante bestand schon." : ` Anker-Kante zu „${anchorId}" mit erhoben.`)
            : ` ACHTUNG: die Anker-Kante zu „${anchorId}" wurde NICHT geschrieben (${edge.error ?? "unbekannt"}) — der Begriff hängt ohne Verbindung im Netz. Bitte über „Werdende Verbindungen" nachtragen.`;
        setMsg(`„${fullLabel.trim()}" in den Kanon aufgenommen. Erscheint in Landkarte + Begriffsnetz.${anchorHint}`);
        invalidateDynamicNodes();
        // Die Erhebung schreibt auch eine Kante — ohne das zeigte die
        // Landkarte den neuen Begriff weiter unverbunden.
        invalidatePromotedEdges();
        setId(""); setFullLabel(""); setDescription(""); setAnchorId(""); setVerdict(null); setTakenFrom(null);
      }
    } else {
      setMsg(`Fehler: ${r.error ?? "unbekannt"}`);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", fontFamily: SERIF, fontSize: "0.85rem",
    color: C.text, background: C.deep, border: `1px solid ${C.border}`, borderRadius: 3,
    padding: "0.4rem 0.55rem", outline: "none",
  };
  const labelStyle: React.CSSProperties = {
    fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.1em", textTransform: "uppercase",
    color: C.muted, marginBottom: "0.25rem", display: "block",
  };

  return (
    <section ref={sectionRef} style={{ marginBottom: "1.5rem", border: `1px solid ${C.border}`, borderRadius: 6, padding: "1rem 1.1rem", background: C.surface, scrollMarginTop: "5rem" }}>
      <SectionLabel c={C} size="sm" tracking="open" variant="arbeit">Neuer Begriff (Wortschöpfung)</SectionLabel>
      <p style={{ marginTop: "0.3rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.82rem", color: C.textDim, lineHeight: 1.5 }}>
        Lagert einen neuen Begriff ans Netz an (statische Begriffe bleiben unberührt). Schutzwall:
        muss distinkt zu bestehenden Begriffen + vom kuratierten Korpus getragen sein.
      </p>

      {takenFrom && (
        <div role="status" style={{ marginTop: "0.7rem", padding: "0.5rem 0.75rem", borderLeft: `3px solid ${C.accent}`, background: C.deep, fontFamily: SERIF, fontSize: "0.82rem", color: C.text, lineHeight: 1.5 }}>
          Aus dem Kandidaten „{takenFrom}" übernommen: id, Begriff und Anker. Die Definition schreibst du selbst.
        </div>
      )}

      <div style={{ display: "grid", gap: "0.6rem", marginTop: "0.8rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
          <label><span style={labelStyle}>id (a-z, 0-9, -)</span><input value={id} onChange={e => setId(e.target.value)} placeholder="z.B. zwischenklang" style={inputStyle} /></label>
          <label><span style={labelStyle}>Voller Begriff</span><input value={fullLabel} onChange={e => setFullLabel(e.target.value)} placeholder="z.B. Zwischenklang" style={inputStyle} /></label>
        </div>
        <label><span style={labelStyle}>Definition</span>
          <textarea ref={definitionRef} value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Was meint dieser Begriff im Geist des Werks?" style={{ ...inputStyle, resize: "vertical", fontStyle: "italic" }} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
          <label><span style={labelStyle}>Kategorie</span>
            <select value={category} onChange={e => setCategory(e.target.value as NodeCategory)} style={inputStyle}>
              {CATEGORIES.map(c => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
            </select>
          </label>
          <label><span style={labelStyle}>Anker-Begriff</span>
            <select value={anchorId} onChange={e => setAnchorId(e.target.value)} style={inputStyle}>
              <option value="">— wählen —</option>
              {anchors.map(n => <option key={n.id} value={n.id}>{n.fullLabel}</option>)}
            </select>
          </label>
        </div>
      </div>

      {verdict && (
        <div style={{ marginTop: "0.8rem", padding: "0.6rem 0.8rem", borderRadius: 4, background: verdict.pass ? `${SEMANTIC.wachstum}1a` : `${SEMANTIC.warnung}1a`, borderLeft: `3px solid ${verdict.pass ? SEMANTIC.wachstum : SEMANTIC.warnung}` }}>
          <div style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: verdict.pass ? SEMANTIC.wachstum : SEMANTIC.warnung }}>
            {verdict.pass ? "✓ Gate bestanden" : "✕ Gate nicht bestanden"}
          </div>
          <div style={{ fontFamily: SERIF, fontSize: "0.82rem", color: C.text, marginTop: "0.3rem", lineHeight: 1.5 }}>
            Distinktheit {verdict.distinctness.toFixed(2)} (nächster: {verdict.nearestConcept ?? "—"} @ {verdict.nearestSim.toFixed(2)}) · Korpus-Evidenz {verdict.evidence}
            <span style={{ display: "block", fontStyle: "italic", color: C.textDim, marginTop: "0.2rem" }}>{verdict.reason}</span>
          </div>
        </div>
      )}

      {msg && <div style={{ marginTop: "0.7rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.82rem", color: C.text }}>{msg}</div>}

      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.9rem", flexWrap: "wrap" }}>
        <button onClick={() => void run("preview")} disabled={!canSubmit || loading !== null}
          style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.text, background: "none", border: `1px solid ${C.border}`, borderRadius: 3, padding: "0.45rem 0.8rem", cursor: canSubmit ? "pointer" : "default", opacity: canSubmit ? 1 : 0.5, minHeight: 34 }}>
          {loading === "preview" ? "prüft …" : "Prüfen"}
        </button>
        <button onClick={() => void run("accept")} disabled={!canSubmit || !verdict?.pass || loading !== null}
          style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: verdict?.pass ? C.void : C.muted, background: verdict?.pass ? C.accent : "none", border: `1px solid ${verdict?.pass ? C.accent : C.border}`, borderRadius: 3, padding: "0.45rem 0.8rem", cursor: verdict?.pass ? "pointer" : "default", opacity: verdict?.pass && loading === null ? 1 : 0.5, minHeight: 34 }}>
          {loading === "accept" ? "nimmt auf …" : "↑ In den Kanon aufnehmen"}
        </button>
      </div>
    </section>
  );
}
