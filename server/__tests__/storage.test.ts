import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dataDir, fileStorage, getStorage, memoryStorage, resolveStorePath, setStorage } from "../lib/storage.js";
import { withNewsletterState } from "../lib/newsletterStore.js";

describe("Speicher-Schnittstelle", () => {
  afterEach(() => {
    setStorage(null);
    delete process.env.DATA_DIR;
    delete process.env.NEWSLETTER_STORE_PATH;
  });

  it("legt die fünf Speicher unter DATA_DIR, der eigene Pfad gewinnt", () => {
    const root = path.join(os.tmpdir(), "rv-data");
    process.env.DATA_DIR = root;
    expect(dataDir()).toBe(root);
    expect(resolveStorePath("werkstatt")).toBe(path.join(root, "werkstatt", "sessions.json"));
    expect(resolveStorePath("views")).toBe(path.join(root, "views", "erkenntnisse.json"));
    process.env.NEWSLETTER_STORE_PATH = path.join(root, "woanders.json");
    expect(resolveStorePath("newsletter")).toBe(path.join(root, "woanders.json"));
    expect(resolveStorePath("newsletter").includes(`${path.sep}client${path.sep}public`)).toBe(false);
  });

  it("schreibt über den Datei-Adapter und lässt einen anderen Adapter zu", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-store-"));
    process.env.DATA_DIR = dir;
    const file = fileStorage();
    await file.open("duelle").write('{"votes":[]}');
    expect(await file.open("duelle").read()).toContain("votes");
    expect(fs.existsSync(path.join(dir, "duelle", "votes.json"))).toBe(true);

    setStorage(memoryStorage());
    await withNewsletterState(state => {
      state.subscribers.push({
        email: "a@example.com",
        status: "pending",
        cadence: "daily",
        confirmToken: "c",
        unsubscribeToken: "u",
        createdAt: "2026-12-04T00:00:00.000Z",
        consentAt: "2026-12-04T00:00:00.000Z",
        confirmedAt: null,
      });
    });
    const held = await getStorage().open("newsletter").read();
    expect(held).toContain("a@example.com");
    expect(fs.existsSync(path.join(dir, "newsletter", "subscribers.json"))).toBe(false);
  });
});
