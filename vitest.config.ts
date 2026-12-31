import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  // Die App-Vite-Config (Plugin React, JSX automatic) gilt hier nicht.
  // Ohne das kompiliert esbuild TSX zu React.createElement und Komponenten-
  // Tests scheitern mit "React is not defined".
  esbuild: {
    jsx: "automatic",
  },
  test: {
    root: ".",
    environment: "node",
    // Unmount nach jedem DOM-Test – siehe Kommentar in der Datei.
    setupFiles: ["client/src/test/setup.ts"],
    // 5 s (Vitest-Default) misst hier nicht den Test, sondern den Runner.
    // Elf Testdateien starten echte CLI-Prozesse (tsx + esbuild, alle Kerne),
    // zwei kopieren den Metawerk-Apparat (131 Dateien, wachsend) nach /tmp.
    // Auf dem 4-Kern-Runner verhungert daneben ein beliebiger Worker: am
    // 31.12.2026 brauchte ein Test, der lokal 4 ms läuft, 5,8 s und fiel
    // (Lauf 52949068387, Versuch 2 grün, Fallstrick #28). 20 s sind das
    // Dreifache des gemessenen Stillstands und ein Bruchteil der Suite
    // (18–33 s): ein hängender Test fällt weiterhin, bevor der Job es tut.
    // Tests, die selbst Prozesse starten, tragen ihre eigene, höhere Grenze.
    testTimeout: 20_000,
    include: [
      "client/src/lib/__tests__/**/*.test.ts",
      "client/src/hooks/__tests__/**/*.test.{ts,tsx}",
      "client/src/components/**/__tests__/**/*.test.tsx",
      "client/src/pages/**/__tests__/**/*.test.tsx",
      "scripts/__tests__/**/*.test.ts",
      "server/__tests__/**/*.test.ts",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "client/src"),
      "@shared": path.resolve(__dirname, "shared"),
    },
  },
});
