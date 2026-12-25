import { describe, expect, it } from "vitest";
import { areasSource } from "@/lib/search/sources/areas";

describe("areasSource", () => {
  it("finds Enkidu as a Mitdenken area", () => {
    const hits = areasSource.search("Enkidu");
    const hit = hits.find(h => h.anchor === "/enkidu");
    expect(hit).toBeTruthy();
    expect(hit?.title).toBe("Enkidu");
    expect(hit?.snippet).toBe("Mitdenken");
  });

  it("finds Hörfassung as a Lesen area", () => {
    const hits = areasSource.search("Hörfassung");
    const hit = hits.find(h => h.anchor === "/hoeren");
    expect(hit).toBeTruthy();
    expect(hit?.title).toBe("Hörfassung");
    expect(hit?.snippet).toBe("Lesen");
  });

  it("still finds areas that left the menu for a hub page", () => {
    expect(areasSource.search("Statistik").map(h => h.anchor)).toContain("/statistik");
    expect(areasSource.search("Duelle").map(h => h.anchor)).toContain("/duelle");
  });
});
