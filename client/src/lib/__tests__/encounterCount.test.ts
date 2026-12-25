import { describe, expect, it } from "vitest";
import { latestEncounterCount } from "@/lib/encounterCount";

describe("latestEncounterCount", () => {
  it("takes the last bucket", () => {
    expect(latestEncounterCount({ buckets: [{ totalEntries: 92 }, { totalEntries: 714 }] })).toBe(714);
  });
  it("returns null instead of inventing a number", () => {
    for (const bad of [null, {}, { buckets: [] }, { buckets: [{}] }, { buckets: [{ totalEntries: 0 }] }]) {
      expect(latestEncounterCount(bad)).toBeNull();
    }
  });
});
