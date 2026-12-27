/** ShortcutsPanel — Übersicht der Tastenkürzel in /werk. */
import { useEffect, useRef } from "react";
import { keyLabel, READER_SHORTCUTS } from "@/lib/readerShortcuts";
import { DISPLAY, MONO, RADIUS, SERIF, type Palette } from "@/lib/theme";

export default function ShortcutsPanel({ C, onClose }: { C: Palette; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "?") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 600, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        role="dialog" aria-modal="true" aria-label="Tastenkürzel" onClick={e => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 380, background: C.surface, border: `1px solid ${C.border}`, borderRadius: RADIUS.card, padding: "1.1rem 1.3rem" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem" }}>
          <span style={{ fontFamily: DISPLAY, fontSize: "1.15rem", fontWeight: 600, color: C.textBright }}>Tastenkürzel</span>
          <button
            ref={closeRef} type="button" onClick={onClose} aria-label="Schließen"
            style={{ width: 36, height: 36, background: "none", border: "none", color: C.textDim, fontSize: "1.1rem", cursor: "pointer" }}
          >×</button>
        </div>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "0.5rem 1rem", alignItems: "center" }}>
          {READER_SHORTCUTS.map(s => (
            <div key={s.action} style={{ display: "contents" }}>
              <dt style={{ display: "flex", gap: "0.3rem" }}>
                {s.keys.map(k => (
                  <kbd key={k} style={{ fontFamily: MONO, fontSize: "0.75rem", color: C.text, border: `1px solid ${C.border}`, borderRadius: RADIUS.micro, padding: "0.15rem 0.45rem" }}>{keyLabel(k)}</kbd>
                ))}
              </dt>
              <dd style={{ margin: 0, fontFamily: SERIF, fontSize: "0.92rem", color: C.text }}>{s.label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
