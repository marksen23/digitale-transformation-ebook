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

test("Titelseite führt in den Lesemodus, alte Kapitel-Links auch", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Lesen", exact: true }).click();
  await expect(page).toHaveURL(/\/werk$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.goto("/?chapter=band2-title");
  await expect(page).toHaveURL(/\/werk\/band2-title$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Band II: Der Ausgang");
  await page.goto("/en?chapter=band3-kap3");
  await expect(page).toHaveURL(/\/en\/werk\/band3-kap3$/);
});

test("Band-Titelseiten stehen zwischen den Bänden, sind aber kein Kapitel", async ({ page }) => {
  const h1 = page.getByRole("heading", { level: 1 });
  const nav = page.getByRole("navigation", { name: "Kapitel-Navigation" });
  await page.goto("/werk/band1-reflexion");
  await expect(h1).toContainText("Reflexion zu Band I");
  await nav.getByRole("button", { name: /Weiter/ }).click();
  await expect(page).toHaveURL(/\/werk\/band2-intro$/);
  await expect(h1).toHaveText("Band II: Der Ausgang");
  await expect(page.getByText("Überführung der Aufklärung in das digitale Zeitalter")).toBeVisible();

  // Nichts zu fragen, zu merken oder als gelesen zu markieren.
  await expect(page.getByRole("button", { name: "Frage zum Kapitel" })).toHaveCount(0);
  await page.keyboard.press("c");
  await page.keyboard.press("b");
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(nav.getByRole("button", { name: /Weiter/ })).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => { const el = document.querySelector("[data-scroll]")!; el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (localStorage.getItem("ebook-completed") ?? "") + (localStorage.getItem("ebook-bookmarks") ?? ""))).not.toContain("band2-intro");

  // Weiterlesen beginnt beim Prolog.
  await page.goto("/werk");
  await expect(h1).toContainText("Prolog: Der Ausgang beginnt");
  await page.keyboard.press("ArrowLeft");
  await expect(h1).toHaveText("Band II: Der Ausgang");

  // Im Inhalt führt die Bandzeile zur Titelseite.
  await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("button", { name: "Band III: Die Rückbindung" }).last().click();
  await expect(h1).toHaveText("Band III: Die Rückbindung");
});

test("Wer nur die frühere Ansicht kannte, liest in /werk dort weiter", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("ebook-chapter", JSON.stringify("band3-kap3")));
  await page.goto("/werk");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Das Hören im Rauschen");
});

test("Tastenkürzel im Lesemodus", async ({ page }) => {
  await page.goto("/werk/praeambel");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toContainText("Präambel");
  const html = page.locator("html");

  await page.keyboard.press("d");
  await expect(html).toHaveClass(/dark/);
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Lesezeichen gesetzt" })).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.getByRole("button", { name: "✓ Gelesen" })).toBeVisible();

  // Offene Übersicht: Tasten blättern nicht darunter weiter.
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Tastenkürzel" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Tastenkürzel" })).toHaveCount(0);
  await expect(h1).toContainText("Präambel");

  // In der Sprachauswahl gehören die Pfeiltasten der Auswahl.
  await page.getByLabel("Sprache des Kapitels").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/\/werk\/praeambel$/);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());

  await page.keyboard.press("ArrowRight");
  await expect(page).not.toHaveURL(/praeambel/);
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

test("Text in /werk markieren führt zur Resonanz", async ({ page }) => {
  let sent: { selectedText?: string } = {};
  await page.route("**/api/passage-resonanz", route => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entryId: "X", response: "Antwort aus dem Test." }) });
  });
  // Nur Absätze mit Chunk sind Stellen, die der Server kennt.
  const chunks = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../client/public/werk-chunks.json"), "utf8")
  ).chunks as { id: string; chapter: string; position: number; text: string }[];
  await page.route("**/api/werk/chunks**", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ chunks: chunks.filter(c => c.chapter === "praeambel").map(({ id, chapter, position, text }) => ({ id, chapter, position, text })) }),
  }));
  await page.goto("/werk/praeambel");
  const paragraphs = page.locator("p[data-chunk-id]");
  const from = (await paragraphs.nth(0).boundingBox())!;
  const to = (await paragraphs.nth(1).boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(to.x + 200, to.y + 14, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: /Resonanz erzeugen/ }).click();

  // Klicks im Modal heben die Markierung auf; es muss trotzdem offen bleiben.
  await page.getByRole("button", { name: "Analysieren" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Resonanz erzeugen/ }).last().click();
  await expect(page.getByText("Antwort aus dem Test.")).toBeVisible();
  expect(sent.selectedText).toContain("drei Gesängen erzählt");
  expect(sent.selectedText).toContain("Die drei Säulen");
  expect(sent.selectedText).not.toContain("Stelle zitieren");
  await page.getByRole("button", { name: /Schließen|Fertig/ }).last().click();

  // Anfasser auf dem Telefon: ein ganzer Absatz, ohne mouseup oder touchend.
  await expect(page.getByRole("button", { name: /Resonanz erzeugen/ })).toHaveCount(0);
  await paragraphs.nth(2).evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await expect(page.getByRole("button", { name: /Resonanz erzeugen/ })).toBeVisible();
});

