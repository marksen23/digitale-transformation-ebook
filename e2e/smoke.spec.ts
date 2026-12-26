import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

async function mockAi(page: Page) {
  await page.route("**/api/**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ ok: true, reply: "Smoke", text: "Smoke" }),
  }));
}

test.beforeEach(async ({ page }) => {
  await mockAi(page);
});

test("Startseite", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Die Digitale/ }).first()).toBeVisible();
});

test("Werk", async ({ page }) => {
  await page.goto("/werk");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("Erkenntnisse", async ({ page }) => {
  await page.goto("/erkenntnisse");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Erkenntnisse");
});

test("eine Erkenntnis", async ({ page }) => {
  await page.goto("/erkenntnisse/ERK-OE1OVO");
  await expect(page.getByRole("heading", { name: "Zitieren" })).toBeVisible();
});

test("Werkstatt", async ({ page }) => {
  await page.goto("/werkstatt");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Gruppen-Werkstatt");
});

test("Landkarte", async ({ page }) => {
  await page.goto("/landkarte");
  await expect(page.getByRole("heading", { name: "Wissens-Landkarte" })).toBeVisible();
});

// Hier stand fest „kein Satz aufgenommen" — der Leer-Zustand des Piloten. Am
// 26.12.2026 wurden 14 Thesen aufgenommen, und die Prüfung fiel mit
// „element(s) not found", obwohl die Seite genau dann ihre Aufgabe erfüllt.
// Vierte eingefrorene Pilot-Behauptung an diesem Tag (vgl. CLAUDE.md #26).
// Geprüft wird jetzt beides, entschieden vom committeten Artefakt.
test("Begründungsgang", async ({ page }) => {
  const artefakt = JSON.parse(
    readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), "../client/public/metawerk-apparat.json"),
      "utf8"
    )
  ) as Record<string, unknown>;
  const eintraege = Object.values(artefakt).filter(Array.isArray).flat() as { satz?: string }[];

  await page.goto("/begruendungsgang");
  await expect(page.getByRole("heading", { level: 1, name: "Begründungsgang" })).toBeVisible();
  await expect(page.getByText("Formale Prüfungen sind gültig relativ zu Prämissen.")).toBeVisible();

  if (eintraege.length === 0) {
    await expect(page.getByRole("status")).toContainText("kein Satz aufgenommen");
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
  } else {
    // Was aufgenommen ist, muss auch ankommen: mindestens eine Überschrift und
    // der erste Satz aus dem Artefakt stehen auf der Seite.
    expect(await page.getByRole("heading", { level: 2 }).count()).toBeGreaterThan(0);
    const satz = eintraege.find(e => typeof e.satz === "string" && e.satz.length > 40)?.satz;
    if (satz) await expect(page.getByText(satz.slice(0, 60), { exact: false }).first()).toBeVisible();
  }

  // Unabhängig vom Füllstand: kein Fehlertext auf der Seite.
  await expect(page.getByText(/Fehler beim Laden|konnte nicht geladen/)).toHaveCount(0);
});

test("Wie das Werk wächst führt zu den gebündelten Seiten", async ({ page }) => {
  await page.goto("/wachstum");
  await page.getByRole("link", { name: /Statistik/ }).first().click();
  await expect(page).toHaveURL(/\/statistik$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("Englisches Menü führt nicht ins Leere", async ({ page }) => {
  for (const path of ["/en/erkunden", "/en/fragen", "/en/blog"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).not.toContainText("404");
  }
});

test("Werk merkt sich gelesene Kapitel, das nächste bleibt ungelesen", async ({ page }) => {
  await page.goto("/werk/teil6");
  await expect(page.getByRole("button", { name: "Als gelesen markieren" })).toBeVisible();
  await page.evaluate(() => { const el = document.querySelector("[data-scroll]")!; el.scrollTop = el.scrollHeight; });
  await expect(page.getByRole("button", { name: "✓ Gelesen" })).toBeVisible();
  await page.getByRole("navigation", { name: "Kapitel-Navigation" }).getByRole("button", { name: /Weiter/ }).click();
  await expect(page).not.toHaveURL(/teil6/);
  await expect(page.getByRole("button", { name: "Als gelesen markieren" })).toBeVisible();
});

test("Lesen auf der Titelseite führt nach /werk, die frühere Ansicht bleibt erreichbar", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Lesen", exact: true }).click();
  await expect(page).toHaveURL(/\/werk$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Ansicht mit Übersetzung und Glossar im Text" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("[data-content-protected] h1, [data-content-protected] h2").filter({ hasText: "Vorwort" }).first()).toBeVisible();

  // Aus der früheren Ansicht zurück: dasselbe Kapitel, nicht der Anfang.
  await page.getByTitle("Menü").click();
  await page.getByRole("button", { name: "Kapitel im Lesemodus öffnen" }).click();
  await expect(page).toHaveURL(/\/werk\/vorwort$/);

  // Band-Titelseiten kennt /werk nicht: dort beginnt das erste Kapitel des Bandes.
  await page.evaluate(() => localStorage.setItem("ebook-chapter", JSON.stringify("band2-title")));
  await page.goto("/");
  // Die Startseite zeigt trotzdem die Titelseite, der Link setzt dort fort.
  await expect(page.getByRole("button", { name: "Lesen", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ansicht mit Übersetzung und Glossar im Text" }).click();
  await page.getByTitle("Menü").click();
  await page.getByRole("button", { name: "Kapitel im Lesemodus öffnen" }).click();
  await expect(page).toHaveURL(/\/werk\/band2-prolog$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Prolog");
});

test("Kapiteltreffer der Suche und der Passagen-Link öffnen den Lesemodus", async ({ page }) => {
  await page.goto("/resonanzen");
  // Vor dem ersten Rendern hört noch niemand auf Strg+K.
  await expect(page.locator("h1").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("combobox").or(page.getByRole("dialog").getByRole("textbox")).first().fill("Hören im Rauschen");
  await page.getByRole("dialog").getByText("Das Hören im Rauschen").first().click();
  await expect(page).toHaveURL(/\/werk\/band3-kap3$/);

  await page.goto("/resonanz/MXPWE74C-E2FC8678");
  await page.getByRole("link", { name: /zur Passage im Werk/ }).click();
  await expect(page).toHaveURL(/\/werk\/band3-kap3#absatz-/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Das Hören im Rauschen");
});

test("Glossar-Begriffe erklären sich im Lesetext", async ({ page }) => {
  await page.goto("/werk/praeambel");
  const term = page.locator("[data-scroll] p").getByRole("button").first();
  const name = await term.innerText();
  await term.click();
  const note = page.getByRole("dialog", { name: `Glossar: ${name}` });
  await expect(note).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(note).toHaveCount(0);
  await expect(term).toBeFocused();

  await page.keyboard.press("Enter");
  await note.getByRole("button", { name: /Im Glossar ansehen/ }).click();
  await expect(page).toHaveURL(/\/werk\/glossar/);
  await expect(page.locator("[data-scroll] p").filter({ hasText: new RegExp(`^${name}\\s`) }).first()).toBeInViewport();
});
