import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const routes = ["/", "/werk/vorwort", "/werk/band1-intro", "/erkenntnisse", "/landkarte", "/begruendungsgang"];

test("Tastaturfokus bleibt sichtbar", async ({ page }) => {
  await page.goto("/landkarte");
  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    const style = getComputedStyle(el);
    return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
  });
  expect(focus?.outlineStyle).not.toBe("none");
  expect(parseFloat(focus?.outlineWidth ?? "0")).toBeGreaterThan(0);
});

for (const route of routes) {
  test(`keine kritischen axe-Befunde auf ${route}`, async ({ page }) => {
    await page.route("**/api/**", route => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    }));
    await page.goto(route);
    const results = await new AxeBuilder({ page }).analyze();
    const critical = results.violations.filter(item => item.impact === "critical");
    expect(critical, JSON.stringify(critical.map(item => item.id), null, 2)).toEqual([]);
  });
}