test("Kapitel in /werk übersetzen: Abschnitte, Fehler, Zwischenspeicher, Original", async ({ page }) => {
  const chunks = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../client/public/werk-chunks.json"), "utf8")
  ).chunks as { id: string; chapter: string; position: number; text: string }[];
  await page.route("**/api/werk/chunks**", route => {
    const chapter = new URL(route.request().url()).searchParams.get("chapter");
    return route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ chunks: chunks.filter(c => c.chapter === chapter).map(({ id, chapter: ch, position, text }) => ({ id, chapter: ch, position, text })) }),
    });
  });
  let calls = 0;
  await page.route("**/api/translate", route => {
    calls++;
    // Der zweite Abschnitt scheitert einmal.
    if (calls === 2) return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "Kurz nicht erreichbar." }) });
    const { text, targetLang } = route.request().postDataJSON() as { text: string; targetLang: string };
    const translation = text.split("\n\n").map(p => p.replace(/^(#+ )?/, `$1[${targetLang}] `)).join("\n\n");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ translation }) });
  });

  await page.goto("/werk/teil7");
  await page.getByLabel("Sprache des Kapitels").selectOption("en");
  const text = page.locator('div[lang="en"]');
  await expect(page.getByRole("alert")).toContainText("Kurz nicht erreichbar.");
  await expect(text.locator("p").first()).toContainText("[en]"); // Abschnitt 1 bleibt stehen
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(page.getByText(/Maschinell übersetzt/)).toBeVisible();
  await expect(text.locator("h2, h3").first()).toContainText("[en]");
  await expect(page.getByRole("button", { name: /Vorlesen/ })).toHaveCount(0); // die Stimme liest nur Deutsch
  const paid = calls;

  await page.reload();
  await expect(page.getByText(/Maschinell übersetzt/)).toBeVisible();
  expect(calls).toBe(paid); // aus dem Zwischenspeicher

  await page.getByRole("button", { name: "Original zeigen" }).click();
  await expect(text).toHaveCount(0);
  await expect(page.locator("p[data-werk-text]").first()).toBeVisible();
});

test("OpenDyslexic lädt erst auf Wunsch und vom eigenen Server", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", r => { if (/dyslexic|cdnfonts/i.test(r.url())) fonts.push(r.url()); });
  await page.goto("/werk/praeambel");
  await expect(page.locator("p[data-werk-text]").first()).toBeVisible();
  expect(fonts).toEqual([]);

  await page.getByRole("button", { name: /Aa Lesen/ }).click();
  await page.getByRole("button", { name: "OpenDyslexic" }).click();
  await expect.poll(() => page.evaluate(() => [...document.fonts].some(f => /OpenDyslexic/.test(f.family) && f.status === "loaded"))).toBe(true);
  expect(fonts.length).toBeGreaterThan(0);
  for (const url of fonts) expect(new URL(url).origin).toBe(new URL(page.url()).origin);

  await page.reload();
  await expect(page.locator("p[data-werk-text]").first()).toHaveCSS("font-family", /OpenDyslexic/);
});

test("Frage zum Kapitel sprechen: Text landet im Feld, Fehler werden gesagt", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    let calls = 0;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      onresult?: (e: unknown) => void; onerror?: (e: unknown) => void; onend?: () => void;
      start() {
        const first = calls++ === 0;
        setTimeout(() => {
          if (first) this.onresult?.({ results: [[{ transcript: "was ist Resonanz" }]] });
          else this.onerror?.({ error: "not-allowed" });
          this.onend?.();
        }, 50);
      }
      stop() {}
    };
  });
  await page.goto("/werk/praeambel");
  await page.getByRole("button", { name: "Frage zum Kapitel" }).click();
  await page.getByPlaceholder("Frage stellen …").fill("Kurz:");
  await page.getByRole("button", { name: "Frage sprechen" }).click();
  await expect(page.getByPlaceholder("Frage stellen …")).toHaveValue("Kurz: was ist Resonanz");
  await page.getByRole("button", { name: "Frage sprechen" }).click();
  await expect(page.getByRole("alert")).toContainText("Mikrofon nicht frei");
});

test("Begriffsnetz: die Fußleiste verdeckt kein Werkzeugfenster", async ({ page }) => {
  for (const [width, height] of [[1280, 850], [1024, 620], [375, 740]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/begriffsnetz");
    const panel = page.locator(".concept-workfunc-panel");
    for (const tool of ["◎", "⚡", "◈"]) {
      const button = page.locator(".concept-workfunc-group button", { hasText: tool });
      await button.click();
      await expect(panel).toBeVisible();
      // Das Fenster gleitet beim Öffnen hinein, deshalb auf die Endlage warten.
      await expect.poll(async () => {
        const [box, footer] = [await panel.boundingBox(), await page.getByRole("contentinfo").boundingBox()];
        return box!.y + box!.height - footer!.y;
      }, { message: `${tool} bei ${width}px` }).toBeLessThanOrEqual(1);
      if (tool === "◎") await expect(page.getByPlaceholder(/Frage eingeben/)).toBeInViewport({ ratio: 1 });
      await page.locator(".concept-workfunc-group button", { hasText: "✕" }).click();
      await expect(panel).toHaveCount(0);
    }
  }
});
