/**
 * Sprachpräfix in Pfaden — eine Quelle für Router, Rahmen und Seiten.
 *
 * `/en/<pfad>` ist dieselbe Seite wie `/<pfad>`, nur mit englischer
 * Oberfläche. Früher stand jede englische Route einzeln in App.tsx; die Liste
 * hinkte dem Menü nach, und 14 der 21 Menüpunkte führten unter /en auf 404.
 * Jetzt löst der Router den Pfad ohne Präfix auf. Server-Pendant:
 * `stripLocale` in server/lib/seo.ts.
 */
import { matchRoute, useLocation, useRouter } from "wouter";

export function stripLocale(path: string): string {
  if (path === "/en") return "/";
  return path.startsWith("/en/") ? path.slice(3) : path;
}

export function localizeHref(href: string, locale: "de" | "en"): string {
  if (locale === "de") return href;
  return href === "/" ? "/en" : `/en${href}`;
}

/** Parameter einer Route, mit und ohne /en-Präfix; null, wenn sie nicht passt. */
export function useLocaleRouteParams(pattern: string): Record<string, string | undefined> | null {
  const { parser } = useRouter();
  const [location] = useLocation();
  const [matched, params] = matchRoute(parser, pattern, stripLocale(location));
  return matched ? (params as Record<string, string | undefined>) : null;
}
