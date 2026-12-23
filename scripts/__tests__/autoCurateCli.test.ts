import { spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Startet das echte Skript gegen einen Server mit fester Antwort. */
async function runAgainst(status: number, type: string, body: string): Promise<{ code: number | null; out: string }> {
  const server = http.createServer((_req, res) => { res.writeHead(status, { "content-type": type }); res.end(body); });
  await new Promise<void>(resolve => { server.listen(0, "127.0.0.1", () => resolve()); });
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["--import", "tsx", "scripts/auto-curate.ts", "--apply"], {
        cwd: ROOT,
        env: { ...process.env, ADMIN_TOKEN: "x", API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` },
      });
      let out = "";
      child.stdout.on("data", c => { out += c; });
      child.stderr.on("data", c => { out += c; });
      child.on("error", reject);
      child.on("close", code => resolve({ code, out }));
    });
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); });
  }
}

const result = (extra: object) => JSON.stringify({
  mode: "apply", candidateCount: 0, counts: { approve: 0, reject: 0, review: 0 },
  unscored: 0, scored: 0, approve: [], reject: [], review: [], applied: [], ...extra,
});

describe("auto-curate CLI", () => {
  it("zeigt eine HTML-Fehlerseite statt {}", async () => {
    const r = await runAgainst(500, "text/html", "<html><body><pre>Internal Server Error</pre></body></html>");
    expect(r.code).toBe(1);
    expect(r.out).toContain("HTTP 500: keine JSON-Fehlermeldung (text/html): Internal Server Error");
  }, 20_000);

  it("ist rot bei fehlgeschlagenem Pre-Score und grün ohne Fehler", async () => {
    const [failed, ok] = await Promise.all([
      runAgainst(200, "application/json", result({ scoreFailed: [{ id: "AAAA-1", error: "Grund X" }] })),
      runAgainst(200, "application/json", result({})),
    ]);
    expect(failed.code).toBe(1);
    expect(failed.out).toContain("Grund X");
    expect(ok.code).toBe(0);
  }, 20_000);
});
