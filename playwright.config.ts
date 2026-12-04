import { defineConfig } from "@playwright/test";

// PW_PREVIEW=1 spricht den Produktions-Build an (vite preview). Nur dort
// liegt der Service Worker mit dem Kapitel-Precache. Der Dev-Server bleibt
// der schnelle Default für Smoke und axe.
const preview = process.env.PW_PREVIEW === "1";
const baseURL = preview ? "http://127.0.0.1:4173" : "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    viewport: { width: 1280, height: 800 },
  },
  webServer: preview
    ? {
        command: "pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      }
    : {
        command: "pnpm dev --host 127.0.0.1 --port 3000 --strictPort",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
