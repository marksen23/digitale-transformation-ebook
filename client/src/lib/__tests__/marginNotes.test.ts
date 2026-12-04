import { describe, expect, it } from "vitest";
import type { PublicDialogEntry } from "@/lib/dialogThreads";
import {
  citeStelle,
  erkenntnisseByChunk,
  fallbackParagraphId,
  paragraphAnchor,
  paragraphPermalink,
  threadsByChunk,
} from "@/lib/marginNotes";

function entry(partial: Partial<PublicDialogEntry> & Pick<PublicDialogEntry, "id">): PublicDialogEntry {
  return {
    ts: "2026-05-01T00:00:00Z",
    endpoint: "dialog",
    status: "published",
    prompt: "Was bleibt von der Stimme?",
    response: "Sie trägt den Bruch.\n\nWie antwortet der Andere?",
    nodeIds: ["resonanz"],
    contextMeta: { kind: "weiterdenken", werk_passages: [{ id: "chunk-1" }] },
    ...partial,
  };
}

describe("Absatz-Permalink", () => {
  it("baut einen stabilen Anker und einen Zitiersatz", () => {
    expect(paragraphAnchor("abc/def")).toBe("absatz-abcdef");
    expect(paragraphPermalink("vorwort", "abc", "https://example.test")).toBe(
      "https://example.test/werk/vorwort#absatz-abc",
    );
    const cite = citeStelle({
      text: "Dieses Werk entstand in einer Zeit.",
      chapterTitle: "Vorwort",
      url: "https://example.test/werk/vorwort#absatz-abc",
    });
    expect(cite.startsWith("„Dieses Werk entstand in einer Zeit.“") || cite.includes("Dieses Werk entstand in einer Zeit.")).toBe(true);
    expect(cite).toContain("Vorwort");
    expect(cite).toContain("#absatz-abc");
    expect(fallbackParagraphId("vorwort", "gleich")).toBe(fallbackParagraphId("vorwort", "gleich"));
  });
});

describe("Randnoten", () => {
  it("hängt Erkenntnisse und Dialogfäden an die Stelle, die sie zitieren", () => {
    const entries = [
      entry({ id: "antwort" }),
      entry({
        id: "folge",
        ts: "2026-05-02T00:00:00Z",
        prompt: "Wie antwortet der Andere? [Leser-Antwort] Indem er zögert.",
        response: "Das Zögern ist schon die Antwort.",
        contextMeta: { kind: "weiterdenken", werk_passages: [{ id: "chunk-1" }] },
      }),
    ];
    const erk = erkenntnisseByChunk(entries, [{
      id: "ERK-1",
      kernsatz: "Die Stimme trägt den Bruch.",
      answerId: "antwort",
      questionSourceId: "andere",
      actor: "auto",
    }]);
    expect(erk.get("chunk-1")?.map(item => item.id)).toEqual(["ERK-1"]);
    const threads = threadsByChunk(entries);
    expect(threads.get("chunk-1")?.length).toBe(1);
    expect(threads.get("chunk-1")?.[0].steps).toBe(2);
    expect(threads.get("chunk-2")).toBeUndefined();
  });
});
