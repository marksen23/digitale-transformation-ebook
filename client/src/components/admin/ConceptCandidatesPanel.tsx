/**
 * ConceptCandidatesPanel — Admin-UI für die build-präkomputierten
 * Begriffs-Kandidaten (Phase 5c-Erweiterung, Knoten-Analog zu den
 * Kanten-Vorschlägen auf /admin/health).
 *
 * Zwei Listen, weil der Build seit dem 12.12.2026 zwei Dinge unterscheidet:
 *  - **Vorschläge**: Cluster mit nomenartigem Label, das kein bestehender
 *    Begriff ist. „Übernehmen" befüllt das ProposeConceptPanel vor — die
 *    Definition und die Freigabe bleiben menschlich (Schutzwall unverändert).
 *  - **Gravitation**: Cluster, deren Label einen bestehenden Begriff nennt.
 *    Kein neuer Begriff, aber auch kein Müll: Material, das sich um diesen
 *    Begriff sammelt. Darum ohne Übernehmen-Knopf.
 *
 * Fail-soft: keine Datei → dezenter Hinweis. Ältere Dateien ohne
 * `gravitation` zeigen einfach nur die Vorschläge.
 */
import { useEffect, useState } from "react";
import { loadConceptCandidates, type ConceptCandidate, type ConceptCandidatesFile } from "@/lib/conceptCandidates";
import type { ConceptPrefill } from "@/components/admin/ProposeConceptPanel";
import { MONO, SERIF, type Palette } from "@/lib/theme";
import SectionLabel from "@/components/SectionLabel";

/** macht aus einem Keyword eine gültige id (a-z0-9-) bzw. ein Label mit Großbuchstaben. */
const slugId = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]+/g, "-").replace(/^-+|-+$/g, "");
const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const pct = (v: number | undefined) => (typeof v === "number" ? `${Math.round(v * 100)} %` : "–");

