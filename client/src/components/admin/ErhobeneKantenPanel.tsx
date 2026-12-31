/**
 * ErhobeneKantenPanel — was in den Kanon erhoben wurde, und was ein Mensch
 * bewusst wieder herausgenommen hat (client/public/concept-edges.json).
 *
 * Entfernen verlangt einen Grund: er steht danach hier und erklärt, warum das
 * Paar nicht mehr unter den Kandidaten auftaucht. Der Korpus wird trotzdem
 * weiter gemessen — wird ein entferntes Paar später reif, steht das dabei. Das
 * ist ein Anlass, neu hinzusehen, keine Widerlegung der Entscheidung.
 */
import { useState, type CSSProperties } from "react";
import { NODES } from "@/data/conceptGraph";
import { callAdminAction } from "@/lib/adminAuth";
import { recordAction } from "@/lib/adminActionLog";
import { ripenessIndex, ripenessPairKey, type ConceptRipenessFile } from "@/lib/conceptRipeness";
import { adoptEdgeLayer, edgePairKey, type EdgeLayer } from "@/lib/promotedEdges";
import { SEMANTIC, MONO, SERIF, type Palette } from "@/lib/theme";

const label = (id: string): string => {
  const n = NODES.find(x => x.id === id);
  return n ? (n.fullLabel || n.label.replace("\n", " ")) : id;
};
const tag = (iso: string) => new Date(iso).toLocaleDateString("de-DE");

export default function ErhobeneKantenPanel({ C, layer, ripeness, onLayer }: {
  C: Palette;
  layer: EdgeLayer;
  ripeness: ConceptRipenessFile | null;
  onLayer: (l: EdgeLayer) => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ripeMap = ripenessIndex(ripeness);

  async function run(type: "demote-edge" | "promote-edge", e: { source: string; target: string }, body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    const payload = { source: e.source, target: e.target, ...body };
    const r = await callAdminAction(type, payload);
    recordAction({ type, targetId: `${e.source}→${e.target}`, ok: r.ok, reason: r.ok ? undefined : r.error, payload });
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: `Fehler: ${r.error ?? "unbekannt"}` });
      return;
    }
    const next = adoptEdgeLayer(r.data);
    if (next) onLayer(next);
    setAsking(null);
    setReason("");
    setMsg({ ok: true, text: `„${label(e.source)} — ${label(e.target)}" ${done}` });
  }

  const btn: CSSProperties = {
    fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.08em", textTransform: "uppercase",
    color: C.accentText, background: "none", border: `1px solid ${C.border}`,
    padding: "0.3rem 0.5rem", minHeight: 28, cursor: busy ? "default" : "pointer", opacity: busy ? 0.5 : 1,
  };
  const row: CSSProperties = { padding: "0.5rem 0.7rem", background: C.surface, border: `1px solid ${C.border}` };
  const head: CSSProperties = { display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" };
  const pair: CSSProperties = { fontFamily: SERIF, fontSize: "0.9rem", color: C.text };
  const quiet: CSSProperties = { fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.06em", color: C.muted, marginLeft: "auto" };
  const prose: CSSProperties = { fontFamily: SERIF, fontStyle: "italic", fontSize: "0.82rem", color: C.textDim, lineHeight: 1.5, margin: "0.3rem 0 0" };
  const list: CSSProperties = { display: "flex", flexDirection: "column", gap: "0.35rem" };

  return (
    <>
      <div style={list}>
        {layer.edges.map(e => {
          const key = edgePairKey(e.source, e.target);
          const name = `${label(e.source)} — ${label(e.target)}`;
          return (
            <div key={key} style={row}>
              <div style={head}>
                <span style={pair}>{name}</span>
                <span style={quiet}>{e.actor === "auto" ? "automatisch erhoben" : "erhoben"} {tag(e.createdAt)}</span>
                {asking !== key && (
                  <button type="button" disabled={busy} style={btn} aria-label={`${name} entfernen`}
                    onClick={() => { setAsking(key); setReason(""); setMsg(null); }}>
                    entfernen …
                  </button>
                )}
              </div>
              {e.note && <p style={prose}>{e.note}</p>}
              {asking === key && (
                <form
                  style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.5rem" }}
                  onSubmit={ev => {
                    ev.preventDefault();
                    if (reason.trim()) void run("demote-edge", e, { reason: reason.trim() }, "aus dem Netz genommen.");
                  }}
                >
                  <input
                    autoFocus value={reason} maxLength={280}
                    onChange={ev => setReason(ev.target.value)}
                    aria-label="Grund für das Entfernen" placeholder="Warum gehört sie nicht ins Netz?"
                    style={{ flex: "1 1 16rem", fontFamily: SERIF, fontSize: "0.85rem", color: C.text, background: C.deep, border: `1px solid ${C.border}`, padding: "0.3rem 0.5rem" }}
                  />
                  <button type="submit" disabled={busy || !reason.trim()} style={{ ...btn, opacity: busy || !reason.trim() ? 0.5 : 1 }}>Kante entfernen</button>
                  <button type="button" disabled={busy} style={btn} onClick={() => setAsking(null)}>abbrechen</button>
                </form>
              )}
            </div>
          );
        })}
        {layer.edges.length === 0 && <p style={prose}>Keine erhobenen Kanten.</p>}
      </div>

      {layer.removed.length > 0 && (
        <>
          <p style={{ ...prose, margin: "1rem 0 0.5rem" }}>
            <strong>Bewusst entfernt</strong> — diese Paare stehen nicht mehr unter den Kandidaten.
          </p>
          <div style={list}>
            {layer.removed.map(e => {
              const name = `${label(e.source)} — ${label(e.target)}`;
              return (
                <div key={edgePairKey(e.source, e.target)} style={{ ...row, borderStyle: "dashed" }}>
                  <div style={head}>
                    <span style={{ ...pair, color: C.textDim }}>{name}</span>
                    {ripeMap.get(ripenessPairKey(e.source, e.target))?.ripe && (
                      <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.06em", color: C.accentText }}>
                        inzwischen reif, neu hinsehen
                      </span>
                    )}
                    <span style={quiet}>entfernt {tag(e.removedAt)}</span>
                    <button type="button" disabled={busy} style={btn} aria-label={`${name} wieder erheben`}
                      onClick={() => void run("promote-edge", e, { restore: true }, "wieder erhoben.")}>
                      wieder erheben
                    </button>
                  </div>
                  <p style={prose}>{e.reason}</p>
                </div>
              );
            })}
          </div>
        </>
      )}

      {msg && (
        <p role="status" style={{ fontFamily: MONO, fontSize: "0.55rem", color: msg.ok ? SEMANTIC.wachstum : SEMANTIC.warnung, marginTop: "0.6rem" }}>
          {msg.text}
        </p>
      )}
    </>
  );
}
