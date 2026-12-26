/**
 * WachstumPage (/wachstum) — Sammelseite „Wie das Werk wächst".
 *
 * Bündelt Live, Statistik, Herkunft und Begründungsgang, die vorher einzeln
 * im Menü standen, und sagt vorweg in drei Sätzen, was sie verbindet.
 */
import { useTheme } from "@/contexts/ThemeContext";
import { C_DARK, C_LIGHT, DISPLAY, MAX_WIDTH, SERIF, type Palette } from "@/lib/theme";
import AreaLinks from "@/components/AreaLinks";
import SiteFooter from "@/components/SiteFooter";
import { useEncounterCount } from "@/lib/encounterCount";

export default function WachstumPage() {
  const { theme } = useTheme();
  const c: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  const encounters = useEncounterCount();

  return (
    <div
      data-scroll
      style={{
        position: "fixed", top: "var(--app-frame-h, 48px)", left: 0, right: 0, bottom: 0,
        overflowY: "auto", WebkitOverflowScrolling: "touch", background: c.void, color: c.text,
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div style={{ maxWidth: MAX_WIDTH.prose, margin: "0 auto", padding: "2rem 1.5rem 0" }}>
        <h1 style={{ margin: "0 0 0.8rem", fontFamily: DISPLAY, fontSize: "1.9rem", color: c.textBright, lineHeight: 1.2 }}>
          Wie das Werk wächst
        </h1>
        <p style={{ fontFamily: SERIF, fontSize: "1.05rem", color: c.text, margin: "0 0 1rem", lineHeight: 1.6, maxWidth: "42rem" }}>
          Jemand fragt an einer Stelle des Buches, ein Sprachmodell antwortet, und beides kommt in den Korpus.
          Dort wird die Antwort geprüft. Was trägt, wird Teil des Werks und fließt in spätere Antworten ein.
        </p>
        {encounters != null && (
          <p style={{ fontFamily: SERIF, fontStyle: "italic", color: c.textDim, margin: "0 0 1rem" }}>
            {encounters} Begegnungen bisher.
          </p>
        )}
        <AreaLinks c={c} hub="/wachstum" />
        <SiteFooter c={c} />
      </div>
    </div>
  );
}
