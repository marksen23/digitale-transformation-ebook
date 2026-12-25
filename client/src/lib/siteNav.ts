/**
 * Gemeinsame Standort-Navigation — eine Quelle für AppFrame (Desktop-
 * Dropdown + schmaler Drawer) und das mobile Inhaltsverzeichnis
 * (MobileIndexOverlay). Ohne diese Liste drifteten beide Menüs auseinander:
 * Enkidu war nur als Overlay in der Desktop-Lese-UI erreichbar und fehlte
 * auf dem Telefon komplett.
 *
 * Status bleibt bewusst nur im Mobile-Index (und als Footer-Link im
 * AppFrame-Drawer) — öffentliche Ecke, aber kein Cluster-Eintrag auf dem
 * Desktop, wie bisher.
 */
/** Mehr Einträge pro Cluster machen aus dem Menü wieder ein Regal. Neue
 *  Bereiche gehören dann mit `under` auf eine Sammelseite. */
export const MAX_CLUSTER_ITEMS = 5;

export type NavSurface = "appFrame" | "mobileIndex";

export interface SiteNavItem {
  href: string;
  /** Kurzer deutscher Name (Mobile-Index, globale Suche). */
  label: string;
  i18nKey: string;
  match: RegExp;
  /** Rechte Mono-Spalte im Mobile-Index, Fallback wenn kein Zähler da ist. */
  mobileSub?: string;
  /** Sammelseite, unter der dieser Bereich liegt. Er steht dann in keinem
   *  Menü, bleibt aber über die Sammelseite und die Bereichssuche erreichbar. */
  under?: string;
  /** Ein Satz für die Sammelseite; Pflicht, sobald `under` gesetzt ist. */
  hint?: string;
  /** Fehlt die Angabe, erscheint der Eintrag auf beiden Flächen. */
  surfaces?: NavSurface[];
}

export interface SiteNavCluster {
  key: string;
  label: string;
  i18nKey: string;
  items: SiteNavItem[];
}

