import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense, useEffect } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import AppFrame from "./components/AppFrame";
import BridgeBand from "./components/BridgeBand";
import InstallBanner from "./components/InstallBanner";
import OfflineNotice from "./components/OfflineNotice";
import { SERIF_BODY } from "@/lib/theme";

// Resonanzen-Seite lazy laden — eigener Bundle-Chunk, FAQ-spezifisch.
const ResonanzenPage = lazy(() => import("./pages/ResonanzenPage"));
const PhilosophyPage = lazy(() => import("./pages/PhilosophyPage"));
const ConceptGraphPage = lazy(() => import("./pages/ConceptGraphPage"));
const WerkPage = lazy(() => import("./pages/WerkPage"));
const MeinWerkPage = lazy(() => import("./pages/MeinWerkPage"));
const LandkartePage = lazy(() => import("./pages/LandkartePage"));
const BegriffePage = lazy(() => import("./pages/BegriffePage"));
const ResonanzDetailPage = lazy(() => import("./pages/ResonanzDetailPage"));
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const AdminCurationPage = lazy(() => import("./pages/admin/AdminCurationPage"));
const AdminMetricsPage = lazy(() => import("./pages/admin/AdminMetricsPage"));
const AdminHealthPage = lazy(() => import("./pages/admin/AdminHealthPage"));
const AdminMonatPage = lazy(() => import("./pages/admin/AdminMonatPage"));
const AdminSettingsPage = lazy(() => import("./pages/admin/AdminSettingsPage"));
const SuchePage = lazy(() => import("./pages/SuchePage"));
const DevSearchRedirect = lazy(() => import("./pages/SuchePage").then(m => ({ default: m.DevSearchRedirect })));
const FragenPage = lazy(() => import("./pages/FragenPage"));
const ErkenntnissePage = lazy(() => import("./pages/ErkenntnissePage"));
const ErkenntnisCitePage = lazy(() => import("./pages/ErkenntnisCitePage"));
const HerkunftPage = lazy(() => import("./pages/HerkunftPage"));
const BegruendungsgangPage = lazy(() => import("./pages/BegruendungsgangPage"));
const LivePage = lazy(() => import("./pages/LivePage"));
const BlogPage = lazy(() => import("./pages/BlogPage"));
const StatusPage = lazy(() => import("./pages/StatusPage"));
const StatistikPage = lazy(() => import("./pages/StatistikPage"));
const ProjektPage = lazy(() => import("./pages/ProjektPage"));
const InfoPage = lazy(() => import("./pages/InfoPage"));
const ErkundenPage = lazy(() => import("./pages/ErkundenPage"));
const LesepfadePage = lazy(() => import("./pages/LesepfadePage"));
const ZeitrafferPage = lazy(() => import("./pages/ZeitrafferPage"));
const DialogePage = lazy(() => import("./pages/DialogePage"));
const HoerenPage = lazy(() => import("./pages/HoerenPage"));
const FortschreibungPage = lazy(() => import("./pages/FortschreibungPage"));
const MeineBegriffePage = lazy(() => import("./pages/MeineBegriffePage"));
const DuellPage = lazy(() => import("./pages/DuellPage"));
const WerkstattPage = lazy(() => import("./pages/WerkstattPage"));
const EnkiduPage = lazy(() => import("./pages/EnkiduPage"));

