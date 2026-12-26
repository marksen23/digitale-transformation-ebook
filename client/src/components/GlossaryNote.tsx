/**
 * GlossaryNote — Definition eines Glossar-Begriffs, geöffnet aus dem Lesetext.
 * Am Desktop unter dem Wort, auf dem Telefon als Blatt am unteren Rand.
 */
import { useEffect, useRef } from "react";
import type { GlossaryEntry } from "@/lib/glossary";
import { DISPLAY, MONO, RADIUS, SERIF, type Palette } from "@/lib/theme";

const WIDTH = 340;

export default function GlossaryNote({ C, entry, anchor, isMobile, onClose, onOpenGlossary }: {
  C: Palette;
  entry: GlossaryEntry;
  /** Das angeklickte Wort: Position und Rückgabe des Fokus. */
  anchor: HTMLElement;
  isMobile: boolean;
  onClose: () => void;
  onOpenGlossary: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      onClose();
      anchor.focus({ preventScroll: true });
    }
    function onDown(e: PointerEvent) {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [anchor, onClose]);

  const rect = anchor.getBoundingClientRect();
  const above = rect.bottom > window.innerHeight * 0.6;
  const place: React.CSSProperties = isMobile
    ? { left: 12, right: 12, bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }
    : {
        width: WIDTH,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - WIDTH - 24)),
        ...(above ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
      };
  const action: React.CSSProperties = {
    fontFamily: MONO, fontSize: "0.65rem", background: "none", border: "none",
    padding: "0.5rem 0", minHeight: 32, cursor: "pointer",
  };

  return (
    <div
      ref={ref} role="dialog" aria-label={`Glossar: ${entry.term}`} tabIndex={-1}
      style={{
        position: "fixed", zIndex: 60, ...place, boxSizing: "border-box",
        maxHeight: "50vh", overflowY: "auto", outline: "none",
        padding: "0.9rem 1rem 0.4rem", background: C.surface,
        border: `1px solid ${C.border}`, borderRadius: RADIUS.card,
        boxShadow: "0 12px 32px -12px rgba(0,0,0,0.45)",
      }}
    >
      <div style={{ fontFamily: DISPLAY, fontSize: "1.05rem", fontWeight: 600, color: C.textBright }}>{entry.term}</div>
      <p style={{ margin: "0.35rem 0 0.3rem", fontFamily: SERIF, fontSize: "0.92rem", lineHeight: 1.55, color: C.text }}>{entry.definition}</p>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
        <button type="button" onClick={onOpenGlossary} style={{ ...action, color: C.accentText }}>Im Glossar ansehen →</button>
        <button type="button" onClick={onClose} style={{ ...action, color: C.textDim }}>Schließen</button>
      </div>
    </div>
  );
}
