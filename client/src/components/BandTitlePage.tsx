/** Titelseite eines Bandes im Lesemodus: ein ruhiger Halt vor dem Prolog. */
import { MONO, SERIF, type Palette } from "@/lib/theme";
import type { EbookChapter } from "@/lib/werkChunks";
import { titlePageDescription } from "@/lib/parseEbook";

// Keilschrift „𒀭“ (dingir) als Umriss: vielen Geräten fehlt die Schrift, sie zeigen ein Kästchen.
// Aus Noto Sans Cuneiform, SIL Open Font License 1.1.
const DINGIR = "M394 848Q394 751 390 664Q387 577 381 500Q320 579 276 647Q232 715 201 769Q146 680 48 616Q102 585 170 541Q237 497 317 436Q218 449 139 466Q60 482 0 499Q12 442 12 388Q12 334 0 283Q53 298 120 312Q187 327 269 339Q204 291 148 255Q91 219 44 192Q142 127 197 39Q225 88 264 150Q304 211 357 282Q344 195 329 125Q314 55 299 0Q350 12 404 12Q458 12 515 0Q498 62 482 144Q465 225 451 328Q512 277 578 216Q644 155 715 84L733 102Q662 173 602 238Q542 304 490 365Q569 371 658 374Q748 378 848 378V404Q740 404 644 408Q549 412 466 420Q520 485 586 557Q651 629 729 706L711 724Q636 650 567 586Q498 523 435 470Q428 552 424 646Q420 741 420 848Z";

export default function BandTitlePage({ C, chapter, headingFont }: {
  C: Palette; chapter: EbookChapter; headingFont: string;
}) {
  const [, band, title] = chapter.title.match(/^(Band [IVX]+):\s*(.+)$/) ?? [null, "", chapter.title];
  const description = titlePageDescription(chapter.id);
  const rule = (width: number) => (
    <div style={{ width, height: 1, margin: "0 auto 2rem", background: `linear-gradient(to right, transparent, ${C.accentText}, transparent)`, opacity: 0.5 }} />
  );
  return (
    <header
      className="mobile-fade-in"
      style={{
        // Kopfleiste, Seitenrand und Blätter-Knöpfe abgezogen: „Weiter“ bleibt ohne Scrollen sichtbar.
        minHeight: "calc(100dvh - var(--bridge-h, 0px) - 44px - 14rem)", boxSizing: "border-box", padding: "1rem 0.5rem",
        display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center",
      }}
    >
      <svg aria-hidden="true" viewBox="0 0 848 848" style={{ height: "2.4rem", margin: "0 auto 1.8rem", fill: C.accentText, opacity: 0.55 }}><path d={DINGIR} /></svg>
      <h1 style={{ margin: 0, fontWeight: 400 }}>
        {band && (
          <span style={{ display: "block", marginBottom: "2rem", fontFamily: MONO, fontSize: "0.7rem", letterSpacing: "0.4em", textIndent: "0.4em", textTransform: "uppercase", color: C.accentText }}>
            {band}<span className="sr-only">: </span>
          </span>
        )}
        <span style={{ display: "block", fontFamily: headingFont, fontSize: "clamp(1.8rem, 6vw, 2.4rem)", lineHeight: 1.25, color: C.textBright }}>{title}</span>
      </h1>
      {chapter.subtitle && (
        <p style={{ margin: "1rem 0 2rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "1.1rem", lineHeight: 1.5, color: C.textDim }}>{chapter.subtitle}</p>
      )}
      {description && (
        <>
          {rule(64)}
          <p style={{ margin: "0 auto", maxWidth: "24rem", fontFamily: SERIF, fontSize: "0.95rem", lineHeight: 1.8, color: C.textDim }}>{description}</p>
        </>
      )}
    </header>
  );
}