// Wrapper: Sub-Pages laufen alle unter dem globalen AppFrame.
// Home (/) bleibt aussen vor — seine eigene Reading-UI bestimmt das Frame.
function Framed({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}

function Router() {
  const fallback = <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SERIF_BODY, fontStyle: "italic", color: "#888" }}>lädt …</div>;
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/en"} component={Home} />
      <Route path={"/enkidu"}>
        <Suspense fallback={fallback}><EnkiduPage /></Suspense>
      </Route>
      {/* English locale routes — same components, locale resolved from URL prefix. */}
      <Route path={"/en/resonanzen"}>
        <Framed><Suspense fallback={fallback}><ResonanzenPage /></Suspense></Framed>
      </Route>
      <Route path={"/en/philosophie"}>
        <Framed><Suspense fallback={fallback}><PhilosophyPage /></Suspense></Framed>
      </Route>
      <Route path={"/en/begriffsnetz"}>
        <Framed><Suspense fallback={fallback}><ConceptGraphPage /></Suspense></Framed>
      </Route>
      <Route path={"/resonanzen"}>
        <Framed><Suspense fallback={fallback}><ResonanzenPage /></Suspense></Framed>
      </Route>
      <Route path={"/philosophie"}>
        <Framed><Suspense fallback={fallback}><PhilosophyPage /></Suspense></Framed>
      </Route>
      <Route path={"/begriffsnetz"}>
        <Framed><Suspense fallback={fallback}><ConceptGraphPage /></Suspense></Framed>
      </Route>
      <Route path={"/erkunden"}>
        <Framed><Suspense fallback={fallback}><ErkundenPage /></Suspense></Framed>
      </Route>
      <Route path={"/werk/:chapter?"}>
        <Framed><Suspense fallback={fallback}><WerkPage /></Suspense></Framed>
      </Route>
      <Route path={"/en/meine-begriffe"}>
        <Framed><Suspense fallback={fallback}><MeineBegriffePage /></Suspense></Framed>
      </Route>
      <Route path={"/meine-begriffe"}>
        <Framed><Suspense fallback={fallback}><MeineBegriffePage /></Suspense></Framed>
      </Route>
      <Route path={"/mein-werk"}>
        <Framed><Suspense fallback={fallback}><MeinWerkPage /></Suspense></Framed>
      </Route>
      <Route path={"/lesepfade/:slug"}>
        <Framed><Suspense fallback={fallback}><LesepfadePage /></Suspense></Framed>
      </Route>
      <Route path={"/lesepfade"}>
        <Framed><Suspense fallback={fallback}><LesepfadePage /></Suspense></Framed>
      </Route>
      <Route path={"/zeitraffer"}>
        <Framed><Suspense fallback={fallback}><ZeitrafferPage /></Suspense></Framed>
      </Route>
      <Route path={"/dialoge/:conceptId"}>
        <Framed><Suspense fallback={fallback}><DialogePage /></Suspense></Framed>
      </Route>
      <Route path={"/dialoge"}>
        <Framed><Suspense fallback={fallback}><DialogePage /></Suspense></Framed>
      </Route>
      <Route path={"/hoeren"}>
        <Framed><Suspense fallback={fallback}><HoerenPage /></Suspense></Framed>
      </Route>
      <Route path={"/fortschreibung"}>
        <Framed><Suspense fallback={fallback}><FortschreibungPage /></Suspense></Framed>
      </Route>
      <Route path={"/werkstatt/:code"}>
        <Framed><Suspense fallback={fallback}><WerkstattPage /></Suspense></Framed>
      </Route>
      <Route path={"/werkstatt"}>
        <Framed><Suspense fallback={fallback}><WerkstattPage /></Suspense></Framed>
      </Route>
      <Route path={"/duelle"}>
        <Framed><Suspense fallback={fallback}><DuellPage /></Suspense></Framed>
      </Route>
      <Route path={"/begriff/:id"}>
        <Framed><Suspense fallback={fallback}><BegriffePage /></Suspense></Framed>
      </Route>
      <Route path={"/begriffe"}>
        <Framed><Suspense fallback={fallback}><BegriffePage /></Suspense></Framed>
      </Route>
      <Route path={"/landkarte"}>
        <Framed><Suspense fallback={fallback}><LandkartePage /></Suspense></Framed>
      </Route>
      <Route path={"/en/landkarte"}>
        <Framed><Suspense fallback={fallback}><LandkartePage /></Suspense></Framed>
      </Route>
      <Route path={"/resonanz/:id"}>
        <Framed><Suspense fallback={fallback}><ResonanzDetailPage /></Suspense></Framed>
      </Route>
      <Route path={"/admin/metrics"}>
        <Framed><Suspense fallback={fallback}><AdminLayout><AdminMetricsPage /></AdminLayout></Suspense></Framed>
      </Route>
      <Route path={"/admin/monat"}>
        <Framed><Suspense fallback={fallback}><AdminMonatPage /></Suspense></Framed>
      </Route>
      <Route path={"/admin/health"}>
        <Framed><Suspense fallback={fallback}><AdminLayout><AdminHealthPage /></AdminLayout></Suspense></Framed>
      </Route>
      <Route path={"/admin/settings"}>
        <Framed><Suspense fallback={fallback}><AdminLayout><AdminSettingsPage /></AdminLayout></Suspense></Framed>
      </Route>
      <Route path={"/admin"}>
        <Framed><Suspense fallback={fallback}><AdminLayout><AdminCurationPage /></AdminLayout></Suspense></Framed>
      </Route>
      <Route path={"/suche"}>
        <Framed><Suspense fallback={fallback}><SuchePage /></Suspense></Framed>
      </Route>
      <Route path={"/dev/search"}>
        <Framed><Suspense fallback={fallback}><DevSearchRedirect /></Suspense></Framed>
      </Route>
      <Route path={"/fragen"}>
        <Framed><Suspense fallback={fallback}><FragenPage /></Suspense></Framed>
      </Route>
      <Route path={"/en/erkenntnisse/:id"}>
        <Framed><Suspense fallback={fallback}><ErkenntnisCitePage /></Suspense></Framed>
      </Route>
      <Route path={"/erkenntnisse/:id"}>
        <Framed><Suspense fallback={fallback}><ErkenntnisCitePage /></Suspense></Framed>
      </Route>
      <Route path={"/en/erkenntnisse"}>
        <Framed><Suspense fallback={fallback}><ErkenntnissePage /></Suspense></Framed>
      </Route>
      <Route path={"/herkunft"}>
        <Framed><Suspense fallback={fallback}><HerkunftPage /></Suspense></Framed>
      </Route>
      <Route path={"/begruendungsgang"}>
        <Framed><Suspense fallback={fallback}><BegruendungsgangPage /></Suspense></Framed>
      </Route>
      <Route path={"/erkenntnisse"}>
        <Framed><Suspense fallback={fallback}><ErkenntnissePage /></Suspense></Framed>
      </Route>
      <Route path={"/live"}>
        <Framed><Suspense fallback={fallback}><LivePage /></Suspense></Framed>
      </Route>
      <Route path={"/blog"}>
        <Framed><Suspense fallback={fallback}><BlogPage /></Suspense></Framed>
      </Route>
      <Route path={"/status"}>
        <Framed><Suspense fallback={fallback}><StatusPage /></Suspense></Framed>
      </Route>
      <Route path={"/projekt"}>
        <Framed><Suspense fallback={fallback}><ProjektPage /></Suspense></Framed>
      </Route>
      <Route path={"/impressum"}>
        <Framed><Suspense fallback={fallback}><InfoPage kind="impressum" /></Suspense></Framed>
      </Route>
      <Route path={"/kontakt"}>
        <Framed><Suspense fallback={fallback}><InfoPage kind="kontakt" /></Suspense></Framed>
      </Route>
      <Route path={"/nutzungsbedingungen"}>
        <Framed><Suspense fallback={fallback}><InfoPage kind="nutzung" /></Suspense></Framed>
      </Route>
      <Route path={"/lizenz"}>
        <Framed><Suspense fallback={fallback}><InfoPage kind="lizenz" /></Suspense></Framed>
      </Route>
      <Route path={"/datenschutz"}>
        <Framed><Suspense fallback={fallback}><InfoPage kind="datenschutz" /></Suspense></Framed>
      </Route>
      <Route path={"/statistik"}>
        <Framed><Suspense fallback={fallback}><StatistikPage /></Suspense></Framed>
      </Route>
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  useEffect(() => {
    import("virtual:pwa-register")
      .then(({ registerSW }) => {
        registerSW({
          onNeedRefresh() {
            window.dispatchEvent(new Event("pwa-need-refresh"));
          },
        });
      })
      .catch(() => { /* nur im Build mit Service Worker */ });
  }, []);
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
      >
        <TooltipProvider>
          <Toaster />
          <OfflineNotice />
          <InstallBanner />
          <BridgeBand />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
