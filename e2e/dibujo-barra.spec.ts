import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

async function enter(page: Page, tablet: boolean, theme: "light" | "dark") {
  await boot(page);
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(tablet ? "/?tablet=1" : "/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await page.getByTestId("draw-enter").click();
  await expect(page.getByTestId("draw-bar")).toBeVisible();
}

/** Botones que se salen del fondo de la cápsula o de la ventana, o que otro elemento tapa. */
const strays = (page: Page) =>
  page.getByTestId("draw-bar").evaluate((bar) => {
    const box = bar.getBoundingClientRect();
    return [...bar.querySelectorAll("button")]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        const inside = r.left >= box.left && r.right <= box.right + 0.5 && r.top >= box.top && r.bottom <= box.bottom + 0.5;
        const onScreen = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !inside || !onScreen || !b.contains(hit);
      })
      .map((b) => b.getAttribute("data-testid") ?? b.getAttribute("aria-label"));
  });

async function check(page: Page, sizes: [number, number][]) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const full of [false, true]) {
      const toggle = page.getByTestId("draw-full");
      if (((await toggle.getAttribute("aria-pressed")) === "true") !== full) await toggle.click();
      await expect.poll(() => strays(page), { message: `${width}×${height}${full ? " lienzo completo" : ""}` }).toEqual([]);
      // En WebKit (Mac) una columna flexible que se parte no ensancha su fondo y Chromium no lo reproduce: que no vuelva.
      expect(
        await page
          .getByTestId("draw-bar")
          .evaluate(
            (b) => b.classList.contains("col") && getComputedStyle(b).flexWrap === "wrap" && getComputedStyle(b).display === "flex",
          ),
      ).toBe(false);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${test.info().title.replace(/\W+/g, "-")}-${width}x${height}${full ? "-full" : ""}.png`,
        });
    }
    await page.getByTestId("draw-full").click();
  }
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`cápsula de Dibujo, escritorio, ${theme}`, () => {
    test(`todos los botones quedan dentro a cualquier alto (${theme} escritorio)`, async ({ page }) => {
      await enter(page, false, theme);
      await check(page, [
        [1440, 1000],
        [1440, 900],
        [1280, 800],
        [1280, 750],
        [1280, 700],
        [1100, 620],
        [1000, 520],
      ]);
    });
  });
  test.describe(`cápsula de Dibujo, tablet, ${theme}`, () => {
    test.use({ hasTouch: true });
    test(`todos los botones quedan dentro a cualquier alto (${theme} tablet)`, async ({ page }) => {
      await enter(page, true, theme);
      await check(page, [
        [1480, 924],
        [1280, 800],
        [1280, 700],
        [1480, 460],
        [924, 1480],
        [800, 1280],
        [600, 900],
      ]);
    });
  });
}
