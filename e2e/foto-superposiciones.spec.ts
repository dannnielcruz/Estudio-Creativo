import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Colores y degradados apilados sobre una capa: orden, interruptor, opacidad, deshacer, guardado y exportación. */
const square = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio;
    const layer = D.newShapeLayer({
      shape: "rect",
      x: 100,
      y: 100,
      width: 400,
      height: 400,
      radius: 0,
      fill: "#0000ff",
      stroke: null,
      strokeWidth: 0,
    });
    st.useApp.getState().commit("Cuadro", (d: any) => D.addLayer(d, layer, null));
    st.useApp.getState().select?.(layer.id);
  }, DOC);
const overlays = (page: Page) =>
  page.evaluate(() =>
    ((window as any).__studio.useApp.getState().doc.layers.at(-1).fx?.overlays ?? []).map((o: any) => [
      typeof o.paint === "string" ? o.paint : o.paint.type,
      o.enabled,
      o.opacity,
    ]),
  );
/** Color del centro del cuadro, tal como lo compone la app al exportar. */
const pixel = (page: Page) =>
  page.evaluate(async () => {
    const R: any = await import(/* @vite-ignore */ "/src/render.ts");
    const doc = (window as any).__studio.useApp.getState().doc;
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    R.renderLayers(c.getContext("2d")!, doc);
    return Array.from(c.getContext("2d")!.getImageData(300, 300, 1, 1).data);
  });

for (const [name, url] of [
  ["escritorio", "/"],
  ["tablet", "/?tablet=1"],
] as const) {
  test(`Superposiciones en Foto (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: 1480, height: 924 });
    const errors = await boot(page);
    await page.goto(url);
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Foto");
    await square(page);
    const section = page.locator(".side-section", { hasText: "Estilos de capa" });
    await section.locator(".side-toggle").first().click();

    await page.getByTestId("overlay-add-color").click();
    expect(await pixel(page)).toEqual([0x6d, 0x5e, 0xfc, 255]);
    await page.getByTestId("overlay-add-gradient").click();
    expect((await overlays(page)).map((o) => o[0])).toEqual(["#6d5efc", "linear"]);
    const stacked = await pixel(page);

    await page.getByRole("button", { name: "Bajar Degradado 2" }).click();
    expect((await overlays(page)).map((o) => o[0])).toEqual(["linear", "#6d5efc"]);
    expect(await pixel(page)).toEqual([0x6d, 0x5e, 0xfc, 255]);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await pixel(page)).toEqual(stacked);

    await page.getByRole("checkbox", { name: "Activar Degradado 2" }).uncheck();
    expect(await pixel(page)).toEqual([0x6d, 0x5e, 0xfc, 255]);
    const slider = page.getByRole("slider", { name: "Opacidad de Color 1" });
    await slider.fill("0");
    await slider.dispatchEvent("pointerup");
    expect(await pixel(page)).toEqual([0, 0, 255, 255]);
    await slider.fill("50");
    await slider.dispatchEvent("pointerup");

    const out = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = (window as any).__studio.useApp.getState().doc;
      const { bytes } = await D.writeProjectPackage(doc);
      const back = (await D.readProjectPackage(bytes)).doc;
      return { saved: back.layers.at(-1).fx.overlays.map((o: any) => [o.enabled, o.opacity]), svg: D.exportSvg(doc) as string };
    }, DOC);
    expect(out.saved).toEqual([
      [true, 0.5],
      [false, 1],
    ]);

    // El SVG exportado se ve igual que el lienzo en el centro del cuadro.
    const fromSvg = await page.evaluate(async (svg) => {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      return Array.from(c.getContext("2d")!.getImageData(300, 300, 1, 1).data);
    }, out.svg);
    const canvas = await pixel(page);
    fromSvg.forEach((v, i) => expect(Math.abs(v - canvas[i])).toBeLessThanOrEqual(3));

    if (process.env.CAPTURAS) {
      await page.getByRole("checkbox", { name: "Activar Degradado 2" }).check();
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => (window as any).__studio.useApp.getState().setTheme(t), theme);
        await page.getByTestId("fx-overlays").scrollIntoViewIfNeeded();
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${process.env.CAPTURAS}/super-${name}-${theme}.png` });
      }
    }
    expect(errors).toEqual([]);
  });
}
