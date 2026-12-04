import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import { createMonatRouter } from "../routes/monat.js";
import { loadUmamiReport, readUmamiPayload, umamiConfig } from "../lib/umamiStats.js";

const KEYS = ["UMAMI_API_URL", "UMAMI_API_TOKEN", "UMAMI_WEBSITE_ID", "ADMIN_TOKEN", "VIEW_COUNT_PATH"] as const;

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
});

describe("Umami im Monatsbericht", () => {
  it("bleibt still, wenn eine Variable fehlt", async () => {
    expect(umamiConfig({ UMAMI_API_URL: "https://analytics.example", UMAMI_API_TOKEN: "t" })).toBeNull();
    const report = await loadUmamiReport(new Date(), {}, fetch);
    expect(report).toEqual({ configured: false });
  });

  it("nimmt Summen und Pfade und lässt Adressen weg", () => {
    const parsed = readUmamiPayload(
      { pageviews: { value: 12 }, visitors: { value: 4 }, visits: { value: 7 }, ip: "203.0.113.8" },
      [{ x: "/werk/vorwort", y: 5 }, { x: "203.0.113.9", y: 9 }, { x: "/suche", y: 2 }],
      [{ x: "newsletter-signup", y: 3 }, { x: "2001:db8::1", y: 1 }],
    );
    expect(parsed.pageviews).toBe(12);
    expect(parsed.visitors).toBe(4);
    expect(parsed.pages.map(page => page.path)).toEqual(["/werk/vorwort", "/suche"]);
    expect(parsed.events.map(event => event.name)).toEqual(["newsletter-signup"]);
    expect(JSON.stringify(parsed)).not.toMatch(/203\.0\.113|2001:db8/);
  });

  it("meldet den HTTP-Status, ohne das Token zu wiederholen", async () => {
    const env = {
      UMAMI_API_URL: "https://analytics.example",
      UMAMI_API_TOKEN: "geheim-token",
      UMAMI_WEBSITE_ID: "site-1",
    };
    const fetchImpl = (async () => new Response("no", { status: 401 })) as typeof fetch;
    const report = await loadUmamiReport(new Date("2026-12-04T12:00:00Z"), env, fetchImpl);
    expect(report).toEqual({ configured: true, ok: false, error: "Umami antwortet mit HTTP 401." });
    expect(JSON.stringify(report)).not.toContain("geheim-token");
  });

  it("der Monatsbericht bleibt vollständig, wenn Umami fehlt", async () => {
    process.env.ADMIN_TOKEN = "admin-secret";
    process.env.VIEW_COUNT_PATH = `/tmp/umami-views-${process.pid}.json`;
    const app = express();
    app.use(express.json());
    app.use(createMonatRouter());
    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      const hidden = await fetch(`http://127.0.0.1:${port}/api/admin/monat`);
      expect(hidden.status).toBe(401);
      const res = await fetch(`http://127.0.0.1:${port}/api/admin/monat`, {
        headers: { Authorization: "Bearer admin-secret" },
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.umami).toEqual({ configured: false });
      expect(JSON.stringify(body)).not.toMatch(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    }
  });
});
