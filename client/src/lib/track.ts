/**
 * Umami-Ereignisse. Ohne geladenes Script passiert nichts.
 * Die Website-ID kommt nicht aus dem Code, sondern aus
 * VITE_ANALYTICS_WEBSITE_ID zum Bauzeitpunkt.
 */

type Umami = {
  track?: (event: string, data?: Record<string, string | number>) => void;
};

function umami(): Umami | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as Window & { umami?: Umami }).umami;
  if (!candidate || typeof candidate.track !== "function") return null;
  return candidate;
}

export function track(event: string, data?: Record<string, string | number>): void {
  const client = umami();
  if (!client?.track) return;
  try {
    client.track(event, data);
  } catch {
    // Messung darf die Seite nicht stören.
  }
}

export function trackNewsletterSignup(): void {
  track("newsletter-signup");
}

export function trackErkenntnisShare(id: string): void {
  track("erkenntnis-share", { id });
}

export function trackLesepfadStart(slug: string): void {
  track("lesepfad-start", { slug });
}

export function trackDuellVote(id: string): void {
  track("duell-vote", { id });
}
