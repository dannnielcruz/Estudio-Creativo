import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Vector: el texto corre sobre un trazado y se exporta como textPath", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const path = D.newPathLayer({
      x: 100,
      y: 400,
      subpaths: D.linePath(600, 0),
      fill: null,
      stroke: "#999999",
      strokeWidth: 2,
      name: "Guía",
    });
    const text = D.newTextLayer({ x: 100, y: 100, text: "Sobre el trazado", fontSize: 40, color: "#ff0000" });
    s.commit("Capas", (d: any) => D.addLayer(D.addLayer(d, path, null), text, null));
    s.setActiveLayer?.(text.id);
    (window as any).__studio.useApp.setState({ activeLayerId: text.id });
    (window as any).__studio.useVector.getState().setSel([text.id]);
    return { path: path.id, text: text.id };
  }, DOC);

  // Píxeles rojos entre y=350 y y=410 (donde está el trazado), dibujando el documento aparte.
  const redNearPath = () =>
    page.evaluate(async () => {
      const R: any = await import(/* @vite-ignore */ "/src/render.ts");
      const doc = (window as any).__studio.useApp.getState().doc;
      const c = document.createElement("canvas");
      c.width = doc.width;
      c.height = doc.height;
      const ctx = c.getContext("2d")!;
      R.renderLayers(ctx, doc, { transparent: true });
      const d = ctx.getImageData(0, 340, doc.width, 80).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60 && d[i + 3] > 200) n++;
      return n;
    });
  expect(await redNearPath()).toBe(0);

  await page.getByTestId("text-path").selectOption(ids.path);
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === ids.text).pathId).toBe(ids.path);
  expect(await redNearPath()).toBeGreaterThan(300);

  // Con el inicio al 100 % el texto se sale del trazado y desaparece.
  await page.getByTestId("text-path-offset").fill("100");
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === ids.text).pathOffset).toBe(100);
  await expect.poll(redNearPath).toBeLessThan(5);
  await page.getByTestId("text-path-offset").fill("0");

  const svg = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    return D.exportSvg((window as any).__studio.useApp.getState().doc);
  }, DOC);
  expect(svg).toContain("<textPath");
  expect(svg).toContain("Sobre el trazado");

  // Quitar el trazado devuelve el texto a su sitio.
  await page.getByTestId("text-path").selectOption("");
  await expect.poll(redNearPath).toBe(0);
  expect(errors).toEqual([]);
});
