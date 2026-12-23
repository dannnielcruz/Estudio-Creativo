import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// La columna derecha no recorta las sombras de sus tarjetas (se veía un fondo al ras) y su barra solo sale al desplazar.
for (const space of ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido"]) {
  test(`panel sin fondo recortado en ${space}`, async ({ page }) => {
    await boot(page);
    await createFromHome(page, space);
    await page.waitForTimeout(300);
    const clipped = await page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>(".sidepanel > .side-section")]
          .filter((s) => s.getClientRects().length)
          .filter((s) => {
            const a = s.getBoundingClientRect(),
              b = s.parentElement!.getBoundingClientRect();
            const blur = Math.max(
              ...[...getComputedStyle(s).boxShadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/g)].map((m) => Number(m[3])),
            );
            return Math.min(a.left - b.left, b.right - a.right) < blur - 1;
          }).length,
    );
    expect(clipped).toBe(0);
  });
}

test("la barra de desplazamiento del panel solo aparece al desplazar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await boot(page);
  await createFromHome(page, "Foto");
  const panel = page.locator(".sidepanel").first();
  const color = () => panel.evaluate((e) => getComputedStyle(e).scrollbarColor);
  expect(await color()).toMatch(/rgba\(0, 0, 0, 0\)/);
  await panel.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(color).not.toMatch(/^rgba\(0, 0, 0, 0\)/);
  await expect.poll(color, { timeout: 3000 }).toMatch(/^rgba\(0, 0, 0, 0\)/);
});
