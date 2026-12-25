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

test("Begründungsgang", async ({ page }) => {
  await page.goto("/begruendungsgang");
  await expect(page.getByRole("heading", { level: 1, name: "Begründungsgang" })).toBeVisible();
  await expect(page.getByText("Formale Prüfungen sind gültig relativ zu Prämissen.")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("kein Satz aufgenommen");
  await expect(page.getByText(/Fehler|Rosa versteht|vierfache-abgrenzung/)).toHaveCount(0);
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
