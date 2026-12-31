import { expect, test, type Page } from "@playwright/test";
import { figmaSample } from "../packages/document/src/ui/figma.sample";
import { boot, createFromHome } from "./helpers";
import { installTauriMock } from "./tauri-mock";

/* Importar de Figma (ADR 0133) con respuestas de ejemplo: la llave, la importación, los avisos y los errores. */
const SHOTS = process.env.CAPTURAS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** PNG de 2×2. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII=";
const URL_DEMO = "https://www.figma.com/design/AbC123def456/Mi-app";
const TOKEN = "figd_prueba_1234567890";

const seed = (page: Page, extra: Record<string, unknown> = {}) =>
  page.evaluate((patch) => Object.assign((window as any).__figma, patch), {
    file: figmaSample(),
    images: { "ref-foto": "https://s3-alpha.figma.com/img/foto" },
    png: PNG,
    ...extra,
  } as any);

const state = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return { pages: d.ui?.pages.map((p: any) => p.name) ?? [], json: JSON.stringify(d), assets: Object.keys(d.assets).length };
  });

test("se importa con la llave, avisa lo que no pudo y se puede deshacer", async ({ page }) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  await seed(page);
  const before = await state(page);
  await page.locator('[data-act="import-figma"]').click();
  await expect(page.getByTestId("figma-dialog")).toBeVisible();
  await page.getByTestId("figma-address").fill(URL_DEMO);
  await page.getByTestId("figma-token").fill(TOKEN);
  await shot(page, "figma-dialogo");
  await page.getByTestId("photo-dialog-ok").click();

  await expect(page.getByTestId("figma-summary")).toContainText("2 páginas");
  await expect(page.getByTestId("figma-summary")).toContainText("2 componentes");
  await expect(page.getByTestId("figma-notices")).toContainText("modos de fusión");
  await expect(page.getByTestId("figma-fonts")).toContainText("Poppins");
  await shot(page, "figma-resumen");
  const after = await state(page);
  expect(after.pages).toEqual([...before.pages, "Pantallas", "Componentes"]);
  expect(after.assets).toBe(before.assets + 2);
  // La llave no queda en el proyecto ni en el almacenamiento de la interfaz.
  expect(after.json).not.toContain(TOKEN);
  expect(await page.evaluate((t) => JSON.stringify({ ...localStorage }).includes(t), TOKEN)).toBe(false);
  expect(await page.evaluate(() => (window as any).__figma.calls)).toEqual([
    "file:AbC123def456",
    "images:AbC123def456",
    "image:https://s3-alpha.figma.com/img/foto",
  ]);

  await page.getByTestId("photo-dialog-ok").click();
  await expect(page.getByTestId("figma-dialog")).toHaveCount(0);
  await shot(page, "figma-lienzo");
  await page.keyboard.press("ControlOrMeta+z");
  expect((await state(page)).pages).toEqual(before.pages);
  expect(errors).toEqual([]);
});

test("errores claros: dirección mala, límite de Figma, cancelar a medias y olvidar la llave", async ({ page }) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  await seed(page, { token: TOKEN, status: 429, retry: 3600 });
  const before = await state(page);
  await page.locator('[data-act="import-figma"]').click();
  await expect(page.getByTestId("figma-token-saved")).toBeVisible();
  await expect(page.getByTestId("figma-token")).toHaveCount(0);

  await page.getByTestId("figma-address").fill("https://example.com/x");
  await page.getByTestId("photo-dialog-ok").click();
  await expect(page.getByTestId("figma-error")).toContainText("Pega la dirección");

  await page.getByTestId("figma-address").fill(URL_DEMO);
  await page.getByTestId("photo-dialog-ok").click();
  await expect(page.getByTestId("figma-error")).toContainText("esperar antes de otra lectura (60 minutos)");
  await shot(page, "figma-limite");

  await seed(page, { status: 403 });
  await page.getByTestId("photo-dialog-ok").click();
  await expect(page.getByTestId("figma-error")).toContainText("file_content:read");

  // Cerrar mientras lee: la respuesta que llega después no toca el proyecto.
  await seed(page, { status: 200, hold: true });
  await page.getByTestId("photo-dialog-ok").click();
  await expect(page.getByTestId("figma-busy")).toBeVisible();
  await page.keyboard.press("Escape");
  await seed(page, { hold: false });
  await page.waitForTimeout(400);
  expect((await state(page)).pages).toEqual(before.pages);

  await page.locator('[data-act="import-figma"]').click();
  await page.getByTestId("figma-forget").click();
  await expect(page.getByTestId("figma-token")).toBeVisible();
  expect(await page.evaluate(() => (window as any).__figma.token)).toBe("");
  expect(errors).toEqual([]);
});

test("tablet vertical con la interfaz más grande y alto contraste", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1048, height: 1678 }, hasTouch: true });
  const page = await ctx.newPage();
  await installTauriMock(page, []);
  await page.addInitScript(() =>
    localStorage.setItem("estudio.appearance.v1", JSON.stringify({ uiScale: 1.3, highContrast: true, theme: "light" })),
  );
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  await seed(page, { token: TOKEN });
  await page.locator('[data-act="import-figma"]').tap();
  await page.getByTestId("figma-address").fill(URL_DEMO);
  await page.getByTestId("photo-dialog-ok").tap();
  await expect(page.getByTestId("figma-summary")).toBeVisible();
  const box = (await page.getByTestId("photo-dialog").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1048);
  await shot(page, "figma-tablet-vertical");
  await page.getByTestId("photo-dialog-ok").tap();

  await page.setViewportSize({ width: 1678, height: 1048 });
  await page.locator('[data-act="import-figma"]').tap();
  await expect(page.getByTestId("figma-dialog")).toBeVisible();
  await shot(page, "figma-tablet-horizontal");
  // El simulador no tiene el tamaño de la ventana (lo pide el ajuste de interfaz); lo demás no debe fallar.
  expect(errors.filter((e) => !e.includes("plugin:window|inner_size"))).toEqual([]);
  await ctx.close();
});
