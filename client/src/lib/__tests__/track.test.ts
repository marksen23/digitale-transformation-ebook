// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { track, trackDuellVote, trackErkenntnisShare, trackLesepfadStart, trackNewsletterSignup } from "@/lib/track";

afterEach(() => {
  delete (window as Window & { umami?: unknown }).umami;
});

describe("Umami-Ereignisse", () => {
  it("tun nichts, solange kein Script geladen ist", () => {
    expect(() => {
      track("newsletter-signup");
      trackNewsletterSignup();
      trackErkenntnisShare("ERK-1");
      trackLesepfadStart("echo-antwort");
      trackDuellVote("schatten-licht");
    }).not.toThrow();
  });

  it("geben den Namen an Umami weiter, wenn es da ist", () => {
    const calls: Array<{ event: string; data?: Record<string, string | number> }> = [];
    (window as Window & { umami?: { track: (event: string, data?: Record<string, string | number>) => void } }).umami = {
      track(event, data) { calls.push({ event, data }); },
    };
    trackNewsletterSignup();
    trackErkenntnisShare("ERK-1");
    trackLesepfadStart("echo-antwort");
    trackDuellVote("schatten-licht");
    expect(calls.map(call => call.event)).toEqual([
      "newsletter-signup",
      "erkenntnis-share",
      "lesepfad-start",
      "duell-vote",
    ]);
  });
});
