/** Merkzeichen hinter einem Kapiteltitel im Inhalt: gelesen, Lesezeichen, Notiz. */
import { MONO, type Palette } from "@/lib/theme";

export default function ChapterMarks({ C, read = false, bookmarked, noted }: {
  C: Palette; read?: boolean; bookmarked: boolean; noted: boolean;
}) {
  const marks = [read && ["✓", "gelesen"], bookmarked && ["❧", "Lesezeichen"], noted && ["✎", "Notiz"]]
    .filter((m): m is [string, string] => !!m);
  if (marks.length === 0) return null;
  return (
    <span style={{ marginLeft: "0.4rem", flexShrink: 0, fontFamily: MONO, fontSize: "0.75rem", color: C.accentText }}>
      {marks.map(([sign, label]) => (
        <span key={label} role="img" aria-label={label} title={label} style={{ marginRight: "0.25rem" }}>{sign}</span>
      ))}
    </span>
  );
}
