/**
 * Hinweis direkt am Eingabefeld: Was hier abgeschickt wird, steht sofort im
 * öffentlichen Korpus (`server/lib/resonanzLog.ts`). Den Datenschutztext liest
 * vorher kaum jemand. `server/__tests__/datenschutzText.test.ts` hält fest, wo
 * er stehen muss.
 */
import { SERIF, type Palette } from "@/lib/theme";

export default function PublicNotice({ C, text = "Eingabe und Antwort sind sofort öffentlich.", style }: {
  C: Pick<Palette, "textDim" | "accentText">; text?: string; style?: React.CSSProperties;
}) {
  return (
    <p style={{ margin: 0, fontFamily: SERIF, fontSize: "0.78rem", lineHeight: 1.45, color: C.textDim, ...style }}>
      {text} Bitte nichts Persönliches eingeben.{" "}
      {/* Neuer Tab, damit der angefangene Text nicht verloren geht. */}
      <a href="/datenschutz" target="_blank" rel="noopener" style={{ color: C.accentText }}>Mehr dazu</a>
    </p>
  );
}
