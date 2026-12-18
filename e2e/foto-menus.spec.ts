import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

for (const width of [1100, 1400]) {
  test(`Foto: la barra de menús es visible y sus menús abren por encima de todo (${width}px)`, async ({ page }) => {
    const errors = await boot(page);
    await page.setViewportSize({ width, height: 800 });
    await createFromHome(page, "Foto");
    const bar = page.getByTestId("photo-menubar");
    await expect(bar).toBeVisible();
    for (const id of ["layer-menu", "filter-menu", "select-menu", "edit-menu", "image-menu"])
      await expect(page.getByTestId(id)).toBeVisible();
    // La barra no se solapa con las opciones de la herramienta.
    const b = (await bar.boundingBox())!;
    const o = await page.locator(".optionsbar").boundingBox();
    if (o) expect(o.y).toBeGreaterThanOrEqual(b.y + b.height - 1);
    // El menú abierto queda por encima (se puede pulsar su primer elemento).
    await page.getByTestId("edit-menu").click();
    const item = page.getByTestId("edit-copy");
    await expect(item).toBeVisible();
    const top = await item.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
    });
    expect(top).toBe(true);
    expect(errors).toEqual([]);
  });
}
