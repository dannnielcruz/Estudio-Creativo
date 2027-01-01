import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { id: s.doc?.id as string, name: s.doc?.name as string, layers: s.doc?.layers.length as number, saved: s.saveStatus as string };
  });
const settled = (page: Page) => page.waitForFunction(() => (window as any).__studio.useApp.getState().saveStatus === "saved");
const openHistory = async (page: Page) => {
  await page.getByTestId("versions-open").click();
  await expect(page.getByTestId("versions-dialog")).toBeVisible();
};
async function saveVersion(page: Page, name: string) {
  await page.getByTestId("version-name").fill(name);
  await page.getByTestId("version-create").click();
  await expect(page.getByTestId("version-label").first()).toContainText(name);
}

test("restaurar una versión devuelve el proyecto sin perder lo actual, y abrir como copia no lo toca", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await settled(page);
  await openHistory(page);
  await saveVersion(page, "con una forma");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();

  await addRectLayer(page);
  await addRectLayer(page);
  const before = await state(page);

  await openHistory(page);
  const row = page.getByTestId("version-row").filter({ hasText: "con una forma" });
  await row.getByTestId("version-restore").click();
  await expect(page.getByTestId("versions-dialog")).toHaveCount(0);
  expect((await state(page)).layers).toBe(before.layers - 2);
  expect((await state(page)).id).toBe(before.id);

  // Lo que había quedó como versión y además se puede deshacer.
  await openHistory(page);
  await expect(page.getByTestId("version-label").filter({ hasText: "Antes de restaurar" })).toHaveCount(1);
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await state(page)).layers).toBe(before.layers);

  // Como copia: proyecto nuevo aparte.
  await openHistory(page);
  await page.getByTestId("version-row").filter({ hasText: "con una forma" }).getByTestId("version-copy").click();
  await page.waitForFunction((id) => (window as any).__studio.useApp.getState().doc.id !== id, before.id);
  const copy = await state(page);
  expect(copy.name).toContain("versión del");
  expect(copy.layers).toBe(before.layers - 2);
  expect(errors).toEqual([]);
});

test("las versiones siguen al reabrir la app, conservan las imágenes pintadas y se pueden borrar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#ff0000" });
    s.setTool("bucket");
  });
  const box = (await page.locator("canvas").first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(150);
  await settled(page);
  await openHistory(page);
  await saveVersion(page, "en rojo");
  const id = (await state(page)).id;
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.evaluate(() => (window as any).__studio.useApp.getState().deleteActive());
  await settled(page);

  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.evaluate((id) => (window as any).__studio.useApp.getState().openRecent(id), id);
  await page.waitForFunction(() => !!(window as any).__studio.useApp.getState().doc);
  await openHistory(page);
  await page.getByTestId("version-row").filter({ hasText: "en rojo" }).getByTestId("version-restore").click();
  await expect(page.getByTestId("versions-dialog")).toHaveCount(0);
  const pixel = await page.evaluate(() => {
    const s = (window as any).__studio;
    const d = s.useApp.getState().doc;
    const layer = d.layers.at(-1);
    const bmp = s.getBitmap(layer.assetId) as HTMLCanvasElement;
    return Array.from(bmp.getContext("2d")!.getImageData(bmp.width / 2, bmp.height / 2, 1, 1).data);
  });
  expect(pixel).toEqual([255, 0, 0, 255]);

  await openHistory(page);
  const rows = page.getByTestId("version-row");
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  await rows.first().getByTestId("version-delete").click();
  await expect(rows).toHaveCount(n - 1);
  await expect(page.getByTestId("versions-space")).toContainText("Todo el historial");
  expect(errors).toEqual([]);
});