export default function ConceptCandidatesPanel({
  C, onPrefill, lookupPrompt,
}: {
  C: Palette;
  onPrefill: (p: ConceptPrefill) => void;
  lookupPrompt: (id: string) => string | undefined;
}) {
  const [file, setFile] = useState<ConceptCandidatesFile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    loadConceptCandidates().then(f => { setFile(f); setLoaded(true); });
  }, []);

  const take = (cand: ConceptCandidate, key: string) => {
    onPrefill({
      id: slugId(cand.suggestedLabel),
      fullLabel: capitalize(cand.suggestedLabel),
      description: "",
      anchorId: cand.nearestConcept ?? undefined,
      nonce: Date.now() + key.length,
    });
    // Den Sprung zum Formular und den Fokus setzt das ProposeConceptPanel,
    // wenn die Vorbefüllung ankommt. Es liegt unter dieser Liste.
  };

  const candidates = file?.candidates ?? [];
  const gravitation = file?.gravitation ?? [];

  const card = (cand: ConceptCandidate, key: string) => (
    <div key={key} style={{ border: `1px solid ${C.border}`, borderRadius: 4, padding: "0.7rem 0.85rem", background: C.deep }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "0.6rem", flexWrap: "wrap" }}>
        <span style={{ fontFamily: SERIF, fontSize: "1.05rem", color: C.text }}>
          {capitalize(cand.suggestedLabel) || "—"}
          {cand.belongsTo ? (
            <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.06em", color: C.accentText }}> → {cand.belongsTo}</span>
          ) : null}
        </span>
        <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.06em", color: C.muted }}>
          Evidenz {cand.evidence} · Distinktheit {cand.distinctness.toFixed(2)}
          {typeof cand.nounShare === "number" ? <> · Nomen {pct(cand.nounShare)}</> : null}
          {cand.nearestConcept ? <> · nah an <span style={{ color: C.accentText }}>{cand.nearestConcept}</span> @ {cand.nearestSim.toFixed(2)}</> : null}
          {cand.siblingClusters ? <> · +{cand.siblingClusters} gleichnamig</> : null}
        </span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", marginTop: "0.5rem" }}>
        {cand.keywords.slice(0, 6).map(k => (
          <span key={k.word} style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.04em", color: C.textDim, border: `1px solid ${C.border}`, borderRadius: 3, padding: "0.12rem 0.35rem" }}>
            {k.word}<span style={{ color: C.muted }}> ×{k.count}</span>
          </span>
        ))}
      </div>

      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.65rem", flexWrap: "wrap", alignItems: "center" }}>
        {!cand.belongsTo && (
          <button onClick={() => take(cand, key)}
            style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.void, background: C.accent, border: `1px solid ${C.accent}`, borderRadius: 3, padding: "0.4rem 0.7rem", cursor: "pointer", minHeight: 34 }}>
            ↑ Als Vorschlag übernehmen
          </button>
        )}
        {cand.sampleEntryIds.length > 0 && (
          <button onClick={() => setExpanded(expanded === key ? null : key)}
            style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.accentText, background: "none", border: `1px solid ${C.border}`, borderRadius: 3, padding: "0.4rem 0.7rem", cursor: "pointer", minHeight: 34 }}>
            {expanded === key ? "Beispiele ausblenden" : `${cand.sampleEntryIds.length} Beispiele`}
          </button>
        )}
      </div>

      {expanded === key && (
        <ul style={{ margin: "0.6rem 0 0", padding: 0, listStyle: "none", display: "grid", gap: "0.4rem" }}>
          {cand.sampleEntryIds.map(eid => (
            <li key={eid} style={{ fontFamily: SERIF, fontSize: "0.78rem", color: C.textDim, lineHeight: 1.4 }}>
              <a href={`/resonanz/${eid}`} target="_blank" rel="noreferrer" style={{ color: C.accentText, textDecoration: "none" }}>
                „{(lookupPrompt(eid) ?? eid).slice(0, 110)}{(lookupPrompt(eid) ?? "").length > 110 ? " …" : ""}“
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <section style={{ marginBottom: "1.5rem", border: `1px solid ${C.border}`, borderRadius: 6, padding: "1rem 1.1rem", background: C.surface }}>
      <SectionLabel c={C} size="sm" tracking="open" variant="arbeit">Begriffs-Kandidaten (aus dem Korpus)</SectionLabel>
      <p style={{ marginTop: "0.3rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.82rem", color: C.textDim, lineHeight: 1.5 }}>
        Vom Build erkannte emergente Themen: Cluster kuratierter Resonanzen, die
        distinkt zu allen bestehenden Begriffen sind und deren Label in diesem
        Korpus ein Nomen ist. „Übernehmen" befüllt das Formular unten vor — du
        formulierst die Definition und gibst frei.
      </p>

      {!loaded ? (
        <div style={{ marginTop: "0.8rem", fontFamily: MONO, fontSize: "0.6rem", color: C.muted }}>lädt …</div>
      ) : candidates.length === 0 && gravitation.length === 0 ? (
        <div style={{ marginTop: "0.8rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.8rem", color: C.muted, lineHeight: 1.5 }}>
          Aktuell keine Kandidaten — der kuratierte Korpus trägt noch kein distinktes,
          ausreichend belegtes neues Thema (oder die Datei wurde noch nicht gebaut).
          Wächst mit der Kuratierung.
        </div>
      ) : (
        <>
          {candidates.length > 0 && (
            <div style={{ display: "grid", gap: "0.7rem", marginTop: "0.9rem" }}>
              {candidates.map((cand, idx) => card(cand, `v${idx}`))}
            </div>
          )}

          {gravitation.length > 0 && (
            <div style={{ marginTop: "1.2rem" }}>
              <SectionLabel c={C} size="sm" tracking="open" variant="arbeit">Gravitation zu bestehenden Begriffen</SectionLabel>
              <p style={{ marginTop: "0.3rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.82rem", color: C.textDim, lineHeight: 1.5 }}>
                Diese Cluster tragen ein Label, das das Netz schon führt. Kein neuer
                Begriff — aber ein Hinweis, wo sich Material um einen bestehenden
                sammelt, und damit ein Kandidat fürs Weiterdenken an diesem Begriff.
              </p>
              <div style={{ display: "grid", gap: "0.7rem", marginTop: "0.9rem" }}>
                {gravitation.map((cand, idx) => card(cand, `g${idx}`))}
              </div>
            </div>
          )}
        </>
      )}

      {file && (candidates.length > 0 || gravitation.length > 0) && (
        <div style={{ marginTop: "0.9rem", fontFamily: MONO, fontSize: "0.48rem", letterSpacing: "0.06em", color: C.muted }}>
          {candidates.length} Vorschläge · {gravitation.length} Gravitation
          {file.applied ? ` · Distinktheit ≥ ${file.applied.distinctMinApplied}${file.applied.distinctFromQuantile ? ` (Quantil ${file.applied.distinctQ})` : " (absolut)"}` : ""}
          {" · Schwellen "}{Object.entries(file.thresholds).map(([k, v]) => `${k}=${v}`).join(" · ")}
          {" · Build "}{new Date(file.generatedAt).toLocaleString("de-DE")}
        </div>
      )}
    </section>
  );
}
