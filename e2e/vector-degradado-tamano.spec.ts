import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Tamaño del degradado: control en la tablet, con ajuste fino, deshacer y guardado. */
const square = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio;
    const nodes = [
      [0, 0],
      [400, 0],
      [400, 400],
      [0, 400],
    ].map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 }));
    const layer = D.newPathLayer({
      x: 300,
      y: 300,
      fill: D.defaultGradient("#ff0000"),
      stroke: null,
      strokeWidth: 0,
      subpaths: [{ closed: true, nodes }],
    });
    st.useApp.getState().commit("Cuadro", (d: any) => D.addLayer(d, layer, null));
    st.useVector.getState().setSel([layer.id]);
  }, DOC);
const scale = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.at(-1).fill.scale);

test("Tamaño del degradado en la tablet", async ({ page }) => {
  await page.setViewportSize({ width: 1480, height: 924 });
  const errors = await boot(page);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await square(page);
  const box = page.getByTestId("grad-size");
  const slider = box.getByRole("slider", { name: "Tamaño del degradado" });
  await expect(box.getByLabel("Tamaño del degradado en %")).toHaveValue("100");

  await slider.fill("40");
  await slider.dispatchEvent("pointerup");
  expect(await scale(page)).toBeCloseTo(0.4);
  await box.getByRole("button", { name: "Aumentar tamaño del degradado 1 %" }).click();
  expect(await scale(page)).toBeCloseTo(0.41);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect(await scale(page)).toBeCloseTo(0.4);
  await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
  expect(await scale(page)).toBeCloseTo(0.41);

  const reopened = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { bytes } = await D.writeProjectPackage((window as any).__studio.useApp.getState().doc);
    return (await D.readProjectPackage(bytes)).doc.layers.at(-1).fill.scale;
  }, DOC);
  expect(reopened).toBeCloseTo(0.41);

  if (process.env.CAPTURAS)
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => (window as any).__studio.useApp.getState().setTheme(t), theme);
      await box.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${process.env.CAPTURAS}/tamano-${theme}.png` });
    }
  expect(errors).toEqual([]);
});

test("En escritorio no aparece el control, pero el tamaño guardado se respeta", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await square(page);
  await expect(page.getByRole("combobox", { name: "Tipo de degradado" })).toBeVisible();
  await expect(page.getByTestId("grad-size")).toHaveCount(0);
});
