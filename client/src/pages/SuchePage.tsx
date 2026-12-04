/**
 * Öffentliche Stellensuche (/suche). Ergebnisse sind Absätze im Werk
 * und springen auf den Absatz-Permalink. /dev/search leitet hierher.
 */
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useTheme } from "@/contexts/ThemeContext";
import { C_DARK, C_LIGHT, DISPLAY, MONO, SERIF, type Palette } from "@/lib/theme";
import { paragraphPermalink } from "@/lib/marginNotes";
import SiteFooter from "@/components/SiteFooter";

interface Passage {
  id: string;
  chapter: string;
  chapterTitle: string;
  text: string;
  score: number;
}

export function DevSearchRedirect() {
  const [, navigate] = useLocation();
  useEffect(() => { navigate("/suche"); }, [navigate]);
  return null;
}

export default function SuchePage() {
  const { theme } = useTheme();
  const C: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  const [q, setQ] = useState("");
  const [heading, setHeading] = useState("");
  const [passages, setPassages] = useState<Passage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search(text: string, except?: string) {
    const query = text.trim();
    if (!query) return;
    setLoading(true);
    setError(null);
    setHeading(except ? "Ähnliche Stellen" : query);
    try {
      const params = new URLSearchParams({ q: query, limit: "8" });
      if (except) params.set("except", except);
      const res = await fetch(`/api/search/stellen?${params}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPassages([]);
        setError(typeof data.error === "string" ? data.error : "Die Suche ist gerade nicht erreichbar.");
        return;
      }
      setPassages(Array.isArray(data.passages) ? data.passages as Passage[] : []);
    } catch {
      setPassages([]);
      setError("Die Suche ist gerade nicht erreichbar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div data-scroll style={{
      position: "fixed", top: "var(--app-frame-h, 48px)", left: 0, right: 0, bottom: 0,
      overflowY: "auto", background: C.void, color: C.text,
    }}>
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "1.4rem 1rem 0" }}>
        <h1 style={{ fontFamily: DISPLAY, fontSize: "1.8rem", color: C.textBright, margin: "0 0 0.8rem" }}>Suche im Werk</h1>
        <form onSubmit={event => { event.preventDefault(); void search(q); }} style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <label htmlFor="stellen-suche" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>Stelle im Werk suchen</label>
          <input
            id="stellen-suche"
            value={q}
            onChange={event => setQ(event.target.value)}
            placeholder="Wonach suchst du im Werk?"
            style={{
              flex: "1 1 16rem", minHeight: 44, fontFamily: SERIF, fontSize: "1rem",
              color: C.text, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, padding: "0.4rem 0.7rem",
            }}
          />
          <button type="submit" disabled={loading} style={{ minHeight: 44, fontFamily: MONO, fontSize: "0.72rem", letterSpacing: "0.06em", textTransform: "uppercase", color: C.void, background: C.accentText, border: "none", borderRadius: 6, padding: "0 0.9rem", cursor: "pointer" }}>
            {loading ? "sucht…" : "Suchen"}
          </button>
        </form>
        {error && <p role="alert" style={{ fontFamily: SERIF, color: C.text }}>{error}</p>}
        {heading && !error && <h2 style={{ fontFamily: SERIF, fontSize: "1.15rem", color: C.textBright }}>{heading}</h2>}
        {passages && passages.length === 0 && !error && <p style={{ fontFamily: SERIF, fontStyle: "italic", color: C.muted }}>Keine Stelle gefunden.</p>}
        <ul style={{ listStyle: "none", padding: 0 }}>
          {(passages ?? []).map(passage => {
            const href = paragraphPermalink(passage.chapter, passage.id);
            return (
              <li key={passage.id} style={{ borderTop: `1px solid ${C.border}`, padding: "0.9rem 0" }}>
                <a href={href} style={{ fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.accentText, textDecoration: "none" }}>
                  {passage.chapterTitle || passage.chapter}
                </a>
                <p style={{ fontFamily: SERIF, fontSize: "1.02rem", lineHeight: 1.5, margin: "0.35rem 0" }}>{passage.text}</p>
                <button
                  type="button"
                  onClick={() => { setQ(passage.text.slice(0, 500)); void search(passage.text.slice(0, 500), passage.id); }}
                  style={{ fontFamily: MONO, fontSize: "0.68rem", color: C.accentText, background: "none", border: "none", padding: 0, cursor: "pointer", minHeight: 44 }}
                >
                  ähnliche Stellen
                </button>
              </li>
            );
          })}
        </ul>
        <SiteFooter c={C} />
      </div>
    </div>
  );
}
