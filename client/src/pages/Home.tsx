/**
 * Startseite: nur noch die Titelseite. Gelesen wird in /werk.
 *
 * Bis Dezember 2026 lag hier zusätzlich eine zweite Desktop-Leseansicht mit
 * Seitenleiste. Ihre Links (`/?chapter=<id>`) führen jetzt nach /werk.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, Compass, Download } from "lucide-react";
import AppFrame from "@/components/AppFrame";
import DailyInsight from "@/components/DailyInsight";
import NewsletterSignup from "@/components/NewsletterSignup";
import { useEbookTheme } from "@/hooks/useEbookTheme";
import { useIsMobile } from "@/hooks/useMobile";
import { useLocale, useT } from "@/i18n";
import { useEncounterCount } from "@/lib/encounterCount";
import { localizeHref } from "@/lib/localePath";
import { watermarkId } from "@/lib/watermark";
import MobileCover from "@/pages/mobile/MobileCover";

export default function Home() {
  const [, navigate] = useLocation();
  const locale = useLocale();
  const isMobile = useIsMobile();
  const [chapter] = useState(() => {
    const id = new URLSearchParams(window.location.search).get("chapter") ?? "";
    return /^[a-z0-9-]+$/.test(id) ? id : null;
  });
  useEffect(() => {
    if (chapter) navigate(localizeHref(`/werk/${chapter}`, locale), { replace: true });
  }, [chapter, locale, navigate]);

  if (chapter) return null;
  return isMobile ? <MobileCover /> : <AppFrame><DesktopCover /></AppFrame>;
}

const SECONDARY = "px-8 py-3 border border-amber-600/50 text-amber-400 hover:bg-amber-600/10 rounded-lg font-medium transition-colors text-sm inline-flex items-center justify-center gap-2";

function DesktopCover() {
  const tr = useT();
  const locale = useLocale();
  const isDark = useEbookTheme();
  const encounters = useEncounterCount();
  const [wm] = useState(watermarkId);

  return (
    // Eigener Scroll-Container: index.css sperrt das Scrollen auf html/body.
    <div
      className={`fixed left-0 right-0 bottom-0 overflow-y-auto ${isDark ? "bg-gradient-to-br from-stone-950 via-stone-900 to-amber-950" : "bg-gradient-to-br from-indigo-950 via-indigo-900 to-stone-900"}`}
      style={{ top: "var(--app-frame-h)" }}
    >
      <div className="min-h-full flex items-center justify-center p-6">
        <div className="max-w-lg w-full panel-appear">
          <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-10 text-center space-y-8">
            <div className="space-y-2">
              <p className="text-amber-400 text-xs tracking-[0.3em] uppercase font-medium">Markus Oehring</p>
              <div className="w-16 h-px bg-amber-500/50 mx-auto" />
            </div>

            <div className="space-y-4">
              {/* 2.6rem passt in den Kasten; bei 3rem bräche „Transformation" mitten im Wort. */}
              <h1 className="text-[2.6rem] font-serif text-white tracking-tight leading-tight [overflow-wrap:normal] hyphens-none">
                {tr("home.titleLine1")}<br />{tr("home.titleLine2")}
              </h1>
              <div className="w-24 h-px bg-gradient-to-r from-transparent via-amber-400 to-transparent mx-auto" />
              <p className="text-stone-300 text-base font-serif italic max-w-sm mx-auto leading-relaxed">{tr("home.subtitle")}</p>
              <p className="text-amber-400/90 text-sm font-serif italic max-w-sm mx-auto leading-relaxed pt-1">{tr("home.growing")}</p>
              {encounters != null && (
                <p className="text-stone-400 text-xs font-serif">{encounters} {tr("home.encounters")}</p>
              )}
            </div>

            <div className="space-y-3 text-stone-400 text-xs">
              <div className="space-y-1">
                <p>{tr("home.band1")}</p>
                <p>{tr("home.band2")}</p>
                <p>{tr("home.band3")}</p>
              </div>
              <div className="w-8 h-px bg-stone-700 mx-auto" />
              <p>März 2026</p>
            </div>

            <div className="flex gap-3 justify-center pt-4">
              {/* amber-700 statt -600: Weiß auf -600 hat nur 3.2:1, WCAG AA verlangt 4.5:1. */}
              <Link
                href={localizeHref("/werk", locale)}
                className="px-8 py-3 bg-amber-700 hover:bg-amber-600 text-white rounded-lg font-medium transition-colors text-sm inline-flex items-center justify-center gap-2"
              >
                <BookOpen size={16} />
                {tr("home.read")}
              </Link>
              <Link href={localizeHref("/erkunden", locale)} className={SECONDARY}>
                <Compass size={16} />
                {tr("home.explore")}
              </Link>
              <a href={`/api/pdf?wm=${encodeURIComponent(wm)}`} className={SECONDARY}>
                <Download size={16} />
                PDF
              </a>
            </div>
            <DailyInsight />
            <NewsletterSignup tone="cover" />
          </div>
          <p className="text-center text-stone-400 text-xs mt-6">© 2026 Markus Oehring. Alle Rechte vorbehalten.</p>
        </div>
      </div>
    </div>
  );
}