export const SITE_NAV_CLUSTERS: SiteNavCluster[] = [
  {
    key: "lesen",
    label: "Lesen",
    i18nKey: "nav.read",
    items: [
      { href: "/",       label: "Werk",       i18nKey: "nav.werk",    match: /^\/$/ },
      { href: "/hoeren",  label: "Hörfassung", i18nKey: "nav.hoeren",  match: /^\/hoeren/,  mobileSub: "STIMME" },
      { href: "/projekt", label: "Projekt",    i18nKey: "nav.projekt", match: /^\/projekt/, mobileSub: "BESCHREIBUNG" },
    ],
  },
  {
    key: "erkunden",
    label: "Erkunden",
    i18nKey: "nav.cluster.erkunden",
    items: [
      { href: "/erkunden",     label: "Übersicht",    i18nKey: "nav.erkunden.overview", match: /^\/erkunden/,     mobileSub: "DREI LINSEN" },
      { href: "/suche",        label: "Suche",        i18nKey: "nav.suche",             match: /^\/suche/,        mobileSub: "STELLEN" },
      { href: "/begriffsnetz", label: "Begriffsnetz", i18nKey: "nav.begriffsnetz",      match: /^\/begriffsnetz/, mobileSub: "KARTE" },
      { href: "/landkarte",    label: "Landkarte",    i18nKey: "nav.landkarte",         match: /^\/landkarte/,    mobileSub: "WISSEN" },
      { href: "/begriffe",     label: "Begriffe",     i18nKey: "nav.begriffe",          match: /^\/begriff(e$|\/)/, mobileSub: "WORT",
        under: "/erkunden", hint: "Jeder Begriff auf einer eigenen Seite, mit seinen Verbindungen." },
      { href: "/duelle",       label: "Duelle",       i18nKey: "nav.duelle",            match: /^\/duelle/,       mobileSub: "STIMME",
        under: "/erkunden", hint: "Zwei Begriffe, eine Stimme, eine Begründung." },
      { href: "/philosophie",  label: "Philosophie",  i18nKey: "nav.philosophie",       match: /^\/philosophie/,  mobileSub: "VERORTUNG" },
    ],
  },
  {
    key: "mitdenken",
    label: "Mitdenken",
    i18nKey: "nav.cluster.mitdenken",
    items: [
      { href: "/enkidu",       label: "Enkidu",       i18nKey: "nav.enkidu",       match: /^\/enkidu/,       mobileSub: "BEGEGNUNG" },
      { href: "/fragen",       label: "Fragen",       i18nKey: "nav.fragen",       match: /^\/fragen/,       mobileSub: "OFFEN" },
      { href: "/erkenntnisse", label: "Erkenntnisse", i18nKey: "nav.erkenntnisse", match: /^\/erkenntnisse/ },
      { href: "/herkunft", label: "Herkunft", i18nKey: "nav.herkunft", match: /^\/herkunft/, mobileSub: "MODELL",
        under: "/wachstum", hint: "Was von einem Modell stammt und was ein Mensch freigegeben hat." },
      { href: "/begruendungsgang", label: "Begründungsgang", i18nKey: "nav.begruendungsgang", match: /^\/begruendungsgang/, mobileSub: "GANG",
        under: "/wachstum", hint: "Aufgenommene Argumente mit Prämissen, Schlussform und Folgerung." },
      { href: "/resonanzen",   label: "Wissen",       i18nKey: "nav.resonanzen",   match: /^\/resonanzen/,   mobileSub: "BEGEGNUNGEN" },
      { href: "/live",         label: "Live",         i18nKey: "nav.live",         match: /^\/live/,         mobileSub: "STROM",
        under: "/wachstum", hint: "Die jüngsten Begegnungen, das Neueste zuerst." },
      { href: "/statistik",    label: "Statistik",    i18nKey: "nav.statistik",    match: /^\/statistik/,    mobileSub: "ZAHLEN",
        under: "/wachstum", hint: "Wie sich der Korpus auf Bereiche, Status und Monate verteilt." },
      { href: "/wachstum",     label: "Wie das Werk wächst", i18nKey: "nav.wachstum", match: /^\/wachstum/, mobileSub: "EINBLICKE" },
      { href: "/status",       label: "Status",       i18nKey: "nav.status",       match: /^\/status/,       mobileSub: "ÖFFENTLICH", surfaces: ["mobileIndex"] },
    ],
  },
  {
    key: "meins",
    label: "Meins",
    i18nKey: "nav.cluster.meins",
    items: [
      { href: "/mein-werk", label: "Mein Werk", i18nKey: "nav.meinwerk", match: /^\/mein-werk/, mobileSub: "TRAJEKTORIE" },
      { href: "/meine-begriffe", label: "Meine Begriffe", i18nKey: "nav.meinebegriffe", match: /^\/(?:en\/)?meine-begriffe/, mobileSub: "MERKER" },
      { href: "/blog",      label: "Blog",      i18nKey: "nav.blog",     match: /^\/blog/ },
    ],
  },
];

export function navClustersFor(surface: NavSurface): SiteNavCluster[] {
  return SITE_NAV_CLUSTERS
    .map(cluster => ({
      ...cluster,
      items: cluster.items.filter(item => !item.under && (!item.surfaces || item.surfaces.includes(surface))),
    }))
    .filter(cluster => cluster.items.length > 0);
}

export function navItemsFor(surface: NavSurface): SiteNavItem[] {
  return navClustersFor(surface).flatMap(cluster => cluster.items);
}

/** Bereiche einer Sammelseite, in Katalog-Reihenfolge. */
export function navItemsUnder(hub: string): SiteNavItem[] {
  return SITE_NAV_CLUSTERS.flatMap(cluster => cluster.items).filter(item => item.under === hub);
}

/** Aktiv ist ein Menüpunkt auch auf den Seiten, die unter ihm liegen. */
export function isNavItemActive(item: SiteNavItem, path: string): boolean {
  return item.match.test(path) || navItemsUnder(item.href).some(child => child.match.test(path));
}
