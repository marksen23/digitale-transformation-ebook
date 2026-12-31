/**
 * WerkPage (/werk/:chapter?) — Lesemodus für den Buchtext, mit
 * Passage-Resonanz-Hook (Tier-1-3-Roadmap, Feature A).
 *
 * Rendert ebook_structured.json kapitelweise, jeder Absatz hat eine
 * stabile chunkId (kapitelweise vom Server, ohne Embedding-Vektoren). Bei Text-Selektion erscheint
 * ein floating Action-Button "◇ Resonanz erzeugen", der das
 * PassageResonanzModal öffnet. Klick → /api/passage-resonanz, ~10s,
 * Eintrag landet im Korpus.
 *
 * Reverse-Lookup: Passagen mit existierenden Resonanzen (via
 * resonanzen-index.json, passage_chunk_id) zeigen am rechten Rand
 * einen ◇N-Indikator. Klick auf den Indikator klappt eine Mini-Liste
 * der zugehörigen Resonanzen unter dem Absatz aus.
 */
import { Mic, MicOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, Link } from "wouter";
import { useLocaleRouteParams } from "@/lib/localePath";
import { SEMANTIC, SERIF, SERIF_BODY, MONO, C_DARK, C_LIGHT, PAPER, TRACKED, ORNAMENT, MAX_WIDTH, RADIUS, TRANSITION, type Palette } from "@/lib/theme";
import { useTheme } from "@/contexts/ThemeContext";
import SectionLabel from "@/components/SectionLabel";
import SiteFooter from "@/components/SiteFooter";
import { loadResonanzenIndexLazy, broadcastIndexStale, type ResonanzEntry } from "@/lib/resonanzenIndex";
import { loadErkenntnisse, type Erkenntnis } from "@/lib/erkenntnisse";
import { isBandTitle, readingOrder, resolveWerkChapter, resolveWerkPage } from "@/lib/werkRoute";
import { isTranslatable, useChapterTranslation, useReaderLanguage } from "@/lib/chapterTranslation";
import {
  citeStelle, erkenntnisseByChunk, fallbackParagraphId, paragraphAnchor, paragraphPermalink, threadsByChunk,
  type MarginErkenntnis, type MarginThread,
} from "@/lib/marginNotes";
import WerkMargin, { type MarginRow } from "@/components/WerkMargin";
import { useIsMobile } from "@/hooks/useMobile";
import { track as trackTrajectory } from "@/lib/trajectory";
import WeiterdenkenThread from "@/components/WeiterdenkenThread";
import { extractClosingQuestion } from "@/lib/closingQuestion";
import {
  useReadingSettings, bodyFont, headingFont, type ReadingFont, type ReadingSettings,
  FONT_SCALE_MIN, FONT_SCALE_MAX, MEASURE_MIN, MEASURE_MAX,
} from "@/lib/readingSettings";
import {
  type EbookFile, type WerkChunk,
  chapterBlocks, loadWerkChapterChunks,
} from "@/lib/werkChunks";
import BandTitlePage from "@/components/BandTitlePage";
import ChapterMarks from "@/components/ChapterMarks";
import GlossaryNote from "@/components/GlossaryNote";
import PublicNotice from "@/components/PublicNotice";
import ReaderLanguage from "@/components/ReaderLanguage";
import ReaderTools from "@/components/ReaderTools";
import ShortcutsPanel from "@/components/ShortcutsPanel";
import { toggleGlobalTheme } from "@/lib/globalTheme";
import { readerAction, type ReaderAction } from "@/lib/readerShortcuts";
import { leadSegments, markFirstTerms, parseGlossaryEntries, separateGlossaryEntries, type TextSegment } from "@/lib/glossary";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { useSpeechRecognition } from "@/hooks/useSpeech";
import { READ_THRESHOLD, isAutoReadable, useReadingMarks } from "@/lib/readingProgress";
import MobileIndexOverlay from "@/pages/mobile/MobileIndexOverlay";
import MobileSearchOverlay from "@/pages/mobile/MobileSearchOverlay";

// Echte Begriffs-Labels — nur diese darf die "Aus dem Begriffsnetz"-Randnotiz
interface CitedSelection {
  chunkId: string;
  text: string;
  chapterTitle: string;
}

// ─── Page ────────────────────────────────────────────────────────────────

