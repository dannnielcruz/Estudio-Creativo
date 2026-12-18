import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: copiar, cortar y pegar la selección como capa nueva en su sitio", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 100, y: 100, width: 200, height: 200 });
    s.setColors({ fg: "#ff0000" });
    return { w: s.doc.width, h: s.doc.height };
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + (r.w * 200) / dims.w, r.y + (r.h * 200) / dims.h);
  const px = (id: string, x: number, y: number) =>
    page.evaluate(
      ([id, x, y]) => {
        const s = (window as any).__studio.useApp.getState();
        const l = s.doc.layers.find((q: any) => q.id === id);
        const b = (window as any).__studio.getBitmap(l.assetId);
        return Array.from(b.getContext("2d").getImageData(x - l.x, y - l.y, 1, 1).data) as number[];
      },
      [id, x, y] as const,
    );
  const src = (await app(page)).activeLayerId as string;
  expect((await px(src, 200, 200))[0]).toBe(255);
  const n0 = (await app(page)).doc.layers.length;

  // Copiar no toca la capa; pegar crea una capa nueva con la región en su sitio.
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-copy").click();
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-paste").click();
  await expect.poll(async () => (await app(page)).doc.layers.length).toBe(n0 + 1);
  const pasted = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const l = s.doc.layers.find((q: any) => q.id === s.activeLayerId);
    return { id: l.id, x: l.x, y: l.y, w: l.width, h: l.height };
  });
  expect(pasted).toMatchObject({ x: 100, y: 100, w: 200, h: 200 });
  expect((await px(pasted.id, 200, 200))[0]).toBe(255);
  expect((await px(src, 200, 200))[0]).toBe(255);

  // Cortar borra la selección de la capa de origen.
  await page.evaluate((id) => (window as any).__studio.useApp.setState({ activeLayerId: id }), src);
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-cut").click();
  await expect.poll(async () => (await px(src, 200, 200))[3]).toBe(0);

  // Deshacer el pegado y el corte.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await px(src, 200, 200))[0]).toBe(255);
  expect(errors).toEqual([]);
});
