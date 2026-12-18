/**
 * githubContents.ts — Auswertung der GitHub-Contents-API.
 *
 * Dateien bis 1 MB kommen base64 in `content`. Darüber antwortet die API
 * trotzdem mit HTTP 200, setzt `encoding` auf "none" und lässt `content`
 * leer (beobachtet an `resonanzen-index.json`, 2538197 Bytes). `JSON.parse`
 * der leeren Zeichenkette wirft "Unexpected end of JSON input" — das ist kein
 * fehlendes Token. Manche Antworten sind stattdessen HTTP 403 `too_large`.
 * Der Inhalt steht dann über `application/vnd.github.raw` oder die Blob-API
 * (bis 100 MB) bereit. Die SHA aus der Metadaten-Antwort bleibt für den
 * bedingten PUT gültig.
 */
import { redactSecrets } from "./geminiHttp.js";

/** Grenze, ab der die Contents-API den Dateiinhalt nicht mehr einbettet. */
export const CONTENTS_INLINE_MAX_BYTES = 1_000_000;

export const INDEX_TOKEN_MISSING =
  "GITHUB_TOKEN fehlt auf dem Server (Render → Environment). Der Live-Index kann nicht von GitHub gelesen werden.";

export interface ContentsMeta {
  sha: string | null;
  size: number | null;
  encoding: string | null;
}

export type ContentsBody =
  | { kind: "inline"; text: string; meta: ContentsMeta }
  | { kind: "omitted"; meta: ContentsMeta };

export function contentsBodyOmitted(data: { encoding?: unknown; content?: unknown; size?: unknown }): boolean {
  if (data.encoding === "none") return true;
  const size = typeof data.size === "number" ? data.size : 0;
  const hasInline = typeof data.content === "string" && data.content.trim().length > 0;
  return !hasInline && size > CONTENTS_INLINE_MAX_BYTES;
}

/** 403/422 mit dem dokumentierten Größenhinweis — nicht Rate-Limit, nicht Scope. */
export function isContentsTooLarge(status: number, bodyText: string): boolean {
  if (status !== 403 && status !== 422) return false;
  return /too large|too_large|blobs up to 1 MB/i.test(bodyText);
}

export function isIndexDocument(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as { entries?: unknown };
    return !!parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray(parsed.entries);
  } catch {
    return false;
  }
}

function readMeta(data: Record<string, unknown>): ContentsMeta {
  return {
    sha: typeof data.sha === "string" && data.sha ? data.sha : null,
    size: typeof data.size === "number" && Number.isFinite(data.size) ? data.size : null,
    encoding: typeof data.encoding === "string" ? data.encoding : null,
  };
}

export function interpretContentsJson(bodyText: string): ContentsBody {
  let data: Record<string, unknown>;
  try {
    const parsed = JSON.parse(bodyText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("kein Datei-Objekt");
    }
    data = parsed as Record<string, unknown>;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Contents-Antwort ist kein JSON (${detail})`);
  }
  const meta = readMeta(data);
  if (contentsBodyOmitted(data)) return { kind: "omitted", meta };
  if (typeof data.content !== "string") {
    throw new Error("Contents-Antwort ohne content");
  }
  return { kind: "inline", text: Buffer.from(data.content, "base64").toString("utf-8"), meta };
}

export function decodeGithubBlob(bodyText: string): string {
  let data: Record<string, unknown>;
  try {
    const parsed = JSON.parse(bodyText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("kein Objekt");
    data = parsed as Record<string, unknown>;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Blob-Antwort ist kein JSON (${detail})`);
  }
  if (data.encoding !== "base64" || typeof data.content !== "string" || data.content.trim() === "") {
    throw new Error(`Blob-Antwort ohne base64-Inhalt (encoding ${String(data.encoding)})`);
  }
  return Buffer.from(data.content, "base64").toString("utf-8");
}

function githubMessage(bodyText: string): string {
  const trimmed = bodyText.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed.slice(0, 8000)) as { message?: unknown };
      if (typeof parsed.message === "string") return parsed.message;
    } catch { /* Fehler-Body ist kein vollständiges JSON */ }
    return "";
  }
  return trimmed.slice(0, 180);
}

/** Status + GitHub-`message`, gekürzt und ohne Secrets. */
export function httpStatusDetail(status: number, statusText: string, bodyText: string): string {
  const safe = redactSecrets(githubMessage(bodyText)).replace(/\s+/g, " ").trim().slice(0, 180);
  const head = `HTTP ${status}${statusText ? ` ${statusText}` : ""}`;
  return safe ? `${head} — ${safe}` : head;
}

function accessHint(status: number, detail: string): string {
  if (status === 401) return " Das Token ist gesetzt; GitHub lehnt es ab (ungültig oder abgelaufen).";
  if (status === 403 && /rate limit/i.test(detail)) return " Das API-Kontingent ist erschöpft.";
  if (status === 403 && isContentsTooLarge(status, detail)) return " Die Datei überschreitet das Limit der Contents-API.";
  if (status === 403) return " Das Token ist gesetzt; der Zugriff wurde verweigert (Scope repo?).";
  return "";
}

export function contentsGetFailure(status: number, statusText: string, bodyText: string): string {
  const detail = httpStatusDetail(status, statusText, bodyText);
  return redactSecrets(`Index nicht ladbar: GitHub GET contents ${detail}.${accessHint(status, detail)}`);
}

export function largeIndexReadFailure(size: number | null, rawDetail: string, blobDetail: string): string {
  const bytes = size == null ? "unbekannter Größe" : `${size} Bytes`;
  return redactSecrets(
    `Index nicht ladbar: Datei hat ${bytes}. Die Contents-API liefert den Inhalt ab ${CONTENTS_INLINE_MAX_BYTES} Bytes nicht mit (encoding "none" oder too_large). ` +
    `Roh-Abruf (application/vnd.github.raw): ${rawDetail}. Blob-API: ${blobDetail}.`,
  );
}
