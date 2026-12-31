/**
 * Hinweis, wenn der Browser offline ist. Das Kapitel bleibt lesbar,
 * sobald es der Service Worker gecacht hat.
 */
import { useEffect, useState } from "react";
import { useEbookTheme } from "@/hooks/useEbookTheme";
import { C_DARK, C_LIGHT, RADIUS, SERIF_BODY } from "@/lib/theme";

export default function OfflineNotice() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  // Palette aus theme.ts wie InstallBanner und Toaster: Fläche des eigenen Themes,
  // nicht die umgekehrte. Bis 31.12.2026 standen hier Grund, Text und Schrift fest (#294).
  const isDark = useEbookTheme();
  const C = isDark ? C_DARK : C_LIGHT;

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="status" style={{
      position: "fixed", bottom: "1rem", left: "50%", transform: "translateX(-50%)",
      zIndex: 80, maxWidth: "28rem", padding: "0.6rem 0.9rem",
      background: C.deep, color: C.textBright, border: `1px solid ${C.border}`, borderRadius: RADIUS.card,
      fontFamily: SERIF_BODY, fontSize: "0.9rem", lineHeight: 1.4,
      // Stärker als SHADOW.hover: die Karte schwebt über Lesetext.
      boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
    }}>
      Keine Verbindung. Bereits geladene Kapitel bleiben lesbar.
    </div>
  );
}
