/**
 * Brücke von digitale-transformation-ebook.de (Heim der Bücher) nach
 * resonanzvernunft.com (Heim der Denkrichtung und des Metawerks).
 *
 * Pfade entsprechen der Astro-Seite in marksen23/Resonanzvernunft, PR #1,
 * Branch `cursor/resonanzvernunft-mvp-93dc` (Commit 64ccc5c):
 *
 * - Denkrichtung: `/` (Startseite).
 * - Spannungen: `/spannungen/<id>/` — `id` aus `prompts/metawerk/spannungen.json`,
 *   abschließender Slash wie in `scripts/lib/content.mjs` (`href`).
 * - Begriffe: `/begriffsnetz/#begriff-<nodeId>` — Anker `begriff-${node.id}`
 *   in `src/pages/begriffsnetz.astro`.
 * - Bestimmungen: `/bestimmungen/<slug>/` — Slug = Ordner unter
 *   `content/metawerk/bestimmungen/`.
 *
 * Sichtbar erst, wenn das Flag an ist. Default aus: die Domain ist noch
 * nicht live. `VITE_*` brennt Vite ins Frontend (Build); der Server liest
 * dieselben Namen zur Laufzeit. `RESONANZVERNUNFT_*` ohne Präfix gilt nur
 * serverseitig, falls die Vite-Variable dort nicht gesetzt ist.
 */

export const DEFAULT_ORIGIN = "https://resonanzvernunft.com";

export const DIRECTION_PATH = "/";
export const BESTIMMUNGEN_PATH = "/bestimmungen/";
export const BEGRIFFSNETZ_PATH = "/begriffsnetz/";

/** Begriff im lesenden Netz der neuen Seite. */
export const RESONANZVERNUNFT_CONCEPT_ID = "resonanzvernunft";

const LIVE_VALUES = new Set(["1", "true", "yes", "on"]);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface TensionPage {
  /** Id aus prompts/metawerk/spannungen.json. */
  id: string;
  titel: string;
  /** Pfad auf resonanzvernunft.com, mit abschließendem Slash. */
  path: string;
  /**
   * Begriffs- oder Prinzip-Gruppen-Ids, unter denen die Spannung im
   * Begriffsnetz dieser Seite steht. Leer: hier keine Fläche.
   */
  surfaces: readonly string[];
}

export const TENSIONS: readonly TensionPage[] = [
  {
    id: "antwortfaehigkeit-ohne-intentionalitaet",
    titel: "Antwortfähigkeit ohne Intentionalität",
    path: "/spannungen/antwortfaehigkeit-ohne-intentionalitaet/",
    surfaces: [],
  },
  {
    id: "epistemologische-wendung-rosa",
    titel: "Vierfache Abgrenzung und epistemologische Wendung gegenüber Rosa",
    path: "/spannungen/epistemologische-wendung-rosa/",
    surfaces: [],
  },
  {
    id: "schattenlicht-weltfaltung",
    titel: "Schattenlicht-Prinzip und Weltfaltung",
    path: "/spannungen/schattenlicht-weltfaltung/",
    // Weltfaltung ist ein Begriff, Schattenlicht die Prinzip-Gruppe.
    surfaces: ["weltfaltung", "schattenlicht"],
  },
  {
    id: "resonanzimperativ-kritik",
    titel: "Resonanzimperativ und Kritik resonanzverhindernder Strukturen",
    path: "/spannungen/resonanzimperativ-kritik/",
    surfaces: ["resonanzimperativ"],
  },
  {
    id: "relationale-ontologie-asymmetrie",
    titel: "Relationale Ontologie mit expliziter Asymmetrie",
    path: "/spannungen/relationale-ontologie-asymmetrie/",
    surfaces: [],
  },
];

export interface BridgeConfig {
  live: boolean;
  origin: string;
}

export function parseBridgeFlag(value: string | undefined | null): boolean {
  return LIVE_VALUES.has((value ?? "").trim().toLowerCase());
}

/** Nur http(s)-Origin, Pfad ohne Query. Alles andere fällt auf die Default-Domain. */
export function normalizeOrigin(value: string | undefined | null): string {
  const raw = (value ?? "").trim();
  if (!raw) return DEFAULT_ORIGIN;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_ORIGIN;
    const path = url.pathname.replace(/\/+$/, "");
    return path ? `${url.origin}${path}` : url.origin;
  } catch {
    return DEFAULT_ORIGIN;
  }
}

export function bridgeConfig(input: {
  live?: string | null;
  url?: string | null;
}): BridgeConfig {
  return {
    live: parseBridgeFlag(input.live),
    origin: normalizeOrigin(input.url),
  };
}

export function serverBridgeConfig(env: NodeJS.ProcessEnv = process.env): BridgeConfig {
  return bridgeConfig({
    live: env.VITE_RESONANZVERNUNFT_LIVE ?? env.RESONANZVERNUNFT_LIVE,
    url: env.VITE_RESONANZVERNUNFT_URL ?? env.RESONANZVERNUNFT_URL,
  });
}

export function bridgeHref(origin: string, path: string): string {
  const base = origin.replace(/\/+$/, "");
  if (path === "/" || path === "") return `${base}/`;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function begriffPath(nodeId: string): string {
  return `${BEGRIFFSNETZ_PATH}#begriff-${nodeId}`;
}

export function pageForTension(id: string): string | null {
  return TENSIONS.find(tension => tension.id === id)?.path ?? null;
}

/**
 * Zielseite, wenn diese Id im Begriffsnetz als Begriff oder Prinzip-Gruppe
 * gezeigt wird. Andere Begriffe bleiben ohne Link.
 */
export function pageForSurface(id: string): string | null {
  if (id === RESONANZVERNUNFT_CONCEPT_ID) return begriffPath(id);
  for (const tension of TENSIONS) {
    if (tension.surfaces.includes(id)) return tension.path;
  }
  return null;
}

export function bestimmungPath(slug: string): string | null {
  if (!SLUG.test(slug)) return null;
  return `/bestimmungen/${slug}/`;
}

/**
 * Kanonische URL einer Bestimmung auf resonanzvernunft.com.
 * `null`, solange die Brücke aus ist oder der Slug nicht taugt.
 * Diese Seite liefert die Texte nicht als HTML — der Wert ist der Vertrag
 * für den Fall, dass eine Route sie doch ausliefert.
 */
export function bestimmungCanonical(slug: string, cfg: BridgeConfig = serverBridgeConfig()): string | null {
  if (!cfg.live) return null;
  const path = bestimmungPath(slug);
  return path ? bridgeHref(cfg.origin, path) : null;
}
