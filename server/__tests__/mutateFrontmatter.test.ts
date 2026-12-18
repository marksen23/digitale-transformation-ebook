import { describe, it, expect } from "vitest";
import { mutateFrontmatter } from "../routes/admin/helpers.js";

describe("mutateFrontmatter", () => {
  it("serialisiert exponent-ähnliche content_hash-Hexstrings immer als gequoteten String", async () => {
    const input = [
      "---",
      "id: X",
      "content_hash: 1371952213581e14",
      "audit_trail:",
      "  - event: created",
      "    content_hash: 67488783e3172707",
      "  - event: status-changed",
      "    content_hash: deadbeef",
      "---",
      "Text bleibt.",
      "",
    ].join("\n");

    const out = await mutateFrontmatter(input, () => {});
    expect(out).toContain('content_hash: "1371952213581e14"');
    expect(out).toContain('content_hash: "67488783e3172707"');
    expect(out).toContain('content_hash: "deadbeef"');
    expect(out).not.toContain("1.371952213581e+26");
    expect(out).not.toContain(".inf");
    expect(out).toContain("Text bleibt.");

    const again = await mutateFrontmatter(out, doc => {
      doc.set("status", "approved");
      doc.set("content_hash", "1371952213581e14");
    });
    expect(again).toContain('content_hash: "1371952213581e14"');
    expect(again).toContain('content_hash: "67488783e3172707"');
    expect(again).toContain('content_hash: "deadbeef"');
    expect(again).toContain("status: approved");
    expect(again).not.toContain(".inf");
    expect(again).not.toContain("1.371952213581e+26");
    expect(again).toContain("Text bleibt.");
  });
});
