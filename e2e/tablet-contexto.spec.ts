import { expect, test } from "@playwright/test";
import { DOC, addRectLayer, createFromHome } from "./helpers";

test.use({ viewport: { width: 1480, height: 924 } });

const count = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length);

test("Tablet: la barra de acciones duplica y borra la selección sin teclado", async ({ page }) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await expect(page.getByTestId("context-bar")).toHaveCount(0);
  await addRectLayer(page);
  await expect(page.getByTestId("context-bar")).toBeVisible();
  const n = await count(page);
  await page.getByTestId("cb-dup").click();
  expect(await count(page)).toBe(n + 1);
  await page.getByTestId("cb-del").click();
  expect(await count(page)).toBe(n);
});

test("Tablet: las asas de la selección se agrandan", async ({ page }) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio;
    const l = D.newPathLayer({ x: 200, y: 200, subpaths: D.rectPath(100, 60), fill: "#6d5efc" });
    st.useApp.getState().commit("Trazado", (d: any) => D.addLayer(d, l, null));
    st.useVector.getState().setSel([l.id]);
  }, DOC);
  const box = await page.locator(".hnd:not(.rot)").first().boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(18); // 8 px × 2,4
});
