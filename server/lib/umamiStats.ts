/**
 * Aggregierte Umami-Zahlen für den Monatsbericht.
 * Nur Summen und Pfade. Keine IP, keine Sitzung.
 * Fehlt eine der drei Variablen, bleibt der Bericht ohne diesen Block.
 */
export interface UmamiConfig {
  url: string;
  token: string;
  websiteId: string;
}

export interface UmamiPage {
  path: string;
  views: number;
}

export interface UmamiEvent {
  name: string;
  count: number;
}

export type UmamiReport =
  | { configured: false }
  | { configured: true; ok: false; error: string }
  | {
      configured: true;
      ok: true;
      pageviews: number;
      visitors: number;
      visits: number;
      pages: UmamiPage[];
      events: UmamiEvent[];
    };

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^(?:[0-9a-f]{0,4}:){2,}[0-9a-f]{0,4}$/i;

export function umamiConfig(env: NodeJS.ProcessEnv = process.env): UmamiConfig | null {
  const url = (env.UMAMI_API_URL ?? "").trim().replace(/\/+$/, "");
  const token = (env.UMAMI_API_TOKEN ?? "").trim();
  const websiteId = (env.UMAMI_WEBSITE_ID ?? "").trim();
  if (!url || !token || !websiteId) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  return { url, token, websiteId };
}

export function monthWindow(now = new Date()): { startAt: number; endAt: number } {
  return {
    startAt: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    endAt: now.getTime(),
  };
}

function metricNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && typeof (value as { value?: unknown }).value === "number") {
    return (value as { value: number }).value;
  }
  return 0;
}

function cleanLabel(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (!text || text.length > 200 || IPV4.test(text) || IPV6.test(text)) return "";
  return text;
}

export function readUmamiPayload(stats: unknown, pages: unknown, events: unknown): Omit<Extract<UmamiReport, { ok: true }>, "configured" | "ok"> {
  const body = stats && typeof stats === "object" ? stats as Record<string, unknown> : {};
  const list = (raw: unknown): Array<{ label: string; count: number }> => {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap(item => {
      if (!item || typeof item !== "object") return [];
      const row = item as { x?: unknown; y?: unknown };
      const label = cleanLabel(row.x);
      const count = metricNumber(row.y);
      if (!label || count <= 0) return [];
      return [{ label, count }];
    });
  };
  return {
    pageviews: metricNumber(body.pageviews),
    visitors: metricNumber(body.visitors),
    visits: metricNumber(body.visits),
    pages: list(pages).slice(0, 8).map(row => ({ path: row.label, views: row.count })),
    events: list(events).slice(0, 8).map(row => ({ name: row.label, count: row.count })),
  };
}

export async function loadUmamiReport(
  now = new Date(),
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<UmamiReport> {
  const config = umamiConfig(env);
  if (!config) return { configured: false };
  const { startAt, endAt } = monthWindow(now);
  const base = config.url.replace(/\/api$/, "");
  const token = config.token;
  const query = `startAt=${startAt}&endAt=${endAt}`;
  const website = encodeURIComponent(config.websiteId);
  async function get(path: string): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
    const res = await fetchImpl(`${base}/api/websites/${website}/${path}${path.includes("?") ? "&" : "?"}${query}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, body: await res.json() };
  }
  try {
    const stats = await get("stats");
    if (!stats.ok) return { configured: true, ok: false, error: `Umami antwortet mit HTTP ${stats.status}.` };
    const [pages, events] = await Promise.all([get("metrics?type=path"), get("metrics?type=event")]);
    const parsed = readUmamiPayload(stats.body, pages.ok ? pages.body : [], events.ok ? events.body : []);
    return { configured: true, ok: true, ...parsed };
  } catch {
    return { configured: true, ok: false, error: "Umami ist nicht erreichbar." };
  }
}
