import { afterEach, describe, expect, it } from "vitest";
import {
  CONTENTS_INLINE_MAX_BYTES,
  INDEX_TOKEN_MISSING,
  contentsBodyOmitted,
  contentsGetFailure,
  decodeGithubBlob,
  interpretContentsJson,
  isContentsTooLarge,
  isIndexDocument,
  largeIndexReadFailure,
} from "../lib/githubContents.js";

const TOKEN = "test-github-token";
const saved = process.env.GITHUB_TOKEN;

afterEach(() => {
  if (saved === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = saved;
});

describe("Contents-API über 1 MB", () => {
  it("leeres content ist kein JSON — der alte Parser warf Unexpected end of JSON input", () => {
    const decoded = Buffer.from("", "base64").toString("utf-8");
    expect(decoded).toBe("");
    expect(() => JSON.parse(decoded)).toThrow(/Unexpected end of JSON input/);
  });

  it("behandelt die Live-Antwort (HTTP 200, encoding none, 2538197 Bytes) als ausgelassenen Body", () => {
    const decision = interpretContentsJson(JSON.stringify({
      sha: "df0fe8f0521b22d6632a546aada09282ca5e9d0d",
      size: 2_538_197,
      encoding: "none",
      content: "",
    }));
    expect(decision.kind).toBe("omitted");
    if (decision.kind !== "omitted") return;
    expect(decision.meta).toEqual({
      sha: "df0fe8f0521b22d6632a546aada09282ca5e9d0d",
      size: 2_538_197,
      encoding: "none",
    });
    expect(decision.meta.size).toBeGreaterThan(CONTENTS_INLINE_MAX_BYTES);
  });

  it("dekodiert einen eingebetteten Body, auch mit Zeilenumbrüchen im Base64", () => {
    const text = JSON.stringify({ generatedAt: "t", count: 0, entries: [] });
    const b64 = Buffer.from(text, "utf-8").toString("base64");
    const wrapped = b64.replace(/(.{8})/g, "$1\n");
    const decision = interpretContentsJson(JSON.stringify({
      sha: "small",
      size: text.length,
      encoding: "base64",
      content: wrapped,
    }));
    expect(decision.kind).toBe("inline");
    if (decision.kind !== "inline") return;
    expect(decision.text).toBe(text);
    expect(contentsBodyOmitted({ encoding: "base64", content: b64, size: text.length })).toBe(false);
  });

  it("erkennt too_large und nicht das Rate-Limit", () => {
    const tooLarge = "This API returns blobs up to 1 MB in size. The requested blob is too large.";
    expect(isContentsTooLarge(403, JSON.stringify({ message: tooLarge, errors: [{ code: "too_large" }] }))).toBe(true);
    expect(isContentsTooLarge(403, JSON.stringify({ message: "API rate limit exceeded" }))).toBe(false);
    expect(isContentsTooLarge(401, tooLarge)).toBe(false);
  });

  it("nennt bei 401 das gesetzte Token und gibt den Schlüssel nicht aus", () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const message = contentsGetFailure(401, "Unauthorized", JSON.stringify({ message: `Bad credentials ${TOKEN}` }));
    expect(message).toMatch(/401/);
    expect(message).toMatch(/Token ist gesetzt/);
    expect(message).toContain("[redacted]");
    expect(message).not.toContain(TOKEN);
    expect(message).not.toMatch(/GITHUB_TOKEN fehlt/);
  });

  it("beschreibt den Größenfehler ohne Token-Vermutung", () => {
    process.env.GITHUB_TOKEN = TOKEN;
    const message = largeIndexReadFailure(2_538_197, `HTTP 502 — down ${TOKEN}`, "HTTP 500");
    expect(message).toContain("2538197");
    expect(message).toContain(String(CONTENTS_INLINE_MAX_BYTES));
    expect(message).toContain("encoding \"none\"");
    expect(message).toContain("[redacted]");
    expect(message).not.toContain(TOKEN);
    expect(message).not.toMatch(/GITHUB_TOKEN fehlt/);
  });

  it("INDEX_TOKEN_MISSING sagt das Fehlen fest und rät nicht", () => {
    expect(INDEX_TOKEN_MISSING).toMatch(/GITHUB_TOKEN fehlt/);
    expect(INDEX_TOKEN_MISSING).toMatch(/Render/);
    expect(INDEX_TOKEN_MISSING).not.toContain("?");
  });

  it("erkennt ein Index-Dokument an entries[]", () => {
    expect(isIndexDocument(JSON.stringify({ entries: [] }))).toBe(true);
    expect(isIndexDocument("{\"message\":\"nope\"}")).toBe(false);
    expect(isIndexDocument("")).toBe(false);
  });

  it("dekodiert einen Blob und lehnt leeren Inhalt ab", () => {
    const text = "{\"entries\":[]}";
    const wrapped = Buffer.from(text, "utf-8").toString("base64").replace(/(.{4})/g, "$1\n");
    expect(decodeGithubBlob(JSON.stringify({ encoding: "base64", content: wrapped }))).toBe(text);
    expect(() => decodeGithubBlob(JSON.stringify({ encoding: "none", content: "" }))).toThrow(/base64/);
  });
});
