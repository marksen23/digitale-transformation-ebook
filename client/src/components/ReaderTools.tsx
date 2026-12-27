/**
 * ReaderTools — Vorlesen, Lesezeichen und Notiz unter dem Kapiteltitel.
 *
 * Pause bleibt beim Scrollen über das Reader-Chrome in WerkPage erreichbar;
 * hier stehen die Dinge, die man einmal einstellt.
 */
import { useState } from "react";
import { MONO, RADIUS, SERIF, SERIF_BODY, type Palette } from "@/lib/theme";
import type { AudioPlayerAPI } from "@/hooks/useAudioPlayer";

const RATES = [0.8, 1, 1.25, 1.5];

export default function ReaderTools({
  C, audio, canSpeak, bookmarked, onBookmark, note, onNote, saveFailed,
}: {
  C: Palette;
  audio: AudioPlayerAPI;
  /** In der Übersetzung aus: die Stimme liest nur das deutsche Original. */
  canSpeak: boolean;
  bookmarked: boolean;
  onBookmark: () => void;
  note: string;
  onNote: (text: string) => void;
  saveFailed: boolean;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const button = (active = false): React.CSSProperties => ({
    fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.06em",
    color: C.accentText, background: active ? `${C.accent}1f` : "none",
    border: `1px solid ${C.border}`, borderRadius: RADIUS.button,
    padding: "0 0.75rem", minHeight: 36, cursor: "pointer",
  });

  return (
    <div style={{ marginTop: "0.7rem" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
        {canSpeak && audio.hasAudio && (
          <button type="button" onClick={audio.toggle} style={button(audio.playing)}>
            {audio.playing ? "❚❚ Pause" : "▶ Vorlesen"}
          </button>
        )}
        {canSpeak && audio.hasAudio && (
          <button
            type="button"
            onClick={() => audio.setRate(RATES[(RATES.indexOf(audio.rate) + 1) % RATES.length])}
            aria-label={`Lesetempo ${String(audio.rate).replace(".", ",")}-fach, ändern`}
            style={button()}
          >
            {String(audio.rate).replace(".", ",")}×
          </button>
        )}
        <button type="button" onClick={onBookmark} aria-pressed={bookmarked} style={button(bookmarked)}>
          {bookmarked ? "Lesezeichen gesetzt" : "Lesezeichen"}
        </button>
        <button type="button" onClick={() => setNoteOpen(o => !o)} aria-expanded={noteOpen} style={button(!!note)}>
          {note ? "Notiz lesen" : "Notiz"} {noteOpen ? "▴" : "▾"}
        </button>
      </div>

      {canSpeak && audio.ttsUnavailable && (
        <p role="status" style={{ margin: "0.5rem 0 0", fontFamily: SERIF, fontSize: "0.85rem", color: C.textDim }}>
          Die Sprachausgabe dieses Geräts antwortet nicht. Oft hilft es, die Seite direkt im Browser statt in der installierten App zu öffnen.
        </p>
      )}

      {noteOpen && (
        // Wischen im Textfeld darf nicht blättern, sonst ist das Kapitel weg.
        <div onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()} style={{ marginTop: "0.6rem" }}>
          <textarea
            value={note}
            onChange={e => onNote(e.target.value)}
            aria-label="Notiz zu diesem Kapitel"
            placeholder="Deine Notiz zu diesem Kapitel"
            rows={4}
            style={{
              width: "100%", boxSizing: "border-box", resize: "vertical",
              fontFamily: SERIF_BODY, fontSize: "1rem", lineHeight: 1.55,
              color: C.text, background: C.surface,
              border: `1px solid ${C.border}`, borderRadius: RADIUS.button, padding: "0.7rem 0.8rem",
            }}
          />
          <p role={saveFailed ? "alert" : undefined} style={{ margin: "0.25rem 0 0", fontFamily: SERIF, fontSize: "0.8rem", color: saveFailed ? C.accentText : C.muted }}>
            {saveFailed
              ? "Dieser Browser speichert die Notiz nicht. Kopiere sie, bevor du die Seite verlässt."
              : "Bleibt nur in diesem Browser."}
          </p>
        </div>
      )}
    </div>
  );
}
