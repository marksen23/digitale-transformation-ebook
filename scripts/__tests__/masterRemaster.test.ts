import { describe, expect, it } from "vitest";
import { parseFrontmatter } from "../../shared/frontmatter.js";
import {
  autoPublishedFromFrontmatter,
  buildAdminMasterMarkdown,
  parsePreviousMaster,
  shouldCarryAutoPublished,
} from "../../shared/masterRemaster.js";

const NOW = "2026-12-16T21:40:11.343Z";
const SYNTHESIS = "## Synthese\n\nEin geschlossener Gedanke.\n\n## Offene Frage\n\nWas folgt daraus?";
const OPEN: { known: true; masterIds: string[] } = { known: true, masterIds: [] };

function previousMd(opts: { id: string; autoPublished?: boolean; status?: string; anchor?: string }): string {
  const lines = [
    "---",
    `id: ${opts.id}`,
    "ts: 2026-11-11T16:41:48.453Z",
    "created_at: 2026-11-11T16:41:48.453Z",
    "endpoint: dialog",
    `anchor: ${opts.anchor ?? "dialog:freier"}`,
    "is_master: true",
    "master_of: [A, B]",
    "variant_count: 2",
    "nodeIds: [freier]",
    `status: ${opts.status ?? "published"}`,
  ];
  if (opts.autoPublished) lines.push("auto_published: true");
  lines.push(
    "content_hash: 5858a10f9e9c69be",
    "llm: gemini-2.5-pro",
    "audit_trail:",
    "  - event: synthesized",
    "    ts: 2026-11-11T16:41:48.453Z",
    "    actor: regenerate-erkenntnisse",
    "    source_ids: [A, B]",
    "---",
    "",
    "## Frage",
    "",
    "Synthese von 2 Varianten zu: dialog:freier",
    "",
    "## Antwort",
    "",
    SYNTHESIS,
    "",
  );
  return lines.join("\n");
}

function remaster(previousContent: string, withdrawn = OPEN) {
  const previous = parsePreviousMaster(previousContent);
  expect(previous).not.toBeNull();
  return buildAdminMasterMarkdown({
    endpoint: "dialog",
    anchor: previous!.anchor || "dialog:freier",
    now: NOW,
    variantIds: ["A", "B", "C"],
    synthesisText: SYNTHESIS,
    model: "gemini-2.5-pro",
    previous,
    withdrawn,
  });
}

describe("Re-Master autoPublished", () => {
  it("übernimmt autoPublished vom vorherigen Master", () => {
    const result = remaster(previousMd({ id: "MASTER-4EFD4AA4", autoPublished: true }));
    const { fm } = parseFrontmatter(result.markdown);
    expect(result.masterId).toBe("MASTER-4EFD4AA4");
    expect(result.autoPublished).toBe(true);
    expect(fm.auto_published).toBe("true");
    expect(autoPublishedFromFrontmatter(fm)).toBe(true);
    expect(fm.status).toBe("published");
    expect(shouldCarryAutoPublished({
      previous: parsePreviousMaster(previousMd({ id: "MASTER-4EFD4AA4", autoPublished: true })),
      withdrawn: OPEN,
    })).toBe(true);
  });

  it("setzt kein autoPublished, wenn der Vorgänger keines hatte", () => {
    const result = remaster(previousMd({ id: "MASTER-ADMIN01", autoPublished: false }));
    const { fm } = parseFrontmatter(result.markdown);
    expect(result.autoPublished).toBe(false);
    expect(fm.auto_published).toBeUndefined();
    expect(autoPublishedFromFrontmatter(fm)).toBe(false);
    expect(result.markdown).not.toContain("auto_published:");
  });

  it("veröffentlicht einen zurückgezogenen Master nicht erneut automatisch", () => {
    const previous = previousMd({
      id: "MASTER-4EFD4AA4",
      autoPublished: true,
      status: "raw",
    });
    const result = remaster(previous, { known: true, masterIds: ["MASTER-4EFD4AA4"] });
    const { fm } = parseFrontmatter(result.markdown);
    expect(result.autoPublished).toBe(false);
    expect(fm.auto_published).toBeUndefined();
    expect(autoPublishedFromFrontmatter(fm)).toBe(false);
    expect(fm.status).toBe("raw");
    expect(result.markdown).not.toContain("auto_published:");
  });

  it("sperrt auch, wenn die Withdrawn-Liste den Anker statt der ID trägt", () => {
    const result = remaster(
      previousMd({ id: "MASTER-4EFD4AA4", autoPublished: true }),
      { known: true, masterIds: ["dialog:freier"] },
    );
    expect(result.autoPublished).toBe(false);
    expect(parseFrontmatter(result.markdown).fm.auto_published).toBeUndefined();
  });

  it("trägt autoPublished nicht, wenn die Withdrawn-Liste unbekannt ist", () => {
    const result = remaster(
      previousMd({ id: "MASTER-4EFD4AA4", autoPublished: true }),
      { known: false, masterIds: [] },
    );
    expect(result.autoPublished).toBe(false);
    expect(result.markdown).not.toContain("auto_published:");
  });

  it("setzt bei einem neuen Master kein autoPublished", () => {
    const result = buildAdminMasterMarkdown({
      endpoint: "dialog",
      anchor: "dialog:freier",
      now: NOW,
      variantIds: ["A", "B"],
      synthesisText: SYNTHESIS,
      model: "gemini-2.5-pro",
      previous: null,
      withdrawn: OPEN,
    });
    expect(result.autoPublished).toBe(false);
    expect(result.markdown).not.toContain("auto_published:");
    expect(result.masterId).toMatch(/^MASTER-[0-9A-F]{8}$/);
  });
});
