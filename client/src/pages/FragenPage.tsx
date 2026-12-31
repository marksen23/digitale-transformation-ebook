/**
 * FragenPage (/fragen) — die offenen Fragen des Werks (Erkenntnisse-Phase 1).
 *
 * Jede KI-Antwort endet mit einer offenen Schlussfrage. Diese Seite sammelt sie
 * (build-präkomputiert, resonanzen-questions.json) und zeigt, welche das Werk
 * sich SELBST bereits beantwortet hat (Cosine gegen spätere Einträge, plus
 * kuratierte Pins aus question-answer-overrides.json) und welche offen bleiben.
 * Schlussfragen redaktioneller Antworten erscheinen als „Anschlussfragen“:
 * gelistet und beantwortbar, aber nicht als „offen“ gezählt.
 *
 * Eigener position:fixed-Scroll-Container (App-Scroll-Modell) + SiteFooter.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { useTheme } from "@/contexts/ThemeContext";
import { SEMANTIC, C_DARK, C_LIGHT, MAX_WIDTH, MONO, RADIUS, SERIF, DISPLAY, type Palette } from "@/lib/theme";
import { loadResonanzenIndexLazy, ENDPOINT_LABEL, ENDPOINT_COLOR, type ResonanzEntry } from "@/lib/resonanzenIndex";
import {
  formatAnswerScore, loadQuestions, questionCounts, questionStatus, matchesQuestionFilter,
  QUESTION_STATUS_LABEL, type QuestionEntry, type QuestionFilter,
} from "@/lib/questions";
import SiteFooter from "@/components/SiteFooter";
import { useIsMobile } from "@/hooks/useMobile";
import MobileFragen from "@/pages/mobile/MobileFragen";


const epLabel = (ep: string) => ENDPOINT_LABEL[ep as ResonanzEntry["endpoint"]] ?? ep;
const epColor = (ep: string, fallback: string) => ENDPOINT_COLOR[ep as ResonanzEntry["endpoint"]] ?? fallback;

export default function FragenPage() {
  const { theme } = useTheme();
  const c: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  const [questions, setQuestions] = useState<QuestionEntry[] | null>(null);
  const [byId, setById] = useState<Map<string, ResonanzEntry>>(new Map());
  const [status, setStatus] = useState<QuestionFilter>("all");
  const [area, setArea] = useState<string | null>(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    loadQuestions().then(f => setQuestions(f?.questions ?? []));
    loadResonanzenIndexLazy().then(idx => {
      if (idx) setById(new Map(idx.entries.map(e => [e.id, e])));
    });
  }, []);

  const areas = useMemo(() => {
    const set = new Set<string>();
    (questions ?? []).forEach(q => set.add(q.endpoint));
    return Array.from(set);
  }, [questions]);

  // Anschlussfragen (Schlussfragen redaktioneller Antworten) zählen getrennt,
  // nicht als „offen“ — siehe lib/questions.ts.
  const counts = useMemo(() => questionCounts(questions ?? []), [questions]);

  const shown = useMemo(() => {
    let all = (questions ?? []).filter(q => matchesQuestionFilter(q, status));
    if (area) all = all.filter(q => q.endpoint === area);
    return all;
  }, [questions, status, area]);

  const chip = (active: boolean): React.CSSProperties => ({
    fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.08em", textTransform: "uppercase",
    padding: "0.5rem 0.75rem", minHeight: 40, borderRadius: RADIUS.button, cursor: "pointer",
    border: `1px solid ${active ? c.accentText : c.border}`,
    color: active ? c.accentText : c.muted, background: "none",
  });

  if (isMobile) {
    return <MobileFragen />;
  }

  return (
    <div
      data-scroll
      className="panel-appear"
      style={{
        position: "fixed", top: "var(--app-frame-h, 48px)", left: 0, right: 0, bottom: 0,
        overflowY: "auto", WebkitOverflowScrolling: "touch", background: c.void, color: c.text,
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div style={{ maxWidth: MAX_WIDTH.content, margin: "0 auto", padding: "2rem 1.5rem 0" }}>
        <div style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.18em", textTransform: "uppercase", color: c.muted }}>
          Resonanzvernunft
        </div>
        <h1 style={{ margin: "0.4rem 0 0.4rem", fontFamily: DISPLAY, fontSize: "1.9rem", color: c.textBright, lineHeight: 1.2 }}>
          Offene Fragen <span style={{ color: c.accentText }}>·</span> Der Denk-Horizont
        </h1>
        <p style={{ fontFamily: SERIF, fontStyle: "italic", color: c.textDim, marginTop: 0, marginBottom: "1rem", lineHeight: 1.5 }}>
          Jede Antwort des Werks endet mit einer offenen Frage. Hier sind sie gesammelt —
          und sichtbar gemacht, welche das Werk sich im Laufe seines Wachsens selbst
          beantwortet hat und welche noch offen vor uns liegen. Fragen, mit denen
          kuratierte Antworten weiterführen, stehen als Anschlussfragen daneben —
          beantwortbar, aber nicht als offen gezählt.
        </p>

        {questions && (
          <div style={{ fontFamily: MONO, fontSize: "0.6rem", letterSpacing: "0.06em", color: c.muted, marginBottom: "1rem" }}>
            {counts.total} Fragen · <span style={{ color: SEMANTIC.wachstum }}>{counts.answered} beantwortet</span> · <span style={{ color: c.accentText }}>{counts.open} offen</span>
            {counts.followUp > 0 && <> · <span style={{ color: c.textDim }}>{counts.followUp} Anschlussfragen</span></>}
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: "0.5rem" }}>
          <button style={chip(status === "all")} onClick={() => setStatus("all")}>alle</button>
          <button style={chip(status === "open")} onClick={() => setStatus("open")}>offen</button>
          <button style={chip(status === "answered")} onClick={() => setStatus("answered")}>beantwortet</button>
          <button style={chip(status === "followUp")} onClick={() => setStatus("followUp")} title="Schlussfragen redaktioneller Antworten: beantwortbar, aber nicht als offen gezählt">Anschlussfragen</button>
        </div>
        {areas.length > 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: "1.2rem" }}>
            <button style={chip(area === null)} onClick={() => setArea(null)}>alle Bereiche</button>
            {areas.map(a => (
              <button key={a} style={chip(area === a)} onClick={() => setArea(a)}>{epLabel(a)}</button>
            ))}
          </div>
        )}

        {!questions ? (
          <div className="loading-pulse" style={{ fontFamily: SERIF, fontStyle: "italic", color: c.muted }}>lädt …</div>
        ) : shown.length === 0 ? (
          <div style={{ fontFamily: SERIF, fontStyle: "italic", color: c.muted, lineHeight: 1.6 }}>
            Keine {status === "followUp" ? "Anschlussfragen" : `Fragen ${status === "open" ? "offen" : status === "answered" ? "beantwortet" : ""}`}
            {area ? ` in „${epLabel(area)}"` : ""} — {counts.total} Fragen insgesamt warten in anderen Filtern.
            {" "}
            <button
              onClick={() => { setStatus("all"); setArea(null); }}
              style={{ fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.04em", color: c.accentText, background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}
            >
              Filter zurücksetzen
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
            {shown.map((q, i) => (
              <div key={q.sourceId + i} style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: RADIUS.button, padding: "0.8rem 0.95rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "0.5rem", marginBottom: "0.4rem" }}>
                  <span style={{ fontFamily: MONO, fontSize: "0.52rem", letterSpacing: "0.12em", textTransform: "uppercase", color: epColor(q.endpoint, c.muted) }}>
                    {epLabel(q.endpoint)}
                  </span>
                  <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.08em", textTransform: "uppercase", color: q.answered ? SEMANTIC.wachstum : c.muted, flexShrink: 0 }}>
                    {QUESTION_STATUS_LABEL[questionStatus(q)]}{q.answered && q.followUp ? " · Anschlussfrage" : ""}
                  </span>
                </div>

                <div style={{ fontFamily: SERIF, fontSize: "1rem", color: c.textBright, lineHeight: 1.5 }}>
                  {q.question}
                </div>

                <div style={{ marginTop: "0.5rem", fontFamily: MONO, fontSize: "0.55rem", color: c.muted }}>
                  aus{" "}
                  <Link href={`/resonanz/${encodeURIComponent(q.sourceId)}`} style={{ color: c.accentText, textDecoration: "none" }}>
                    {epLabel(q.endpoint)}{q.anchor && q.anchor.includes(":") ? ` · ${q.anchor.split(":").slice(1).join(":")}` : ""}
                  </Link>
                  {q.dupCount > 0 && <span> · {q.dupCount}× ähnlich gestellt</span>}
                </div>

                {q.answered && q.answeredBy.length > 0 && (
                  <div style={{ marginTop: "0.55rem", borderTop: `1px solid ${c.border}`, paddingTop: "0.5rem" }}>
                    <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.1em", textTransform: "uppercase", color: c.muted }}>
                      Das Werk antwortet
                    </span>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", marginTop: "0.35rem" }}>
                      {q.answeredBy.map(a => {
                        const entry = byId.get(a.id);
                        const preview = entry?.prompt ?? entry?.response ?? "";
                        return (
                          <Link key={a.id} href={`/resonanz/${encodeURIComponent(a.id)}`}
                            style={{ textDecoration: "none", display: "block", background: c.deep, border: `1px solid ${c.border}`, borderRadius: RADIUS.button, padding: "0.4rem 0.5rem" }}>
                            {preview ? (
                              <span style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.82rem", color: c.text, lineHeight: 1.4, display: "block" }}>
                                {preview.slice(0, 90)}{preview.length > 90 ? "…" : ""}
                              </span>
                            ) : (
                              <span style={{ fontFamily: MONO, fontSize: "0.5rem", color: c.muted }}>{a.id.slice(0, 12)}…</span>
                            )}
                            <span style={{ fontFamily: MONO, fontSize: "0.48rem", color: c.muted, marginTop: 2, display: "block" }}>
                              {epLabel(entry?.endpoint ?? "")} · {formatAnswerScore(a)}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <SiteFooter c={c} />
      </div>
    </div>
  );
}
