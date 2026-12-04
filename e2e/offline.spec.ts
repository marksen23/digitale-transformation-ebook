import { expect, test } from "@playwright/test";

// Der Dev-Server precacht ebook_structured.json nicht (liegt nicht in
// client/dev-dist). Der Test läuft gegen den Produktions-Build.
test.skip(!process.env.PW_PREVIEW, "braucht den Produktions-Build (PW_PREVIEW=1)");

test("ein Kapitel bleibt offline lesbar", async ({ page, context }) => {
  await page.goto("/werk/vorwort");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Vorwort");
  await expect(page.getByText("Dieses Werk entstand")).toBeVisible();
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker?.ready;
    return Boolean(reg?.active);
  });
  // Einmal online neu laden, damit der Worker die Seite kontrolliert.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Vorwort");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Vorwort");
  await expect(page.getByText("Dieses Werk entstand")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Keine Verbindung");
});
