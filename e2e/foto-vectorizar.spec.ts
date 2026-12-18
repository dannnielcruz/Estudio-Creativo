import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: Vectorizar capa crea trazados de color con curvas y oculta la original", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  // Capa con un disco rojo sobre fondo blanco, generada en el navegador.
  const rasterId = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 240;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, 240, 240);
    x.fillStyle = "#dc1414";
    x.beginPath();
    x.arc(120, 120, 80, 0, Math.PI * 2);
    x.fill();
    const a = D.newAsset(c.toDataURL("image/png"), 240, 240, "image/png");
    const s = (window as any).__studio.useApp.getState();
    const l = D.newRasterLayer(s.doc, "Logo", a.id);
    s.commit("Logo", (d: any) => D.addLayer(D.addAsset(d, a), l, null));
    useActive(l.id);
    function useActive(id: string) {
      (window as any).__studio.useApp.setState({ activeLayerId: id });
    }
    return l.id as string;
  }, DOC);
  await expect
    .poll(() =>
      page.evaluate((id) => {
        const s = (window as any).__studio.useApp.getState();
        const l = s.doc.layers.find((x: any) => x.id === id);
        return !!(window as any).__studio.getBitmap(l.assetId);
      }, rasterId),
    )
    .toBe(true);

  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-vectorize").click();
  await page.getByTestId("vec-colors").fill("2");
  await page.getByTestId("photo-dialog-ok").click();

  await expect.poll(async () => (await app(page)).doc.layers.filter((l: any) => l.kind === "path").length).toBe(2);
  const st = await app(page);
  const raster = st.doc.layers.find((l: any) => l.id === rasterId);
  expect(raster.visible).toBe(false);
  const paths = st.doc.layers.filter((l: any) => l.kind === "path");
  expect(new Set(paths.map((p: any) => p.groupId)).size).toBe(1);
  const disc = paths.find((p: any) => p.fill.startsWith("#d") || p.fill.startsWith("#e"));
  expect(disc).toBeTruthy();
  const nodes = disc.subpaths[0].nodes;
  expect(nodes.length).toBeLessThanOrEqual(40);
  expect(nodes.some((n: any) => n.outX || n.outY)).toBe(true);
  // Deshacer vuelve a la capa original visible sin trazados.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await app(page)).doc.layers.filter((l: any) => l.kind === "path").length).toBe(0);
  expect((await app(page)).doc.layers.find((l: any) => l.id === rasterId).visible).toBe(true);
  expect(errors).toEqual([]);
});
