/**
 * Schmale Bereichsleiste, dieselbe Idee wie auf resonanzvernunft.com:
 * hier das Werk, dort die Denkrichtung. Liegt nur im DOM, wenn die
 * Brücke an ist, und setzt dann `--bridge-h` auf <html>.
 */
import { useLayoutEffect } from "react";
import { useEbookTheme } from "@/hooks/useEbookTheme";
import { clientBridgeConfig } from "@/lib/resonanzvernunftBridge";
import { C_DARK, C_LIGHT, MONO } from "@/lib/theme";
import { DIRECTION_PATH, bridgeHref } from "@shared/resonanzvernunftBridge";

export default function BridgeBand() {
  const cfg = clientBridgeConfig();
  const isDark = useEbookTheme();
  const C = isDark ? C_DARK : C_LIGHT;

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!cfg.live) {
      root.removeAttribute("data-rv-bridge");
      return;
    }
    root.setAttribute("data-rv-bridge", "1");
    return () => root.removeAttribute("data-rv-bridge");
  }, [cfg.live]);

  if (!cfg.live) return null;

  return (
    <nav className="rv-bridge" aria-label="Bereiche" style={{
      background: isDark ? "rgba(12,10,9,0.94)" : "rgba(250,250,249,0.94)",
      borderBottom: `1px solid ${C.border}`,
      color: C.muted,
      fontFamily: MONO,
    }}>
      <span style={{ color: C.text }}>
        Das Werk
        <span className="sr-only"> (dieser Bereich)</span>
      </span>
      <a href={bridgeHref(cfg.origin, DIRECTION_PATH)} style={{ color: C.muted, textDecoration: "none" }}>
        Resonanzvernunft – die Denkrichtung
      </a>
    </nav>
  );
}
