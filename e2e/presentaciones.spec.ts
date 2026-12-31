import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

// Presentaciones y manual de marca: crear, editar, presentar y exportar a PDF.
const state = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return { decks: d.content?.decks ?? [], layers: d.layers.length as number };
  });

async function openDecks(page: Page) {
  await page.getByTestId("content-kind").click();
  await page.getByTestId("tab-presentacion").click();
}

async function downloadPdf(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("deck-pdf").click()]);
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  return readFileSync(await file.path()).toString("latin1");
}

test("crear una presentación, editar sus láminas, presentarla y exportarla", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Contenido");
  await openDecks(page);
  await page.getByTestId("deck-empty-new").click();
  await expect(page.getByTestId("slide-thumb")).toHaveCount(1);
  await page.getByTestId("slide-add-contenido").click();
  await page.getByTestId("slide-add-imagen").click();
  await page.getByTestId("slide-add-cierre").click();
  await expect(page.getByTestId("slide-thumb")).toHaveCount(4);

  await page.getByTestId("slide-thumb").nth(1).click();
  await page.getByTestId("slide-text").first().fill("Objetivos del trimestre");
  await page.getByTestId("slide-text").first().blur();
  expect(
    await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.some((l: any) => l.text === "Objetivos del trimestre")),
  ).toBe(true);

  await page.getByTestId("slide-duplicate").click();
  await expect(page.getByTestId("slide-thumb")).toHaveCount(5);
  await page.getByTestId("slide-delete").click();
  await expect(page.getByTestId("slide-thumb")).toHaveCount(4);
  const before = (await state(page)).decks[0].slides;
  await page.getByTestId("slide-thumb").nth(0).click();
  await page.getByTestId("slide-later").click();
  expect((await state(page)).decks[0].slides[1]).toBe(before[0]);

  await page.getByTestId("slide-thumb").nth(0).click();
  await page.getByTestId("deck-present").click();
  await expect(page.getByTestId("present-count")).toHaveText("1 / 4");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("present-count")).toHaveText("3 / 4");
  await page.keyboard.press("End");
  await expect(page.getByTestId("present-next")).toBeDisabled();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("presenter")).toHaveCount(0);

  const pdf = await downloadPdf(page);
  expect(pdf.startsWith("%PDF")).toBe(true);
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(4);
  expect(errors).toEqual([]);
});

test("generar el manual de marca desde el kit, editarlo y exportarlo en PDF", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Marca");
  await page.getByTestId("brand-tab-kit").click();
  await page.getByTestId("kit-name").fill("Marea");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("kit-add-logo").click()]);
  await chooser.setFiles({
    name: "marea.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" rx="30" fill="#0b6e8a"/><circle cx="90" cy="80" r="45" fill="#ffd166"/></svg>',
    ),
  });
  await expect(page.getByTestId("kit-logo")).toHaveCount(1);
  await page.getByTestId("kit-manual").click();
  await expect(page.getByTestId("slide-thumb").first()).toBeVisible();
  const made = await state(page);
  expect(made.decks).toHaveLength(1);
  expect(made.decks[0]).toMatchObject({ kind: "manual" });
  const total = made.decks[0].slides.length;
  expect(total).toBeGreaterThan(10);
  await expect(page.getByTestId("slide-thumb")).toHaveCount(total);

  await page.getByTestId("slide-text").first().fill("Manual de Marea");
  await page.getByTestId("slide-text").first().blur();
  // Volver a la tarjeta del kit abre el mismo manual, sin crear otro ni pisar los cambios.
  await switchTo(page, "Marca");
  await page.getByTestId("brand-tab-kit").click();
  await page.getByTestId("kit-manual").click();
  expect((await state(page)).decks).toHaveLength(1);
  await expect(page.getByTestId("slide-text").first()).toHaveValue("Manual de Marea");
  await page.screenshot({ path: "test-results/manual.png" });
  for (const i of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    await page.getByTestId("slide-thumb").nth(i).click();
    await page.waitForTimeout(150);
    await page.getByTestId("deck-frame").screenshot({ path: `test-results/manual-${i}.png` });
  }

  const pdf = await downloadPdf(page);
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(total);
  await page.getByTestId("deck-regenerate").click();
  await expect(page.getByTestId("slide-text").first()).toHaveValue("Manual de marca");
  expect((await state(page)).layers).toBe(made.layers);
  expect(errors).toEqual([]);
});

test.describe("en la tablet", () => {
  test.use({
    userAgent: "Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 Chrome/130 Safari/537.36",
    hasTouch: true,
    viewport: { width: 1048, height: 1678 },
  });
  test("crea el manual y lo presenta tocando y deslizando", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Contenido");
    await openDecks(page);
    await page.getByTestId("deck-empty-manual").tap();
    await expect(page.getByTestId("slide-thumb").first()).toBeVisible();
    await page.screenshot({ path: "test-results/tablet-deck.png" });
    await page.getByTestId("deck-present").tap();
    await expect(page.getByTestId("present-count")).toContainText("1 /");
    await page.touchscreen.tap(900, 800);
    await expect(page.getByTestId("present-count")).toContainText("2 /");
    await page.touchscreen.tap(100, 800);
    await expect(page.getByTestId("present-count")).toContainText("1 /");
    await page.screenshot({ path: "test-results/tablet-presentar.png" });
    await page.getByTestId("present-exit").tap();
    await expect(page.getByTestId("presenter")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
