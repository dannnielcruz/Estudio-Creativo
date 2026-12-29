import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const opaque = (page: Page) => page.evaluate(() => document.documentElement.dataset.transparency === "reduced");

/** Mueve la vista durante `ms`, ocupando `busy` ms en cada cuadro para simular un equipo lento. */
const pan = (page: Page, ms: number, busy: number) =>
  page.evaluate(
    ([ms, busy]) =>
      new Promise<void>((done) => {
        const S = (window as any).__studio.useApp;
        const start = performance.now();
        let n = 0;
        const step = () => {
          const t = performance.now();
          while (performance.now() - t < busy!);
          const st = S.getState();
          const v = st.wsUi[st.workspace].view;
          st.setView({ panX: v.panX + (n++ % 2 ? -3 : 3), fitted: false });
          if (performance.now() - start < ms!) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      }),
    [ms, busy],
  );

test("cristal: en automático pasa a opaco si el lienzo no se mueve con fluidez, y la persona decide", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.waitForTimeout(600);
  expect(await opaque(page)).toBe(false);
  await pan(page, 3000, 45);
  await expect.poll(() => opaque(page)).toBe(true);
  // Se recuerda en este equipo.
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  expect(await opaque(page)).toBe(true);
  // «Cristal» lo mantiene aunque el equipo sea lento.
  await createFromHome(page, "Foto");
  await page.getByTestId("appearance-open").click();
  await page.getByTestId("glass-always").click();
  await page.keyboard.press("Escape");
  expect(await opaque(page)).toBe(false);
  await pan(page, 3000, 45);
  await page.waitForTimeout(300);
  expect(await opaque(page)).toBe(false);
  await page.getByTestId("appearance-open").click();
  await page.getByTestId("glass-opaque").click();
  expect(await opaque(page)).toBe(true);
});
