/**
 * Leiser Hinweis unter einem Begriff oder einer Prinzip-Gruppe, die auf
 * resonanzvernunft.com eine eigene Seite hat. Ohne Flag oder ohne
 * Zuordnung: nichts.
 */
import { clientBridgeConfig } from "@/lib/resonanzvernunftBridge";
import { MONO } from "@/lib/theme";
import { bridgeHref, pageForSurface } from "@shared/resonanzvernunftBridge";

export default function AufResonanzvernunft({ surfaceId }: { surfaceId: string }) {
  const cfg = clientBridgeConfig();
  const path = cfg.live ? pageForSurface(surfaceId) : null;
  if (!path) return null;
  return (
    <p style={{ margin: "0 0 0.45rem", fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.04em", lineHeight: 1.4 }}>
      <a href={bridgeHref(cfg.origin, path)} style={{ color: "inherit", opacity: 0.72 }}>
        Auf resonanzvernunft.com
      </a>
    </p>
  );
}