export default function WerkPage() {
  const { theme } = useTheme();
  const C: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  const isDark = theme === "dark";
  const { settings: reading, update: updateReading, reset: resetReading } = useReadingSettings();
  const readBodyFont = bodyFont(reading);
  const readHeadingFont = headingFont(reading);

  // D2: Reading-Modus bekommt Pergament-warmen Hintergrund + ruhige Tinte.
  // Wird beim Mount auf <html> gesetzt und beim Unmount restauriert, damit
  // andere Pages ihren stone-Hintergrund behalten.
  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = isDark ? PAPER.warmDark : PAPER.warmLight;
    return () => { document.body.style.background = prev; };
  }, [isDark]);
  const params = useLocaleRouteParams("/werk/:chapter?");
  const [, navigate] = useLocation();
  // Desktop-Pendant zu MobileReaders eigenem Chrome (Redesign Phase 2):
  // AppFrame ist auf /werk jetzt auf jeder Bildschirmgröße unterdrückt, das
  // Desktop-Reader-Chrome unten übernimmt ≡-Menü + Suche als Fluchtweg.
  const [desktopIndexOpen, setDesktopIndexOpen] = useState(false);
  const [desktopSearchOpen, setDesktopSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);

  const [ebook, setEbook] = useState<EbookFile | null>(null);
  const [chunkState, setChunkState] = useState<{ id: string; chunks: WerkChunk[] } | null>(null);
  const [resonanzen, setResonanzen] = useState<ResonanzEntry[] | null>(null);
  const [erkenntnisse, setErkenntnisse] = useState<Erkenntnis[]>([]);
  const [marginOpen, setMarginOpen] = useState(false);
  const isMobile = useIsMobile();
  const [selection, setSelection] = useState<CitedSelection | null>(null);
  const [expandedChunk, setExpandedChunk] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatQuestion, setChatQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState<{ q: string; a: string }[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    fetch("/ebook_structured.json").then(r => r.json()).then(setEbook).catch(() => null);
    loadResonanzenIndexLazy().then(idx => idx && setResonanzen(idx.entries));
    loadErkenntnisse().then(setErkenntnisse);
    // S1: Auto-Refresh nach Admin-Mutationen (z.B. Passage-Resonanz wurde
    // im selben Browser-Window erzeugt oder gelöscht).
    const onStale = () => {
      loadResonanzenIndexLazy().then(idx => idx && setResonanzen(idx.entries));
    };
    if (typeof window !== "undefined") {
      window.addEventListener("resonanzen-index-stale", onStale);
      return () => window.removeEventListener("resonanzen-index-stale", onStale);
    }
  }, []);

  // Map chunkId → Einträge, die an dieser Werk-Stelle andocken. Zwei Arten von
  // Anschlussstellen (Roadmap „Das wachsende Werk", Phase 2):
  //   1. Direkte Passage-Resonanzen   — contextMeta.passage_chunk_id
  //   2. RAG-Anschlussstellen         — contextMeta.werk_passages[].id
  //      (Dialog/Weiterdenken zogen diese Passage als Werk-Kontext heran →
  //      sichtbar machen, WO im Werk sich Gedanken weiterspinnen).
  const resonanzenByChunk = useMemo(() => {
    const map = new Map<string, ResonanzEntry[]>();
    if (!resonanzen) return map;
    const pushOnce = (cid: string, e: ResonanzEntry) => {
      if (!cid) return;
      const arr = map.get(cid);
      if (arr) { if (!arr.some(x => x.id === e.id)) arr.push(e); }
      else map.set(cid, [e]);
    };
    for (const e of resonanzen) {
      const cid = e.contextMeta?.passage_chunk_id;
      if (typeof cid === "string") pushOnce(cid, e);
      const wp = e.contextMeta?.werk_passages;
      if (Array.isArray(wp)) {
        for (const p of wp) {
          const pid = (p as { id?: unknown })?.id;
          if (typeof pid === "string") pushOnce(pid, e);
        }
      }
    }
    return map;
  }, [resonanzen]);

  const marginErkenntnisse = useMemo(() => erkenntnisseByChunk(resonanzen ?? [], erkenntnisse), [resonanzen, erkenntnisse]);
  const marginThreads = useMemo(() => threadsByChunk(resonanzen ?? []), [resonanzen]);

  // Aktuelles Kapitel — Default: letztes gelesenes (localStorage) oder erstes mit Inhalt.
  const currentChapter = useMemo(() => {
    if (!ebook) return null;
    const wanted = params?.chapter;
    if (wanted) {
      const ch = resolveWerkPage(ebook.chapters, wanted);
      if (ch) return ch;
    }
    // Auto-Resume: zuletzt gelesenes Kapitel wiederherstellen
    try {
      // Wer nur die frühere Desktop-Ansicht kannte, macht bei deren letztem Kapitel weiter.
      const last = localStorage.getItem("werk:lastChapter")
        ?? String(JSON.parse(localStorage.getItem("ebook-chapter") ?? '""'));
      const ch = last ? resolveWerkChapter(ebook.chapters, last) : null;
      if (ch?.content && ch.content.length >= 200) return ch;
    } catch {}
    return ebook.chapters.find(c => c.content && c.content.length >= 200) ?? null;
  }, [ebook, params?.chapter]);

  const onTitlePage = !!currentChapter && isBandTitle(currentChapter.id);

  // Chunks für das aktuelle Kapitel — nur dessen Text, nicht die Embeddings.
  useEffect(() => {
    if (!currentChapter || onTitlePage) return;
    let cancelled = false;
    loadWerkChapterChunks(currentChapter.id).then(list => {
      if (!cancelled) setChunkState({ id: currentChapter.id, chunks: list ?? [] });
    });
    return () => { cancelled = true; };
  }, [currentChapter?.id, onTitlePage]);

  const chapterChunks = useMemo(() => {
    if (!currentChapter || chunkState?.id !== currentChapter.id) return [];
    return [...chunkState.chunks].sort((a, b) => a.position - b.position);
  }, [currentChapter, chunkState]);

  // Anzeige kommt aus dem Buchtext, die Chunks liefern nur die Anker. Blöcke
  // ohne Chunk (Überschriften, kurze Einträge) bekommen eine Id am Wortlaut.
  const blocks = useMemo(() => {
    if (!currentChapter) return [];
    const seen = new Map<string, number>();
    const content = currentChapter.id === "glossar" ? separateGlossaryEntries(currentChapter.content) : currentChapter.content;
    return chapterBlocks(content, chapterChunks).map(block => {
      const base = block.chunkId ?? fallbackParagraphId(currentChapter.id, block.text);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { ...block, id: n === 0 ? base : `${base}-${n + 1}` };
    });
  }, [currentChapter, chapterChunks]);

  // Übersetzung. Sie wartet auf die Chunks, weil erst die den Text in Absätze
  // teilen: die Bände stehen im Buch als ein Absatz pro Kapitel.
  const [language, setLanguage] = useReaderLanguage();
  const [originalOf, setOriginalOf] = useState<string | null>(null);
  const showOriginal = !!currentChapter && originalOf === currentChapter.id;
  const translatable = !!currentChapter && isTranslatable(currentChapter.id);
  const translated = language !== "de" && translatable && !showOriginal;
  const translation = useChapterTranslation(
    translated && chunkState?.id === currentChapter?.id ? blocks : null,
    language, currentChapter?.id ?? "", currentChapter?.title ?? "",
  );
  // Solange noch Abschnitte fehlen, ist das Ende der Seite nicht das des Kapitels.
  const partialRef = useRef(false);
  partialRef.current = translated && !translation.complete;

  // Glossar-Begriffe im Text; im Glossar selbst nur das Stichwort hervorgehoben.
  const glossary = useMemo(
    () => parseGlossaryEntries(ebook?.chapters.find(c => c.id === "glossar")?.content ?? ""),
    [ebook],
  );
  const segmentsById = useMemo(() => {
    const id = currentChapter?.id;
    if (!id || id === "literatur") return new Map<string, TextSegment[]>();
    const terms = glossary.map(e => e.term);
    const paragraphs = blocks.filter(b => b.kind === "paragraph");
    const marked = id === "glossar"
      ? paragraphs.map(b => leadSegments(b.text, terms))
      : markFirstTerms(paragraphs.map(b => b.text), terms);
    return new Map(paragraphs.map((b, i) => [b.id, marked[i]]));
  }, [blocks, glossary, currentChapter?.id]);
  const [openTerm, setOpenTerm] = useState<{ term: string; anchor: HTMLElement } | null>(null);
  const closeTerm = useCallback(() => setOpenTerm(null), []);
  const openEntry = openTerm ? glossary.find(e => e.term === openTerm.term) : undefined;
  useEffect(() => { setOpenTerm(null); }, [currentChapter?.id, translated]);

  // ?chunk= aus älteren Links wird zum Absatz-Permalink. Der Hash bleibt.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const chunk = sp.get("chunk");
    const from = sp.get("fromConcept");
    if (!chunk && !from) return;
    sp.delete("chunk"); sp.delete("fromConcept");
    const qs = sp.toString();
    const hash = chunk ? `#${paragraphAnchor(chunk)}` : window.location.hash;
    window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : "") + hash);
  }, []);

  const jumpedRef = useRef<string | null>(null);
  useEffect(() => {
    if (chapterChunks.length === 0) return;
    const id = window.location.hash.replace(/^#/, "");
    if (!id.startsWith("absatz-")) return;
    // In der Übersetzung kommt der Absatz später; dann einmal springen, nicht bei jedem Abschnitt.
    const visit = `${currentChapter?.id}#${id}`;
    if (translated && jumpedRef.current === visit) return;
    const target = document.getElementById(id);
    if (!target) return;
    jumpedRef.current = visit;
    target.scrollIntoView({ block: "start" });
  }, [chapterChunks.length, currentChapter?.id, translated, translation.done]);

  // Auto-Resume: letztes gelesenes Kapitel in localStorage merken und beim
  // nächsten Öffnen von /werk (ohne explizite Chapter-ID) wiederherstellen.
  useEffect(() => {
    // Auf einer Titelseite geht es beim nächsten Mal mit dem Prolog weiter.
    const readable = ebook && currentChapter ? resolveWerkChapter(ebook.chapters, currentChapter.id) : null;
    if (!readable) return;
    try { localStorage.setItem("werk:lastChapter", readable.id); } catch {}
  }, [ebook, currentChapter?.id]);

  // Tastenkürzel. Was eine Taste tut, steht weiter unten in `runActionRef`,
  // weil Nachbarkapitel und Lesemarken erst dort feststehen.
  const runActionRef = useRef<(action: ReaderAction) => void>(() => {});
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = readerAction(e);
      if (!action) return;
      e.preventDefault();
      runActionRef.current(action);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Eigener Scroll-Container — die App-weite index.css setzt overflow:hidden
  // auf html/body/#root (Reader-Vollbild-UX, kein Mobile-Overscroll). Reine
  // Flow-Seiten würden sonst geclippt + „eingefroren". Wir scrollen also IN
  // diesem Ref, nicht auf window.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Swipe-Navigation: horizontaler Touch → vorheriges/nächstes Kapitel.
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  // Reading-Progress-Bar: Scroll-Position im aktuellen Kapitel (0–1).
  const [scrollPct, setScrollPct] = useState(0);
  const { completed, bookmarks, notes, saveFailed, markComplete, markBookmark, writeNote } = useReadingMarks();
  // Pro Kapitelbesuch höchstens einmal automatisch: Wer die Markierung
  // zurücknimmt, soll sie beim nächsten Scrollen nicht wiederbekommen.
  const autoReadRef = useRef<string | null>(null);
  const currentIdRef = useRef<string | null>(null);
  currentIdRef.current = currentChapter?.id ?? null;

  // Vorlesen: ein Absatz nach dem anderen, Reihenfolge wie `blocks`.
  const spokenTexts = useMemo(() => blocks.map(block => block.text), [blocks]);
  const [spokenIdx, setSpokenIdx] = useState(-1);
  const audio = useAudioPlayer(translated || onTitlePage ? null : currentChapter?.id ?? null, "female", {
    plainParagraphs: spokenTexts, onParaChange: setSpokenIdx,
  });
  const spokenId = audio.playing && spokenIdx >= 0 ? blocks[spokenIdx]?.id : undefined;
  useEffect(() => {
    if (!spokenId) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(paragraphAnchor(spokenId))?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  }, [spokenId]);
  // Beim Kapitelwechsel beginnt das Vorlesen wieder oben.
  useEffect(() => { setSpokenIdx(-1); autoReadRef.current = null; }, [currentChapter?.id]);
  // Refs für Tastaturnavigation (prevCh/nextCh sind nach dem Early-Return — Refs überbrücken das).

  // Standard-eBook-Verhalten: bei Kapitelwechsel an den Seitenanfang scrollen
  // (sonst bleibt man mitten im neuen Kapitel hängen — „läuft nicht rund").
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    setScrollPct(0);
  }, [currentChapter?.id]);

  // /werk/glossar?begriff=… springt zum Eintrag. Steht nach dem Sprung an den
  // Seitenanfang; der Parameter fällt weg, sobald die Absatz-Ids feststehen.
  useEffect(() => {
    if (currentChapter?.id !== "glossar") return;
    const url = new URL(window.location.href);
    const term = url.searchParams.get("begriff");
    const hit = term ? blocks.find(b => b.text.startsWith(`${term} `)) : undefined;
    if (!hit) return;
    document.getElementById(paragraphAnchor(hit.id))?.scrollIntoView({ block: "start" });
    if (chapterChunks.length === 0) return;
    url.searchParams.delete("begriff");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }, [currentChapter?.id, blocks, chapterChunks.length]);

  // Reading-Progress-Bar: Scroll-Position in 0–1. Der Container existiert erst,
  // wenn das Buch geladen ist; ohne `ready` hing der Listener nie.
  const ready = ebook !== null;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onScroll() {
      if (!el) return;
      const pct = el.scrollHeight > el.clientHeight
        ? el.scrollTop / (el.scrollHeight - el.clientHeight)
        : 0;
      setScrollPct(Math.min(1, Math.max(0, pct)));
      closeTerm();
      // Hier und nicht in einem Effect auf scrollPct: der trüge beim Blättern
      // den alten Stand ins neue Kapitel und markierte es ungelesen als gelesen.
      const id = currentIdRef.current;
      if (id && !partialRef.current && pct >= READ_THRESHOLD && autoReadRef.current !== id && isAutoReadable(id) && !isBandTitle(id)) {
        autoReadRef.current = id;
        markComplete(id, true);
      }
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [ready, markComplete, closeTerm]);

  const marginRows = useMemo((): MarginRow[] => {
    if (!currentChapter) return [];
    return blocks.filter(block => block.kind === "paragraph").map(para => ({
      anchor: paragraphAnchor(para.id),
      text: para.text,
      cite: citeStelle({
        text: para.text,
        chapterTitle: currentChapter.title,
        url: paragraphPermalink(currentChapter.id, para.id, typeof window !== "undefined" ? window.location.origin : ""),
      }),
      resonanzCount: resonanzenByChunk.get(para.id)?.length ?? 0,
      erkenntnisse: marginErkenntnisse.get(para.id) ?? [],
      threads: marginThreads.get(para.id) ?? [],
    }));
  }, [currentChapter, blocks, resonanzenByChunk, marginErkenntnisse, marginThreads]);

  // Selection-Handler. selectionchange statt mouseup: auf dem Telefon ändern die
  // Anfasser die Auswahl, ohne dass ein touchend ankommt. Solange das Modal offen
  // ist, gilt die Stelle, mit der es geöffnet wurde.
  useEffect(() => {
    if (modalOpen) return;
    let timer = 0;
    let lastTracked = "";
    function read() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) { setSelection(null); return; }
      const text = sel.toString().trim();
      if (text.length < 20) { setSelection(null); return; }
      // Der Absatz am Anfang der Auswahl, sonst der am Ende: kurze Absätze sind
      // keine eigene Stelle. Ist ein ganzer Absatz markiert, ist er selbst der Knoten.
      const chunkOf = (node: Node | null) =>
        (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-chunk-id]")?.dataset.chunkId;
      const cid = chunkOf(sel.anchorNode) ?? chunkOf(sel.focusNode);
      if (!cid) { setSelection(null); return; }
      setSelection({ chunkId: cid, text, chapterTitle: currentChapter?.title ?? "" });
      if (text === lastTracked) return;
      lastTracked = text;
      try { trackTrajectory({ type: "passage-select", chunkId: cid, text }); } catch {}
    }
    function onChange() {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 250);
    }
    document.addEventListener("selectionchange", onChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [currentChapter, modalOpen]);

  async function askChapterQuestion() {
    const q = chatQuestion.trim();
    if (!q || !currentChapter || chatLoading) return;
    setChatQuestion("");
    setChatLoading(true);
    setChatHistory(prev => [...prev, { q, a: "" }]);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          chapterId: currentChapter.id,
          chapterTitle: currentChapter.title,
          chapterContent: currentChapter.content,
        }),
      });
      const data = await res.json();
      const answer = data.error
        ? (res.status === 429 ? `⏱ ${data.error}` : `Fehler: ${data.error}`)
        : data.answer;
      setChatHistory(prev => { const c = [...prev]; c[c.length - 1].a = answer; return c; });
    } catch {
      setChatHistory(prev => { const c = [...prev]; c[c.length - 1].a = "Verbindungsfehler. Bitte versuche es erneut."; return c; });
    } finally {
      setChatLoading(false);
    }
  }

  if (!ebook) {
    return <div className="loading-pulse" style={{ padding: "2rem", fontFamily: SERIF, fontStyle: "italic", color: C.muted }}>lädt …</div>;
  }

  // Nur Kapitel mit Inhalt im Navigations-Sidebar listen
  const tocChapters = ebook.chapters.filter(c => c.content && c.content.length >= 200);

  // Lineares Blättern (Standard-eBook): vorheriges / nächstes Kapitel.
  const pages = readingOrder(ebook.chapters);
  const pageIdx = pages.findIndex(c => c.id === currentChapter?.id);
  const prevCh = pageIdx > 0 ? pages[pageIdx - 1] : null;
  const nextCh = pageIdx >= 0 && pageIdx < pages.length - 1 ? pages[pageIdx + 1] : null;
  const toggleRead = () => {
    if (!currentChapter) return;
    autoReadRef.current = currentChapter.id;
    markComplete(currentChapter.id, !completed.includes(currentChapter.id));
  };
  runActionRef.current = action => {
    // Unter einem offenen Fenster soll nichts umblättern.
    if (modalOpen || chatOpen || desktopIndexOpen || desktopSearchOpen || marginOpen || shortcutsOpen) return;
    switch (action) {
      case "prev": if (prevCh) navigate(`/werk/${prevCh.id}`); break;
      case "next": if (nextCh) navigate(`/werk/${nextCh.id}`); break;
      case "search": setDesktopSearchOpen(true); break;
      case "bookmark": if (currentChapter && !onTitlePage) markBookmark(currentChapter.id, !bookmarks.includes(currentChapter.id)); break;
      case "read": if (currentChapter && !onTitlePage && isAutoReadable(currentChapter.id)) toggleRead(); break;
      case "theme": toggleGlobalTheme(); break;
      case "enkidu": navigate("/enkidu"); break;
      case "graph": navigate("/begriffsnetz"); break;
      case "help": setShortcutsOpen(true); break;
    }
  };

  return (
    <div
      ref={scrollRef}
      data-scroll
      style={{
        position: "fixed", top: "var(--bridge-h, 0px)", left: 0, right: 0, bottom: 0,
        overflowY: "auto", WebkitOverflowScrolling: "touch",
        background: isDark ? PAPER.warmDark : PAPER.warmLight,
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
      onTouchStart={e => {
        const t = e.touches[0];
        touchStartRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={e => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || window.getSelection()?.isCollapsed === false) return; // Markieren ist kein Blättern
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
        if (dx < 0 && nextCh) navigate(`/werk/${nextCh.id}`);
        if (dx > 0 && prevCh) navigate(`/werk/${prevCh.id}`);
      }}
    >
    {/* Redesign Phase 2: eigenes schlankes Reader-Chrome statt AppFrames
        Werkzeugleiste (die ist auf /werk jetzt auf jeder Bildschirmgröße
        unterdrückt) — ❦ führt heim, ≡ öffnet dieselbe Vier-Cluster-
        Übersicht + Suche, die Mobile schon nutzt. */}
    <div style={{
      position: "sticky", top: 0, zIndex: 50, height: 44,
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "0 1rem", gap: "0.5rem",
      background: isDark ? "rgba(12,10,9,0.82)" : "rgba(250,250,249,0.82)",
      backdropFilter: "blur(14px) saturate(140%)", WebkitBackdropFilter: "blur(14px) saturate(140%)",
      borderBottom: `1px solid ${C.border}`,
    }}>
      <Link
        href="/"
        aria-label="Zur Werk-Hauptseite"
        style={{
          display: "flex", alignItems: "center", gap: "0.45rem",
          fontFamily: MONO, fontSize: "0.6rem", letterSpacing: TRACKED.classic,
          color: C.accentText, textTransform: "uppercase", textDecoration: "none",
          padding: "0.35rem 0.4rem", borderRadius: RADIUS.button,
          minWidth: 0, overflow: "hidden", whiteSpace: "nowrap",
        }}
      >
        <span style={{ fontSize: "0.95rem", lineHeight: 1, transform: "translateY(0.04em)", display: "inline-block" }}>{ORNAMENT.leaf}</span>
        <span>Resonanzvernunft</span>
      </Link>
      <div style={{ display: "flex", gap: "0.4rem", flexShrink: 0 }}>
        {/* Pause muss beim Scrollen erreichbar bleiben. */}
        {audio.playing && (
          <button
            type="button" onClick={audio.pause} aria-label="Vorlesen anhalten"
            style={{
              fontFamily: MONO, fontSize: "0.7rem", color: C.accentText, background: `${C.accent}1f`,
              border: `1px solid ${C.border}`, width: 32, height: 32, cursor: "pointer", padding: 0,
              borderRadius: RADIUS.button, display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >❚❚</button>
        )}
        <button
          type="button" onClick={() => toggleGlobalTheme()}
          aria-label={isDark ? "Hell-Modus" : "Dunkel-Modus"} title={isDark ? "Hell-Modus" : "Dunkel-Modus"}
          style={{
            fontFamily: MONO, fontSize: "0.85rem", color: C.accentText, background: "transparent",
            border: `1px solid ${C.border}`, width: 32, height: 32, cursor: "pointer", padding: 0,
            borderRadius: RADIUS.button, display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >{isDark ? "☉" : "☾"}</button>
        {!onTitlePage && <button
          type="button" onClick={() => setChatOpen(true)} aria-label="Frage zum Kapitel"
          style={{
            fontFamily: MONO, fontSize: "0.85rem", color: C.accentText, background: "transparent",
            border: `1px solid ${C.border}`, width: 32, height: 32, cursor: "pointer", padding: 0,
            borderRadius: RADIUS.button, display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >?</button>}
        <button
          type="button" onClick={() => setDesktopIndexOpen(true)} aria-label="Menü"
          style={{
            fontFamily: MONO, fontSize: "0.85rem", color: C.text, background: "transparent",
            border: `1px solid ${C.border}`, width: 32, height: 32, cursor: "pointer", padding: 0,
            borderRadius: RADIUS.button, display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >≡</button>
      </div>
    </div>
    {/* Reading-Progress-Bar — 2px Linie unter dem Header */}
    <div style={{ position: "sticky", top: 44, zIndex: 49, height: 2, background: C.border }}>
      <div style={{ height: "100%", width: `${scrollPct * 100}%`, background: C.accentText, transition: "width 0.1s linear" }} />
    </div>
    <div className="werk-page" style={{ maxWidth: MAX_WIDTH.reader, margin: "0 auto", padding: "1.5rem", color: isDark ? PAPER.inkDark : PAPER.inkLight, fontFamily: SERIF }}>
      <style>{`
        .werk-page .werk-grid { display: grid; grid-template-columns: minmax(0, 1fr) 200px; gap: 2.5rem; align-items: start; }
        .werk-page .werk-toc { position: sticky; top: calc(44px + 1rem); max-height: calc(100vh - 44px - 2rem); overflow-y: auto; padding-left: 1rem; border-left: 1px solid currentColor; opacity: 0.7; }
        @media (max-width: 768px) {
          .werk-page .werk-grid { grid-template-columns: 1fr; gap: 1.2rem; }
          .werk-page .werk-toc { position: static; max-height: 220px; padding-left: 0; border-left: none; border-top: 1px solid currentColor; padding-top: 0.7rem; opacity: 0.6; order: 2; }
        }
      `}</style>
      <div className="werk-grid">
        {/* ── Main Reading Column — klassische Buchsatz-Breite 36rem ── */}
        <article style={{ minWidth: 0, maxWidth: `${reading.measure}rem`, marginLeft: "auto", marginRight: "auto", ...(onTitlePage && { width: "100%" }) }}>
          {onTitlePage && currentChapter ? <BandTitlePage key={currentChapter.id} C={C} chapter={currentChapter} headingFont={readHeadingFont} /> : <>
          <header style={{ marginBottom: "1.5rem", borderBottom: `1px solid ${C.border}`, paddingBottom: "1rem" }}>
            <div style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.15em", textTransform: "uppercase", color: C.muted, marginBottom: "0.3rem" }}>
              {currentChapter?.partTitle ?? ebook.meta.title}
            </div>
            <h1 style={{ margin: 0, fontFamily: readHeadingFont, fontSize: "1.8rem", color: C.textBright, lineHeight: 1.2 }}>
              {currentChapter?.title ?? "Werk"}
            </h1>
            {currentChapter?.subtitle && (
              <p style={{ marginTop: "0.3rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "1rem", color: C.textDim }}>
                {currentChapter.subtitle}
              </p>
            )}
            {/* D3: Werkzeug-Dropdown statt permanent sichtbarer Links —
                ein dezenter Italic-Link „Werkzeuge ▾", aufgeklappt:
                PDF, Quer-Links, Sprache. Reading bleibt ruhig. */}
            {currentChapter && (
              <ReaderTools
                key={currentChapter.id}
                C={C} audio={audio} canSpeak={!translated}
                bookmarked={bookmarks.includes(currentChapter.id)}
                onBookmark={() => markBookmark(currentChapter.id, !bookmarks.includes(currentChapter.id))}
                note={notes[currentChapter.id] ?? ""}
                onNote={text => writeNote(currentChapter.id, text)}
                saveFailed={saveFailed}
              />
            )}
            {currentChapter && (
              <ReaderLanguage
                C={C} language={language}
                onLanguage={code => { setOriginalOf(null); setLanguage(code); }}
                translatable={translatable} showOriginal={showOriginal}
                onShowOriginal={show => setOriginalOf(show ? currentChapter.id : null)}
                translation={translation}
              />
            )}
            <WerkzeugeDropdown C={C} onShortcuts={isMobile ? undefined : () => setShortcutsOpen(true)} />
            <ReadingControls C={C} settings={reading} update={updateReading} reset={resetReading} />
            {isMobile && (
              <button type="button" onClick={() => setMarginOpen(true)} style={{ marginTop: "0.6rem", fontFamily: MONO, fontSize: "0.62rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.accentText, background: "none", border: `1px solid ${C.border}`, borderRadius: 4, padding: "0.35rem 0.6rem", cursor: "pointer" }}>
                Rand
              </button>
            )}
          </header>

          {/* Lesebereich */}
          <div style={{ position: "relative" }}>
            {translated && (
              <div lang={language} dir={language === "ar" ? "rtl" : undefined}>
                {translation.blocks.map((block, i) => {
                  const id = block.id ? paragraphAnchor(block.id) : undefined;
                  if (block.kind === "heading") {
                    const Tag = block.level === 4 ? "h3" : "h2";
                    return (
                      <Tag key={block.id ?? i} id={id} style={{
                        margin: block.level === 4 ? "1.6rem 0 0.7rem" : "2.4rem 0 0.9rem", scrollMarginTop: 60,
                        fontFamily: readHeadingFont, fontWeight: 600, lineHeight: 1.3, color: C.textBright,
                        fontSize: `${(block.level === 4 ? 1.12 : 1.35) * reading.fontScale}rem`,
                      }}>{block.text}</Tag>
                    );
                  }
                  return (
                    <p key={block.id ?? i} id={id} style={{
                      margin: "0 0 1.6rem", scrollMarginTop: 60, fontFamily: readBodyFont, color: C.text,
                      fontSize: `${1.05 * reading.fontScale}rem`, lineHeight: 1.75,
                    }}>{block.text}</p>
                  );
                })}
              </div>
            )}
            {!translated && blocks.map(block => {
              if (block.kind === "heading") {
                const Tag = block.level === 4 ? "h3" : "h2";
                return (
                  <Tag
                    key={block.id}
                    id={paragraphAnchor(block.id)}
                    style={{
                      margin: block.level === 4 ? "1.6rem 0 0.7rem" : "2.4rem 0 0.9rem",
                      fontFamily: readHeadingFont, fontWeight: 600, lineHeight: 1.3, color: block.id === spokenId ? C.accentText : C.textBright,
                      fontSize: `${(block.level === 4 ? 1.12 : 1.35) * reading.fontScale}rem`,
                      scrollMarginTop: 60,
                    }}
                  >
                    {block.text}
                  </Tag>
                );
              }
              const isExpanded = expandedChunk === block.id;
              return (
                <ParagraphBlock
                  key={block.id}
                  C={C}
                  chunkId={block.id}
                  selectable={!!block.chunkId}
                  text={block.text}
                  segments={segmentsById.get(block.id)}
                  openTerm={openTerm?.term}
                  onTerm={(term, anchor) => setOpenTerm(cur => (cur?.term === term ? null : { term, anchor }))}
                  resonanzen={resonanzenByChunk.get(block.id)}
                  erkenntnisse={marginErkenntnisse.get(block.id)}
                  threads={marginThreads.get(block.id)}
                  chapterId={currentChapter?.id ?? ""}
                  chapterTitle={currentChapter?.title ?? ""}
                  showMarks={!isMobile}
                  isExpanded={isExpanded}
                  onToggle={() => setExpandedChunk(isExpanded ? null : block.id)}
                  fontScale={reading.fontScale}
                  bodyFont={readBodyFont}
                  isActive={block.id === spokenId}
                />
              );
            })}

            {blocks.length === 0 && (
              <p style={{ fontStyle: "italic", color: C.muted }}>Kein Inhalt für dieses Kapitel verfügbar.</p>
            )}
          </div>
          </>}

          {currentChapter && blocks.length > 0 && (
            <button
              type="button"
              aria-pressed={completed.includes(currentChapter.id)}
              onClick={toggleRead}
              style={{
                marginTop: "1.5rem", minHeight: 40, padding: "0 0.9rem", cursor: "pointer",
                fontFamily: MONO, fontSize: "0.65rem", letterSpacing: "0.06em",
                color: completed.includes(currentChapter.id) ? C.accentText : C.textDim,
                background: "none", border: `1px solid ${C.border}`, borderRadius: RADIUS.button,
              }}
            >
              {completed.includes(currentChapter.id) ? "✓ Gelesen" : "Als gelesen markieren"}
            </button>
          )}

          {/* Lineares Blättern — vorheriges / nächstes Kapitel (Standard-eBook). */}
          {(prevCh || nextCh) && (
            <nav aria-label="Kapitel-Navigation" style={{ display: "flex", justifyContent: "space-between", gap: "0.8rem", marginTop: "2.5rem", paddingTop: "1.2rem", borderTop: `1px solid ${C.border}` }}>
              {prevCh ? (
                <button onClick={() => navigate(`/werk/${prevCh.id}`)} style={chapterNavBtn(C, "prev")}>
                  <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, display: "block" }}>← Zurück</span>
                  <span style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", color: C.text }}>{prevCh.title}</span>
                </button>
              ) : <span />}
              {nextCh ? (
                <button onClick={() => navigate(`/werk/${nextCh.id}`)} style={chapterNavBtn(C, "next")}>
                  <span style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, display: "block" }}>Weiter →</span>
                  <span style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", color: C.text }}>{nextCh.title}</span>
                </button>
              ) : <span />}
            </nav>
          )}

          {/* Floating Selection Action — schwebt unten zentriert wenn Auswahl aktiv.
              D5: bottom-Offset respektiert iOS-Selection-Toolbar (max(2rem, env(safe-area-inset-bottom))). */}
          {selection && (
            <button
              className="mobile-fade-in"
              onClick={() => setModalOpen(true)}
              style={{
                position: "fixed", left: "50%",
                bottom: "max(2rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))",
                transform: "translateX(-50%)",
                zIndex: 100,
                fontFamily: MONO, fontSize: "0.65rem", letterSpacing: "0.12em", textTransform: "uppercase",
                color: "#080808", background: C.accent,
                border: "none", padding: "0.75rem 1.2rem",
                borderRadius: RADIUS.button, cursor: "pointer",
                boxShadow: "0 4px 14px rgba(0,0,0,0.3)",
                minHeight: 44,
                maxWidth: "calc(100vw - 2rem)", whiteSpace: "nowrap",
                overflow: "hidden", textOverflow: "ellipsis",
              }}
            >
              ◇ Resonanz erzeugen <span style={{ opacity: 0.7 }}>({selection.text.length} Z.)</span>
            </button>
          )}
        </article>

        {/* ── TOC Sidebar ────────────────────────────────────────── */}
        <nav className="werk-toc" style={{ color: C.border }}>
          <SectionLabel c={C} color={C.muted} size="sm" tracking="tight">Inhalt</SectionLabel>
          <ul style={{ listStyle: "none", padding: 0, margin: "0.5rem 0 0", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
            {pages.map(ch => {
              const active = currentChapter?.id === ch.id;
              const band = isBandTitle(ch.id);
              return (
                <li key={ch.id}>
                  <button
                    onClick={() => navigate(`/werk/${ch.id}`)}
                    aria-current={active ? "page" : undefined}
                    style={{
                      width: "100%", textAlign: "left", marginTop: band ? "0.8rem" : 0,
                      fontFamily: SERIF, fontSize: "0.82rem", fontStyle: band ? "italic" : "normal", lineHeight: 1.4,
                      color: band ? C.accentText : active ? C.textBright : C.textDim,
                      background: active ? `${C.accent}11` : "none",
                      border: "none",
                      borderLeft: `2px solid ${active ? C.accent : "transparent"}`,
                      padding: "0.55rem 0.6rem", minHeight: 40,
                      cursor: "pointer",
                    }}
                  >
                    {ch.title}
                    <ChapterMarks C={C} read={completed.includes(ch.id)} bookmarked={bookmarks.includes(ch.id)} noted={!!notes[ch.id]} />
                  </button>
                </li>
              );
            })}
          </ul>
          {/* Werkzeug-Links + PDF werden in D3 in einen
              „Werkzeuge ▾"-Dropdown unter dem Werk-Header verschoben. */}
        </nav>
      </div>

      <SiteFooter c={C} />

      {modalOpen && selection && currentChapter && (
        <PassageResonanzModal
          C={C}
          chunkId={selection.chunkId}
          selectedText={selection.text}
          chapterTitle={currentChapter.title}
          onClose={() => { window.getSelection()?.removeAllRanges(); setModalOpen(false); setSelection(null); }}
        />
      )}
    </div>

    {desktopIndexOpen && (
      <MobileIndexOverlay
        C={C} tocChapters={tocChapters} navigate={navigate}
        onClose={() => setDesktopIndexOpen(false)}
        onSearch={() => setDesktopSearchOpen(true)}
      />
    )}
    {desktopSearchOpen && (
      <MobileSearchOverlay C={C} navigate={navigate} onClose={() => setDesktopSearchOpen(false)} />
    )}
    {openTerm && openEntry && (
      <GlossaryNote
        key={openEntry.term} C={C} entry={openEntry} anchor={openTerm.anchor} isMobile={isMobile}
        onClose={closeTerm}
        onOpenGlossary={() => { closeTerm(); navigate(`/werk/glossar?begriff=${encodeURIComponent(openEntry.term)}`); }}
      />
    )}
    {shortcutsOpen && <ShortcutsPanel C={C} onClose={closeShortcuts} />}
    <WerkMargin C={C} open={marginOpen} onClose={() => setMarginOpen(false)} rows={marginRows} />
    <ChapterChatSheet
      C={C} chapterTitle={currentChapter?.title ?? ""}
      history={chatHistory} question={chatQuestion} setQuestion={setChatQuestion}
      loading={chatLoading} onAsk={askChapterQuestion} onClose={() => setChatOpen(false)}
      open={chatOpen}
    />
    </div>
  );
}

// ─── ParagraphBlock ─────────────────────────────────────────────────────

function chapterNavBtn(C: Palette, dir: "prev" | "next"): React.CSSProperties {
  return {
    flex: 1, maxWidth: "48%", textAlign: dir === "next" ? "right" : "left",
    background: "none", border: `1px solid ${C.border}`, borderRadius: RADIUS.card,
    padding: "0.6rem 0.85rem", cursor: "pointer", minHeight: 44,
  };
}

export function ParagraphBlock({
  C, chunkId, text, segments, openTerm, onTerm, resonanzen, erkenntnisse = [], threads = [], chapterId = "", chapterTitle = "",
  showMarks = true, selectable = true, isExpanded, onToggle, fontScale = 1, bodyFont = SERIF_BODY, isActive = false,
}: {
  C: Palette; chunkId: string; text: string;
  /** Der Text, zerlegt an den Glossar-Begriffen. */
  segments?: TextSegment[];
  openTerm?: string;
  onTerm?: (term: string, anchor: HTMLElement) => void;
  resonanzen?: ResonanzEntry[];
  erkenntnisse?: MarginErkenntnis[];
  threads?: MarginThread[];
  chapterId?: string;
  chapterTitle?: string;
  showMarks?: boolean;
  /** Nur echte Werk-Chunks: der Server kennt keine anderen Stellen. */
  selectable?: boolean;
  isExpanded: boolean; onToggle: () => void;
  fontScale?: number; bodyFont?: string;
  /** Aktuell vorgelesener Absatz (Hörfassung) — dezente Mitlese-Markierung. */
  isActive?: boolean;
}) {
  // Kanon-Akkretion (Phase 5): kuratierte Erkenntnisse (approved/published) sind
  // „Weiterführungen" — sie haben den Schutzwall passiert und lagern sich als
  // Kanon an die Stelle an. Rohe Einträge bleiben „Spuren" (faint).
  const all = resonanzen ?? [];
  const curated = all.filter(r => r.status === "approved" || r.status === "published");
  const others = all.filter(r => r.status !== "approved" && r.status !== "published");
  const count = all.length;
  const hasCurated = curated.length > 0;
  const [cited, setCited] = useState(false);
  const permalink = chapterId ? paragraphPermalink(chapterId, chunkId, typeof window !== "undefined" ? window.location.origin : "") : `#${paragraphAnchor(chunkId)}`;
  const cite = () => {
    const line = citeStelle({ text, chapterTitle: chapterTitle || "Werk", url: permalink });
    void navigator.clipboard.writeText(line).then(() => {
      setCited(true);
      window.setTimeout(() => setCited(false), 1600);
    }).catch(() => undefined);
  };

  function renderEntry(r: ResonanzEntry, emphasized: boolean) {
    return (
      <div key={r.id} style={{ marginBottom: "0.7rem", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", color: emphasized ? C.text : C.textDim, lineHeight: 1.55, opacity: emphasized ? 1 : 0.88 }}>
        {r.response.slice(0, 280)}{r.response.length > 280 ? "…" : ""}
        <span style={{ display: "block", marginTop: "0.2rem", fontSize: "0.65rem", color: C.muted, fontStyle: "italic" }}>
          — {new Date(r.ts).toLocaleDateString("de-DE", { month: "long", day: "numeric", year: "numeric" })}
          {!emphasized && r.status !== "published" && r.status !== "approved" && (
            <span title="Status" style={{ marginLeft: "0.4rem", opacity: 0.7 }}>· {r.status}</span>
          )}
          <a
            href={`/resonanz/${r.id}`}
            style={{ marginLeft: "0.5rem", color: emphasized ? C.accent : C.muted, textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: "3px" }}
            title="Permalink-Seite mit vollem Text + Zitier-Daten öffnen"
          >
            ↗ ansehen
          </a>
        </span>
      </div>
    );
  }

  return (
    <div
      id={paragraphAnchor(chunkId)}
      style={{
        position: "relative", marginBottom: "1.2rem", scrollMarginTop: "5rem",
        paddingLeft: isActive ? "0.7rem" : 0,
        borderLeft: isActive ? `2px solid ${C.accentText}` : "2px solid transparent",
        transition: "padding-left 0.2s, border-color 0.2s",
      }}
    >
      <p
        data-werk-text=""
        data-chunk-id={selectable ? chunkId : undefined}
        style={{
          fontFamily: bodyFont, fontSize: `${1.05 * fontScale}rem`, lineHeight: 1.65,
          color: isActive ? C.textBright : C.text, margin: 0,
          paddingRight: count > 0 ? "1.8rem" : 0,
          transition: "color 0.2s",
        }}
      >
        {segments && onTerm ? segments.map((seg, i) => seg.term ? (
          // span statt button: Text in einem button lässt sich nicht mitmarkieren,
          // und Markieren ist hier der Weg zur Resonanz.
          <span
            key={i} role="button" tabIndex={0} aria-haspopup="dialog" aria-expanded={openTerm === seg.term}
            title="Im Glossar erklärt"
            onClick={e => { if (window.getSelection()?.isCollapsed !== false) onTerm(seg.term!, e.currentTarget); }}
            onKeyDown={e => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              onTerm(seg.term!, e.currentTarget);
            }}
            style={{ cursor: "help", textDecoration: "underline dotted", textDecorationColor: C.accentText, textDecorationThickness: "1px", textUnderlineOffset: "0.22em" }}
          >{seg.text}</span>
        ) : seg.lead ? <strong key={i} style={{ color: C.textBright }}>{seg.text}</strong> : seg.text) : text}
      </p>
      {/* W1: Reverse-Lookup-Indikator subtiler — kein Border-Pill mehr,
          nur ein Italic-Mini-Hinweis im Margin. Liest sich wie eine
          klassische Fußnoten-Markierung statt wie ein Filter-Button. */}
      {showMarks && count > 0 && (
        <button
          onClick={onToggle}
          title={hasCurated
            ? `${curated.length} Weiterführung${curated.length === 1 ? "" : "en"}${others.length > 0 ? ` · ${others.length} Spur${others.length === 1 ? "" : "en"}` : ""} an dieser Stelle`
            : `${count} Gedanke${count === 1 ? "" : "n"} knüpfen an dieser Stelle an`}
          aria-expanded={isExpanded}
          style={{
            position: "absolute", top: "0.1rem", right: 0,
            fontFamily: SERIF, fontStyle: "italic", fontSize: "0.78rem",
            color: (isExpanded || hasCurated) ? C.accent : C.muted,
            background: "none", border: "none",
            padding: "0.1rem 0.25rem",
            cursor: "pointer",
            opacity: isExpanded ? 1 : (hasCurated ? 0.9 : 0.75),
            transition: "opacity 0.15s, color 0.15s",
            lineHeight: 1,
          }}
          onMouseEnter={e => { if (!isExpanded) { e.currentTarget.style.opacity = "1"; e.currentTarget.style.color = String(C.accent); } }}
          onMouseLeave={e => { if (!isExpanded) { e.currentTarget.style.opacity = hasCurated ? "0.9" : "0.75"; e.currentTarget.style.color = String(hasCurated ? C.accent : C.muted); } }}
        >
          {(isExpanded || hasCurated) ? "◆" : "◇"} {count}
        </button>
      )}
      {showMarks && erkenntnisse.length > 0 && (
        <button type="button" onClick={onToggle} aria-expanded={isExpanded} title={`${erkenntnisse.length} Erkenntnis${erkenntnisse.length === 1 ? "" : "se"} an dieser Stelle`} style={markStyle(C, isExpanded, "2rem")}>
          E {erkenntnisse.length}
        </button>
      )}
      {showMarks && threads.length > 0 && (
        <button type="button" onClick={onToggle} aria-expanded={isExpanded} title={`${threads.length} Dialog${threads.length === 1 ? "" : "e"} an dieser Stelle`} style={markStyle(C, isExpanded, erkenntnisse.length > 0 ? "4.2rem" : "2rem")}>
          D {threads.length}
        </button>
      )}
      {/* W1: Expanded-Block als Fußnoten-Italic statt Mono-Caps-Label.
          Konsistent mit D3 „QUELLEN IM WERK"-Pattern. */}
      <div inert={!(isExpanded && (all.length > 0 || erkenntnisse.length > 0 || threads.length > 0))} style={{ display: "grid", gridTemplateRows: (isExpanded && (all.length > 0 || erkenntnisse.length > 0 || threads.length > 0)) ? "1fr" : "0fr", transition: "grid-template-rows 0.22s ease" }}>
        <div style={{ overflow: "hidden" }}>
          <div style={{ marginTop: "0.6rem", paddingLeft: "0.9rem", borderLeft: `2px solid ${C.accent}66` }}>
            {curated.length > 0 && (
              <>
                <div style={{ fontFamily: MONO, fontSize: "0.46rem", letterSpacing: "0.14em", textTransform: "uppercase", color: C.accentText, marginBottom: "0.4rem" }}>
                  ❦ Weiterführungen
                </div>
                {curated.map(r => renderEntry(r, true))}
              </>
            )}
            {others.length > 0 && (
              <>
                {curated.length > 0 && (
                  <div style={{ fontFamily: MONO, fontSize: "0.46rem", letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted, margin: "0.6rem 0 0.4rem" }}>
                    weitere Spuren
                  </div>
                )}
                {others.map(r => renderEntry(r, false))}
              </>
            )}
            {erkenntnisse.length > 0 && (
              <>
                <div style={{ fontFamily: MONO, fontSize: "0.46rem", letterSpacing: "0.14em", textTransform: "uppercase", color: C.accentText, margin: "0.6rem 0 0.4rem" }}>Erkenntnisse</div>
                {erkenntnisse.map(item => (
                  <p key={item.id} style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", margin: "0 0 0.45rem" }}>
                    <a href={`/erkenntnisse/${item.id}`} style={{ color: C.text, textDecoration: "none" }}>{item.kernsatz}</a>
                    {item.actor === "auto" ? <span style={{ fontStyle: "normal", fontFamily: MONO, fontSize: "0.6rem", color: C.muted }}> · automatisch</span> : null}
                  </p>
                ))}
              </>
            )}
            {threads.length > 0 && (
              <>
                <div style={{ fontFamily: MONO, fontSize: "0.46rem", letterSpacing: "0.14em", textTransform: "uppercase", color: C.accentText, margin: "0.6rem 0 0.4rem" }}>Dialoge</div>
                {threads.map(thread => (
                  <p key={thread.id} style={{ fontFamily: SERIF, fontSize: "0.85rem", margin: "0 0 0.45rem" }}>
                    <a href={`/dialoge/${encodeURIComponent(thread.conceptId)}`} style={{ color: C.accentText }}>{thread.question}</a>
                    <span style={{ color: C.muted }}> · {thread.steps}</span>
                  </p>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: "0.8rem", marginTop: "0.35rem" }}>
        <a href={`#${paragraphAnchor(chunkId)}`} style={{ fontFamily: MONO, fontSize: "0.62rem", color: C.muted, textDecoration: "none" }} aria-label="Permalink dieses Absatzes">¶</a>
        <button type="button" onClick={cite} style={{ fontFamily: MONO, fontSize: "0.62rem", color: C.accentText, background: "none", border: "none", padding: 0, cursor: "pointer" }}>
          {cited ? "kopiert" : "Stelle zitieren"}
        </button>
      </div>
    </div>
  );
}

function markStyle(C: Palette, active: boolean, top: string): React.CSSProperties {
  return {
    position: "absolute", top, right: 0,
    fontFamily: SERIF, fontStyle: "italic", fontSize: "0.72rem",
    color: active ? C.accent : C.muted,
    background: "none", border: "none", padding: "0.1rem 0.25rem", cursor: "pointer",
  };
}

// ─── Passage-Resonanz-Modal ─────────────────────────────────────────────

const RESONANZ_HINT_SEEN_KEY = "resonanzvernunft.resonanz-hint-seen";

export function PassageResonanzModal({
  C, chunkId, selectedText, chapterTitle, onClose,
}: {
  C: Palette; chunkId: string; selectedText: string; chapterTitle: string; onClose: () => void;
}) {
  const [mode, setMode] = useState<"frage" | "frei" | "analyse">("frage");
  const [userPrompt, setUserPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Phase 3: Ein-Satz-Hinweis, was beim Klick tatsächlich passiert — nur beim
  // allerersten Öffnen dieses Modals in diesem Browser (danach kennt man's).
  const [showHint] = useState(() => {
    try {
      if (typeof localStorage === "undefined" || localStorage.getItem(RESONANZ_HINT_SEEN_KEY)) return false;
      localStorage.setItem(RESONANZ_HINT_SEEN_KEY, "1");
      return true;
    } catch { return false; }
  });
  const [result, setResult] = useState<{ entryId: string; response: string } | null>(null);

  async function submit() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/passage-resonanz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunkId, selectedText, mode, userPrompt: userPrompt.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
      } else {
        setResult({ entryId: data.entryId, response: data.response });
        // S1: Server appendet asynchron via logResonanz → indexUpdater
        // (~1-2 sec für GitHub-PUT). Nach 2s den Stale-Pulse senden, damit
        // WerkPage die Reverse-Lookup-◇N-Indikatoren refresht (intra-tab
        // + cross-tab via BroadcastChannel).
        setTimeout(() => broadcastIndexStale(), 2000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verbindungsfehler");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="mobile-fade-in"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "rgba(0,0,0,0.6)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "1rem",
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: C.surface, color: C.text,
          border: `1px solid ${C.border}`, borderRadius: RADIUS.card,
          padding: "1.5rem", maxWidth: 600, width: "100%",
          maxHeight: "85vh", overflowY: "auto",
        }}
      >
        <div style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.1em", textTransform: "uppercase", color: C.accentText, marginBottom: "0.4rem" }}>
          ◇ Passage-Resonanz · {chapterTitle}
        </div>

        <blockquote style={{
          margin: "0 0 1rem", padding: "0.6rem 0.9rem",
          background: `${C.accent}08`, borderLeft: `3px solid ${C.accent}`,
          fontFamily: SERIF, fontStyle: "italic", fontSize: "0.9rem", color: C.text, lineHeight: 1.55,
        }}>
          "{selectedText.length > 400 ? selectedText.slice(0, 400) + "…" : selectedText}"
        </blockquote>

        {showHint && !result && (
          <div style={{
            marginBottom: "1rem", padding: "0.5rem 0.8rem",
            background: `${C.accent}14`, borderLeft: `3px solid ${C.accent}`,
            fontFamily: SERIF, fontStyle: "italic", fontSize: "0.8rem", color: C.textDim, lineHeight: 1.5,
          }}>
            Deine Auswahl geht an eine KI, die daraus eine philosophische Antwort verfasst — sie landet öffentlich im Korpus, wird geprüft und kann, wenn sie trägt, Teil des Werks werden.
          </div>
        )}

        {!result && (
          <>
            {/* W2: Modus-Auswahl literarisch eingebunden — Italic-Serif-
                Frage-Prompt statt Mono-Caps-„Modus"-Label. Pills sind
                schmaler und nutzen die accent-Variante nur beim aktiven
                Zustand. */}
            <div style={{ marginBottom: "0.9rem" }}>
              <div style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", color: C.textDim, marginBottom: "0.4rem" }}>
                Wie soll die KI auf diese Stelle antworten?
              </div>
              <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap" }}>
                {([
                  { key: "frage" as const,    label: "Eine Frage formulieren" },
                  { key: "analyse" as const,  label: "Analysieren" },
                  { key: "frei" as const,     label: "Eigener Impuls" },
                ]).map(opt => {
                  const active = mode === opt.key;
                  return (
                    <button
                      key={opt.key}
                      onClick={() => setMode(opt.key)}
                      style={{
                        fontFamily: MONO, fontSize: "0.52rem", letterSpacing: "0.08em", textTransform: "uppercase",
                        color: active ? "#080808" : C.muted,
                        background: active ? C.accent : "none",
                        border: `1px solid ${active ? C.accent : C.border}`,
                        padding: "0.35rem 0.6rem", cursor: "pointer",
                        borderRadius: RADIUS.micro, minHeight: 30,
                        transition: TRANSITION,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {mode === "frei" && (
              <div style={{ marginBottom: "0.9rem" }}>
                <label style={{ display: "block", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", color: C.textDim, marginBottom: "0.4rem" }}>
                  Welcher Impuls treibt dich an dieser Stelle?
                </label>
                <textarea
                  value={userPrompt}
                  onChange={e => setUserPrompt(e.target.value)}
                  rows={3}
                  placeholder="Was möchtest du an dieser Stelle wissen?"
                  style={{
                    width: "100%", boxSizing: "border-box",
                    fontFamily: SERIF, fontStyle: "italic", fontSize: "0.92rem", color: C.text,
                    background: C.deep, border: `1px solid ${C.border}`, borderRadius: RADIUS.micro,
                    padding: "0.6rem 0.7rem", resize: "vertical", lineHeight: 1.5,
                    outline: "none",
                  }}
                />
              </div>
            )}

            {error && (
              <div style={{ fontFamily: MONO, fontSize: "0.55rem", color: SEMANTIC.warnung, marginBottom: "0.6rem" }}>
                ✕ {error}
              </div>
            )}

            <PublicNotice C={C} text="Stelle, Impuls und Antwort sind sofort öffentlich." style={{ marginBottom: "0.8rem" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button
                onClick={onClose}
                style={{ fontFamily: MONO, fontSize: "0.55rem", color: C.muted, background: "none", border: `1px solid ${C.border}`, padding: "0.5rem 0.8rem", cursor: "pointer", minHeight: 36 }}
              >Abbrechen</button>
              <button
                onClick={() => void submit()}
                disabled={loading || (mode === "frei" && userPrompt.trim().length < 5)}
                style={{
                  fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase",
                  color: "#080808", background: C.accent,
                  border: "none", padding: "0.5rem 0.9rem",
                  cursor: loading ? "wait" : "pointer", opacity: loading ? 0.6 : 1,
                  minHeight: 36,
                }}
              >
                {loading ? "Generiert …" : "◇ Resonanz erzeugen"}
              </button>
            </div>
          </>
        )}

        {result && (
          <>
            <div style={{ fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.1em", textTransform: "uppercase", color: SEMANTIC.wachstum, marginBottom: "0.5rem" }}>
              ✓ Resonanz erzeugt · ID {result.entryId}
            </div>
            <div style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.95rem", color: C.text, lineHeight: 1.6, whiteSpace: "pre-wrap", marginBottom: "1rem" }}>
              {result.response}
            </div>
            {/* Weiterdenken: die Schlussfrage der Passage-Resonanz weitertragen. */}
            {(() => {
              const q = extractClosingQuestion(result.response);
              if (!q) return null;
              return (
                <WeiterdenkenThread
                  key={result.entryId}
                  c={C}
                  initialQuestion={q}
                  focus={`passage-${chunkId.slice(0, 8).toLowerCase().replace(/[^a-f0-9]/g, "")}`}
                />
              );
            })()}
            <div style={{ fontFamily: MONO, fontSize: "0.5rem", color: C.muted, margin: "0.8rem 0", lineHeight: 1.5 }}>
              Eintrag ist auf GitHub gepushed. Erscheint nach dem nächsten CI-Build (~2-3 Min) auf /resonanzen und in der Sidebar-Liste an dieser Stelle.
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button onClick={onClose} style={{ fontFamily: MONO, fontSize: "0.55rem", color: "#080808", background: C.accent, border: "none", padding: "0.5rem 0.9rem", cursor: "pointer", minHeight: 36 }}>
                Schließen
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── ReadingControls (Phase 6) — Lese-Komfort-Regler ──────────────────────
// Dezente Disclosure „Aa Lesen ▾": Schriftgröße, Zeilenbreite, Serif/Sans.
// Persistenz via useReadingSettings (localStorage). Kein Server.
function ReadingControls({
  C, settings, update, reset,
}: {
  C: Palette;
  settings: ReadingSettings;
  update: (patch: Partial<ReadingSettings>) => void;
  reset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const STEP_F = 0.05, STEP_M = 2;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return (
    <div style={{ marginTop: "0.5rem" }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          fontFamily: SERIF, fontStyle: "italic", fontSize: "0.8rem",
          color: C.textDim, background: "none", border: "none", padding: "0.4rem 0.3rem", marginLeft: "-0.3rem", cursor: "pointer",
          textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: "3px",
        }}
      >
        Aa Lesen {open ? "▴" : "▾"}
      </button>
      <div inert={!open} style={{ display: "grid", gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows 0.22s ease" }}>
        <div style={{ overflow: "hidden" }}>
        <div style={{
          marginTop: "0.5rem", padding: "0.7rem 0.9rem",
          background: C.surface, border: `1px solid ${C.border}`, borderRadius: RADIUS.button,
          display: "flex", flexDirection: "column", gap: "0.6rem", maxWidth: 320,
        }}>
          <Stepper C={C} label="Schriftgröße" value={`${Math.round(settings.fontScale * 100)}%`}
            onMinus={() => update({ fontScale: round2(Math.max(FONT_SCALE_MIN, settings.fontScale - STEP_F)) })}
            onPlus={() => update({ fontScale: round2(Math.min(FONT_SCALE_MAX, settings.fontScale + STEP_F)) })} />
          <Stepper C={C} label="Zeilenbreite" value={`${settings.measure} rem`}
            onMinus={() => update({ measure: Math.max(MEASURE_MIN, settings.measure - STEP_M) })}
            onPlus={() => update({ measure: Math.min(MEASURE_MAX, settings.measure + STEP_M) })} />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.6rem" }}>
            <span style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.muted }}>Schriftart</span>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: "0.3rem" }}>
              {([["Serif", "serif"], ["Sans", "sans"], ["OpenDyslexic", "dyslexic"]] as Array<[string, ReadingFont]>).map(([label, val]) => {
                const active = settings.font === val;
                return (
                  <button key={label} aria-pressed={active} onClick={() => update({ font: val })} style={{
                    fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.06em", textTransform: "uppercase",
                    color: active ? "#080808" : C.muted, background: active ? C.accent : "none",
                    border: `1px solid ${active ? C.accent : C.border}`, borderRadius: RADIUS.micro,
                    padding: "0.3rem 0.5rem", cursor: "pointer", minHeight: 30,
                  }}>{label}</button>
                );
              })}
            </div>
          </div>
          <button onClick={reset} style={{
            alignSelf: "flex-start", fontFamily: MONO, fontSize: "0.5rem", letterSpacing: "0.06em", textTransform: "uppercase",
            color: C.muted, background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline",
          }}>zurücksetzen</button>
        </div>
        </div>
      </div>
    </div>
  );
}

function Stepper({ C, label, value, onMinus, onPlus }: {
  C: Palette; label: string; value: string; onMinus: () => void; onPlus: () => void;
}) {
  const btn: React.CSSProperties = {
    fontFamily: MONO, fontSize: "0.85rem", lineHeight: 1, color: C.text,
    background: "none", border: `1px solid ${C.border}`, borderRadius: RADIUS.micro,
    width: 30, height: 30, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
  };
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.6rem" }}>
      <span style={{ fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase", color: C.muted }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
        <button onClick={onMinus} style={btn} aria-label={`${label} verkleinern`}>−</button>
        <span style={{ fontFamily: MONO, fontSize: "0.65rem", color: C.textDim, minWidth: 48, textAlign: "center" }}>{value}</span>
        <button onClick={onPlus} style={btn} aria-label={`${label} vergrößern`}>+</button>
      </div>
    </div>
  );
}

// ─── WerkzeugeDropdown (Sprint D3) ────────────────────────────────────────
// Subtle Disclosure unter dem Werk-Header. Geschlossen: dezenter Italic-Link
// „Werkzeuge ▾". Aufgeklappt: PDF-Download + Quer-Links zu Werkzeug-Seiten.
// Ersetzt die zuvor permanent sichtbaren Sidebar-Links + PDF-Download.
function WerkzeugeDropdown({ C, onShortcuts }: { C: Palette; onShortcuts?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: "0.6rem" }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          fontFamily: SERIF, fontStyle: "italic", fontSize: "0.8rem",
          color: C.textDim, background: "none", border: "none",
          padding: "0.4rem 0.3rem", marginLeft: "-0.3rem", cursor: "pointer",
          textDecoration: "underline", textDecorationStyle: "dotted",
          textUnderlineOffset: "3px",
        }}
      >
        Werkzeuge {open ? "▴" : "▾"}
      </button>
      <div inert={!open} style={{ display: "grid", gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows 0.22s ease" }}>
        <div style={{ overflow: "hidden" }}>
          <div style={{
            marginTop: "0.5rem", padding: "0.7rem 0.9rem",
            background: C.surface, border: `1px solid ${C.border}`,
            display: "flex", flexDirection: "column", gap: "0.35rem",
            fontFamily: SERIF, fontSize: "0.85rem",
          }}>
            <a
              href="/exports/resonanzvernunft.pdf"
              download="resonanzvernunft.pdf"
              style={{ color: C.accentText, textDecoration: "none" }}
            >
              ↓ Werk als PDF herunterladen
            </a>
            <Link to="/begriffsnetz" style={{ color: C.textDim, textDecoration: "none" }}>↪ Begriffsnetz öffnen</Link>
            <Link to="/resonanzen" style={{ color: C.textDim, textDecoration: "none" }}>↪ Resonanzen-Korpus</Link>
            <Link to="/mein-werk" style={{ color: C.textDim, textDecoration: "none" }}>↪ Mein Werk (Lese-Trajektorie)</Link>
            {onShortcuts && (
              <button type="button" onClick={onShortcuts} style={{ alignSelf: "flex-start", font: "inherit", color: C.textDim, background: "none", border: "none", padding: 0, cursor: "pointer" }}>
                ? Tastenkürzel anzeigen
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Kapitel-Chat — Bottom-Sheet ──────────────────────────────────────────
// Eigener Endpunkt (/api/ask), eigener Zustand — bewusst getrennt von der
// Passage-Resonanz: eine gezielte Rückfrage zum aktuellen Kapitel statt
// eines philosophischen Textstücks. Öffnet sich über den "?"-Button im
// Reader-Header auf allen Plattformen als Bottom-Sheet.
function ChapterChatSheet({
  C, chapterTitle, history, question, setQuestion, loading, onAsk, onClose, open,
}: {
  C: Palette; chapterTitle: string;
  history: { q: string; a: string }[]; question: string; setQuestion: (v: string) => void;
  loading: boolean; onAsk: () => void; onClose: () => void; open: boolean;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [history, loading, open]);
  // Gesprochenes landet im Feld und wird erst mit ➤ abgeschickt.
  const speech = useSpeechRecognition(text => setQuestion(question ? `${question} ${text}` : text));
  const { stop: stopSpeech } = speech;
  useEffect(() => { if (!open) stopSpeech(); }, [open, stopSpeech]);

  const T = "0.24s cubic-bezier(0.32,0.72,0,1)";
  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed", inset: 0, zIndex: 520, background: "rgba(0,0,0,0.22)",
          opacity: open ? 1 : 0, pointerEvents: open ? "auto" : "none",
          transition: `opacity ${T}`,
        }}
      />
      <div style={{
        position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 521,
        background: C.surface, borderTop: `1px solid ${C.border}`, borderRadius: "10px 10px 0 0",
        display: "flex", flexDirection: "column", maxHeight: "80dvh",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        transform: open ? "translateY(0)" : "translateY(110%)",
        transition: `transform ${T}`,
      }}>
        <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 0", flexShrink: 0 }}>
          <span style={{ width: 36, height: 3, borderRadius: 2, background: C.border, display: "block" }} />
        </div>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "10px 18px 8px", borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
          <span style={{ fontFamily: MONO, fontSize: "0.6rem", letterSpacing: "0.18em", textTransform: "uppercase", color: C.accentText }}>? Frage zum Kapitel</span>
          <button type="button" onClick={onClose} style={{ background: "none", border: "none", color: C.textDim, fontFamily: MONO, fontSize: 14, cursor: "pointer", minHeight: 44, minWidth: 44 }}>×</button>
        </div>
        {chapterTitle && (
          <div style={{ padding: "6px 18px", fontFamily: SERIF, fontStyle: "italic", fontSize: "0.75rem", color: C.muted, flexShrink: 0 }}>
            Kontext: {chapterTitle}
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "10px 18px" }}>
          {history.length === 0 && (
            <div style={{ textAlign: "center", padding: "30px 10px", color: C.muted }}>
              <div style={{ fontSize: 26, opacity: 0.4, marginBottom: 8 }}>?</div>
              <p style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", margin: 0 }}>Stelle eine Frage zum aktuellen Kapitel.</p>
              <p style={{ fontFamily: MONO, fontSize: "0.6rem", marginTop: 6, opacity: 0.7 }}>Die Antwort bezieht sich auf den Inhalt und das Gesamtwerk.</p>
            </div>
          )}
          {history.map((entry, i) => (
            <div key={i} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 6 }}>
                <div style={{ maxWidth: "85%", borderRadius: "14px 14px 3px 14px", padding: "8px 12px", fontFamily: SERIF, fontSize: "0.85rem", background: C.accent, color: "#080808" }}>
                  {entry.q}
                </div>
              </div>
              {entry.a ? (
                <div style={{ display: "flex", justifyContent: "flex-start" }}>
                  <div style={{ maxWidth: "85%", borderRadius: "14px 14px 14px 3px", padding: "8px 12px", fontFamily: SERIF, fontSize: "0.85rem", lineHeight: 1.55, background: C.deep, color: C.text }}>
                    {entry.a.split("\n\n").map((p, j) => <p key={j} style={{ margin: j > 0 ? "8px 0 0" : 0 }}>{p}</p>)}
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", justifyContent: "flex-start" }}>
                  <div style={{ borderRadius: "14px 14px 14px 3px", padding: "8px 14px", background: C.deep, fontFamily: MONO, fontSize: 13, color: C.accentText }}>…</div>
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>
        {speech.error && (
          <p role="alert" style={{ margin: 0, padding: "8px 18px 0", fontFamily: SERIF, fontSize: "0.85rem", color: C.textDim }}>{speech.error}</p>
        )}
        <PublicNotice C={C} style={{ padding: "8px 18px 0", borderTop: `1px solid ${C.border}`, flexShrink: 0 }} />
        <div style={{ display: "flex", gap: 8, padding: "10px 18px", flexShrink: 0 }}>
          <input
            type="text" value={question} onChange={e => setQuestion(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); onAsk(); } }}
            placeholder={speech.listening ? "Ich höre zu …" : "Frage stellen …"}
            style={{
              flex: 1, minWidth: 0, minHeight: 40, padding: "0 12px", borderRadius: 6,
              border: `1px solid ${C.border}`, background: C.deep, color: C.text,
              fontFamily: SERIF, fontSize: "0.9rem", outline: "none",
            }}
          />
          {speech.supported && (
            <button
              type="button" onClick={speech.toggle} aria-pressed={speech.listening}
              aria-label={speech.listening ? "Aufnahme stoppen" : "Frage sprechen"}
              style={{
                minWidth: 44, minHeight: 40, borderRadius: 6, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
                border: `1px solid ${speech.listening ? C.accent : C.border}`,
                background: speech.listening ? C.accent : "none", color: speech.listening ? "#080808" : C.accentText,
              }}
            >{speech.listening ? <MicOff size={16} /> : <Mic size={16} />}</button>
          )}
          <button
            type="button" onClick={onAsk} disabled={!question.trim() || loading} aria-label="Frage abschicken"
            style={{
              minWidth: 44, minHeight: 40, borderRadius: 6, border: "none",
              background: C.accent, color: "#080808", fontFamily: MONO, fontSize: 13,
              cursor: loading ? "wait" : "pointer", opacity: (!question.trim() || loading) ? 0.5 : 1,
            }}
          >➤</button>
        </div>
      </div>
    </>
  );
}
