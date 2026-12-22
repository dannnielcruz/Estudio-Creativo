import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 } });

test("Video a 1280: la barra de la línea de tiempo no corta ningún control", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Video");
  const bar = page.locator(".tl-toolbar");
  expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const box = (await bar.boundingBox())!;
  for (const b of await bar.locator("button, input").all()) {
    const r = (await b.boundingBox())!;
    expect(r.x + r.width).toBeLessThanOrEqual(box.x + box.width + 1);
  }
});

test("Video y Motion: un solo botón principal de exportar, y el general exporta la animación", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Video");
  await expect(page.locator(".vid-options .btn.primary")).toHaveCount(0);
  await page.locator("header.topbar").getByRole("button", { name: "Exportar" }).click();
  await expect(page.getByTestId("export-video")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("nav.switcher button.ws-tab[data-ws=motion]").click();
  // el selector de modo se abre sobre la pestaña activa; en otra pestaña cambia directo
  await expect(page.locator(".ws-motion .optionsbar .btn.primary")).toHaveCount(0);
  await page.locator("header.topbar").getByRole("button", { name: "Exportar" }).click();
  await expect(page.getByTestId("export-anim")).toBeVisible();
});
