import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { leserLaufContext, LESER_LAUF_HEADER, mitLeserLauf } from "../lib/leserLauf.js";

/** Wie in den Routen: erst antworten, dann nach einem await protokollieren. */
async function protokolliert(header?: string): Promise<Record<string, unknown> | undefined> {
  const app = express();
  let fertig: (v: Record<string, unknown> | undefined) => void = () => {};
  const eintrag = new Promise<Record<string, unknown> | undefined>(r => { fertig = r; });
  app.use(express.json());
  app.use(leserLaufContext);
  app.post("/x", async (_req, res) => {
    await new Promise(r => setTimeout(r, 5));
    res.json({ ok: true });
    await new Promise(r => setTimeout(r, 5));
    fertig(mitLeserLauf({ contextMeta: { kind: "weiterdenken" } }).contextMeta);
  });
  const server = app.listen(0);
  await new Promise(r => server.once("listening", r));
  try {
    await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/x`, {
      method: "POST", body: "{}", headers: { "Content-Type": "application/json", ...(header ? { [LESER_LAUF_HEADER]: header } : {}) },
    });
    return await eintrag;
  } finally {
    server.close();
  }
}

describe("Kennzeichen des Leser-Laufs", () => {
  it("steht im Eintrag, auch wenn erst nach der Antwort protokolliert wird", async () => {
    expect(await protokolliert("2026-12-27-3")).toEqual({ kind: "weiterdenken", leser_lauf: "2026-12-27-3" });
  });

  it("fehlt bei echten Lesern und bei unzulässigen Werten", async () => {
    expect(await protokolliert()).toEqual({ kind: "weiterdenken" });
    expect(await protokolliert("editorial: ja")).toEqual({ kind: "weiterdenken" });
  });
});
