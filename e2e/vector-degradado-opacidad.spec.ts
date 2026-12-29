import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC, pickColor } from "./helpers";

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
const stops = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp
      .getState()
      .doc.layers.at(-1)
      .fill.stops.map((s: any) => s.color),
  );

for (const [name, url] of [
  ["escritorio", "/"],
  ["tablet", "/?tablet=1"],
] as const) {
  test(`Degradado en ${name}: cada color lleva su opacidad, con deshacer y guardado`, async ({ page }) => {
    await page.setViewportSize({ width: 1480, height: 924 });
    const errors = await boot(page);
    await page.goto(url);
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Vector");
    await square(page);
    const paint = page.locator('[data-paint="Relleno"]');

    // Uno sólido y otro transparente.
    await paint.getByRole("slider", { name: "Opacidad del color 2" }).fill("0");
    await paint.getByRole("slider", { name: "Opacidad del color 2" }).dispatchEvent("pointerup");
    expect(await stops(page)).toEqual(["#ff0000", "#ff6bb500"]);
    // Los dos con transparencia, escribiendo el valor.
    const first = paint.getByLabel("Opacidad del color 1 en %");
    await first.fill("50");
    await first.press("Enter");
    await first.blur();
    expect(await stops(page)).toEqual(["#ff000080", "#ff6bb500"]);

    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await stops(page)).toEqual(["#ff0000", "#ff6bb500"]);
    await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
    expect(await stops(page)).toEqual(["#ff000080", "#ff6bb500"]);

    // Cambiar el color desde el selector no borra la opacidad.
    await pickColor(page, paint.getByRole("button", { name: "Color 1", exact: true }), "#00ff0080");
    expect((await stops(page))[0]).toBe("#00ff0080");

    const reopened = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const { bytes } = await D.writeProjectPackage((window as any).__studio.useApp.getState().doc);
      return (await D.readProjectPackage(bytes)).doc.layers.at(-1).fill.stops.map((s: any) => s.color);
    }, DOC);
    expect(reopened).toEqual(["#00ff0080", "#ff6bb500"]);

    if (process.env.CAPTURAS)
      for (const tema of ["light", "dark"]) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), tema);
        await page.waitForTimeout(900); // que terminen las transiciones del tema
        await page.screenshot({ path: `${process.env.CAPTURAS}/degradado-${name}-${tema}.png` });
      }
    expect(errors).toEqual([]);
  });
}
