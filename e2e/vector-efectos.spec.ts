import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Vector: máscara de recorte y sombra en un objeto", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const base = D.newPathLayer({ x: 100, y: 100, subpaths: D.ellipsePath(240, 160), fill: "#ff0000", stroke: null, strokeWidth: 0 });
    const top = D.newPathLayer({ x: 200, y: 100, subpaths: D.ellipsePath(240, 160), fill: "#0000ff", stroke: null, strokeWidth: 0 });
    s.commit("Elipses", (d: any) => D.addLayer(D.addLayer(d, base, null), top, null));
    (window as any).__studio.useVector.getState().setSel([top.id]);
    return { base: base.id, top: top.id };
  }, DOC);
  // Cuenta los píxeles azules del lienzo (la vista no coincide con las coordenadas del documento).
  const blue = async () => {
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 120)))));
    return page.evaluate(() => {
      const c = document.querySelector("canvas") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 40 && d[i + 1] < 40 && d[i + 2] > 215 && d[i + 3] > 250) n++;
      return n;
    });
  };
  const before = await blue();
  expect(before).toBeGreaterThan(1000);

  await page
    .getByRole("button", { name: /Máscara de recorte/ })
    .first()
    .click(); // abre la sección
  await page.getByTestId("vector-clip").click();
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === ids.top).clip).toBe(true);
  // Recortada a la elipse roja, se ve menos azul, pero sigue habiendo.
  await expect.poll(blue).toBeLessThan(before * 0.85);
  expect(await blue()).toBeGreaterThan(1000);

  // Sombra desde Estilos de capa.
  await page.getByRole("button", { name: /Estilos de capa/ }).click();
  await page.getByTestId("fx-shadow").check();
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === ids.top).fx?.shadow?.enabled).toBe(true);

  // Liberar el recorte lo devuelve.
  await page.getByTestId("vector-clip").click();
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === ids.top).clip).toBeUndefined();
  expect(errors).toEqual([]);
});
