/**
 * Rand-Leiste auf dem Telefon: dieselben Notizen wie die Marken neben
 * dem Absatz, plus Permalink und „Stelle zitieren".
 */
import type { MarginErkenntnis, MarginThread } from "@/lib/marginNotes";
import { MONO, SERIF, type Palette } from "@/lib/theme";

export interface MarginRow {
  anchor: string;
  text: string;
  cite: string;
  resonanzCount: number;
  erkenntnisse: MarginErkenntnis[];
  threads: MarginThread[];
}

export default function WerkMargin({
  C, open, onClose, rows,
}: {
  C: Palette;
  open: boolean;
  onClose: () => void;
  rows: MarginRow[];
}) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.45)" }} onClick={onClose}>
      <aside
        aria-label="Rand"
        onClick={event => event.stopPropagation()}
        style={{
          position: "absolute", top: 0, right: 0, bottom: 0, width: "min(22rem, 100%)",
          background: C.surface, color: C.text, overflowY: "auto", padding: "1rem 1rem 2rem",
          borderLeft: `1px solid ${C.border}`,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ fontFamily: SERIF, fontSize: "1.2rem", margin: 0, color: C.textBright }}>Rand</h2>
          <button type="button" onClick={onClose} style={{ fontFamily: MONO, fontSize: "0.7rem", color: C.accentText, background: "none", border: "none", cursor: "pointer" }}>Schließen</button>
        </div>
        <ul style={{ listStyle: "none", padding: 0, margin: "1rem 0 0" }}>
          {rows.map(row => (
            <li key={row.anchor} style={{ borderTop: `1px solid ${C.border}`, padding: "0.7rem 0" }}>
              <a href={`#${row.anchor}`} onClick={onClose} style={{ fontFamily: SERIF, fontSize: "0.92rem", color: C.text, textDecoration: "none" }}>
                {row.text.slice(0, 110)}{row.text.length > 110 ? "…" : ""}
              </a>
              <div style={{ fontFamily: MONO, fontSize: "0.62rem", color: C.muted, marginTop: "0.25rem" }}>
                {row.resonanzCount > 0 ? `◇ ${row.resonanzCount}` : ""}
                {row.erkenntnisse.length > 0 ? ` · E ${row.erkenntnisse.length}` : ""}
                {row.threads.length > 0 ? ` · D ${row.threads.length}` : ""}
              </div>
              {row.erkenntnisse.slice(0, 2).map(item => (
                <p key={item.id} style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", margin: "0.35rem 0" }}>{item.kernsatz}</p>
              ))}
              {row.threads.slice(0, 2).map(thread => (
                <p key={thread.id} style={{ fontFamily: SERIF, fontSize: "0.85rem", margin: "0.35rem 0" }}>
                  <a href={`/dialoge/${encodeURIComponent(thread.conceptId)}`} style={{ color: C.accentText }}>{thread.question}</a>
                </p>
              ))}
              <button
                type="button"
                onClick={() => { void navigator.clipboard.writeText(row.cite); }}
                style={{ fontFamily: MONO, fontSize: "0.62rem", color: C.accentText, background: "none", border: "none", padding: 0, cursor: "pointer" }}
              >
                Stelle zitieren
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
