/**
 * Herkunft (/herkunft) — was an den Texten der Seite von einem Modell stammt
 * und was ein Mensch freigegeben hat. Die täglichen Lese-Personas sind
 * synthetisch, keine Besucher.
 */
import type { CSSProperties } from "react";
import { Link } from "wouter";
import { useTheme } from "@/contexts/ThemeContext";
import { C_DARK, C_LIGHT, DISPLAY, MONO, SERIF, type Palette } from "@/lib/theme";
import SiteFooter from "@/components/SiteFooter";

export default function HerkunftPage() {
  const { theme } = useTheme();
  const C: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  return (
    <div data-scroll style={{
      position: "fixed", top: "var(--app-frame-h, 48px)", left: 0, right: 0, bottom: 0,
      overflowY: "auto", background: C.void, color: C.text,
    }}>
      <article style={{ maxWidth: 680, margin: "0 auto", padding: "1.8rem 1.4rem 0" }}>
        <p style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.16em", textTransform: "uppercase", color: C.accentText }}>
          Herkunft
        </p>
        <h1 style={{ fontFamily: DISPLAY, fontSize: "2rem", lineHeight: 1.2, color: C.textBright, margin: "0.3rem 0 1rem" }}>
          Was hier von einem Modell stammt
        </h1>
        <p style={graf(C)}>
          Viele Sätze auf dieser Seite entstehen mit einem Sprachmodell. Das Werk selbst, die Begriffe und die Freigabe bleiben beim Autor. Ein Satz, den der sonntägliche Lauf ohne einzelne menschliche Bestätigung auf die Seite setzt, trägt das Wort <strong>automatisch</strong>.
        </p>
        <p style={graf(C)}>
          Das gilt für die <Link href="/" style={link(C)}>Erkenntnis des Tages</Link>, ihre <Link href="/erkenntnisse" style={link(C)}>Zitierseite</Link>, den <a href="/feed/erkenntnisse.xml" style={link(C)}>Feed</a> und die Vorlage des Newsletters. Fehlt das Wort, hat ein Mensch den Satz bestätigt. Zurückgenommene Sätze kommen nicht wieder auf die Seite, auch nicht beim nächsten Lauf.
        </p>
        <h2 style={h2(C)}>Die täglichen Leser</h2>
        <p style={graf(C)}>
          Die Personas, die das Werk täglich lesen, sind synthetisch. Sie sind keine Besucher und keine Personen. Sie gehen die öffentlichen Flächen ab, damit der Korpus dem Buch weiter begegnet. Der Lauf selbst liegt außerhalb dieses Repos. Hier liegt nur die Vorlage, ohne Schlüssel und ohne jemandes Worte.
        </p>
        <p style={graf(C)}>
          Bevor ein automatischer Satz veröffentlicht wird, prüft der Lauf Leerformeln, Dubletten, die Nähe zur Quelle und die Stimme. Liegt der Schwung unter der Schwelle, bleibt er unveröffentlicht.
        </p>
        <SiteFooter c={C} />
      </article>
    </div>
  );
}

function graf(C: Palette): CSSProperties {
  return { fontFamily: SERIF, fontSize: "1.05rem", lineHeight: 1.55, color: C.text, margin: "0 0 1rem" };
}
function h2(C: Palette): CSSProperties {
  return { fontFamily: DISPLAY, fontSize: "1.35rem", color: C.textBright, margin: "1.4rem 0 0.6rem" };
}
function link(C: Palette): CSSProperties {
  return { color: C.accentText };
}
