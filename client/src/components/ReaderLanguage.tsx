/**
 * ReaderLanguage — Sprachwahl unter dem Kapiteltitel und der Stand der
 * maschinellen Übersetzung.
 */
import { READER_LANGUAGES, type ChapterTranslation } from "@/lib/chapterTranslation";
import { MONO, RADIUS, SERIF, type Palette } from "@/lib/theme";

export default function ReaderLanguage({ C, language, onLanguage, translatable, showOriginal, onShowOriginal, translation }: {
  C: Palette;
  language: string;
  onLanguage: (code: string) => void;
  translatable: boolean;
  showOriginal: boolean;
  onShowOriginal: (show: boolean) => void;
  translation: ChapterTranslation;
}) {
  const control: React.CSSProperties = {
    fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.06em", color: C.accentText,
    background: "none", border: `1px solid ${C.border}`, borderRadius: RADIUS.button,
    padding: "0 0.75rem", minHeight: 36, cursor: "pointer",
  };
  const label = READER_LANGUAGES.find(l => l.code === language)?.label ?? language;
  const { done, total, complete, error } = translation;
  const status = !translatable ? "Glossar und Literaturverzeichnis gibt es nur auf Deutsch."
    : showOriginal ? "Du liest das deutsche Original."
    : complete ? "Maschinell übersetzt. Resonanzen, Glossar und Vorlesen gibt es im Original."
    : total > 1 ? `Übersetzung läuft, Abschnitt ${Math.min(done + 1, total)} von ${total} …`
    : "Übersetzung läuft …";

  return (
    <div style={{ marginTop: "0.45rem" }}>
      <select
        aria-label="Sprache des Kapitels" value={language} onChange={e => onLanguage(e.target.value)}
        style={{ ...control, background: C.surface }}
      >
        {READER_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
      {language !== "de" && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.6rem", marginTop: "0.5rem" }}>
          <span role={error && !showOriginal ? "alert" : "status"} style={{ fontFamily: SERIF, fontSize: "0.88rem", color: C.textDim }}>
            {error && !showOriginal ? error : status}
          </span>
          {error && !showOriginal && <button type="button" onClick={translation.retry} style={control}>Erneut versuchen</button>}
          {translatable && (
            <button type="button" onClick={() => onShowOriginal(!showOriginal)} style={control}>
              {showOriginal ? `Übersetzung zeigen: ${label}` : "Original zeigen"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
