/**
 * Der echte Bereich content/metawerk muss die Schutzwälle bestehen
 * (wie enkiduClosing.test.ts für den Korpus). Die Unveränderlichkeit
 * gegenüber main prüft zusätzlich `pnpm metawerk validate --base …` in CI.
 */
import { describe, expect, it } from "vitest";
import { validateAll } from "../metawerk/lib/validate";

describe("content/metawerk", () => {
  it("hat keine Schutzwall-Fehler", () => {
    const fehler = validateAll().filter(p => p.schwere === "fehler");
    expect(fehler.map(p => `${p.id} ${p.regel}: ${p.detail}`)).toEqual([]);
  });
});
