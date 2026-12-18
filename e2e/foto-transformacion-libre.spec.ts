import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const layer = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
    return { x: l.x, y: l.y, w: l.width, h: l.height, rot: l.rotation ?? 0, n: s.doc.layers.length };
  });

async function setup(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  return errors;
}

async function dragHandle(page: Page, handle: string, dx: number, dy: number, mods: string[] = []) {
  const box = await page.locator(`[data-handle="${handle}"]`).boundingBox();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(x + (dx * i) / 5, y + (dy * i) / 5);
  await page.mouse.up();
  for (const m of mods) await page.keyboard.up(m);
}

test.describe("Transformación libre", () => {
  test("Ctrl+T muestra tiradores y Esc cancela", async ({ page }) => {
    const errors = await setup(page);
    const before = await layer(page);
    await page.keyboard.press("Control+t");
    await expect(page.getByTestId("free-transform")).toBeVisible();
    await dragHandle(page, "1,0", -60, 0);
    expect((await layer(page)).w).not.toBe(before.w);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("free-transform")).toHaveCount(0);
    expect(await layer(page)).toEqual(before);
    expect(errors).toEqual([]);
  });

  test("estirar libre, aplicar con Enter y deshacer", async ({ page }) => {
    const errors = await setup(page);
    const before = await layer(page);
    await page.keyboard.press("Control+t");
    await dragHandle(page, "1,0", -80, 0);
    const mid = await layer(page);
    expect(mid.w).toBeLessThan(before.w);
    expect(mid.h).toBe(before.h);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("free-transform")).toHaveCount(0);
    expect(Math.abs((await layer(page)).w - mid.w)).toBeLessThan(1);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await layer(page)).toEqual(before);
    expect(errors).toEqual([]);
  });

  test("Mayús mantiene la proporción", async ({ page }) => {
    const errors = await setup(page);
    const before = await layer(page);
    await page.keyboard.press("Control+t");
    await dragHandle(page, "1,1", -70, -10, ["Shift"]);
    const l = await layer(page);
    expect(l.w / l.h).toBeCloseTo(before.w / before.h, 1);
    expect(l.w).toBeLessThan(before.w);
    await page.getByTestId("tf-cancel").click();
    expect(errors).toEqual([]);
  });

  test("campos de la barra y escala ancho/alto del diálogo", async ({ page }) => {
    const errors = await setup(page);
    const before = await layer(page);
    await page.keyboard.press("Control+t");
    await page
      .getByTestId("tf-keep")
      .uncheck()
      .catch(() => {});
    await page.getByTestId("tf-w").fill(String(Math.round(before.w / 2)));
    await page.getByTestId("tf-w").blur();
    expect((await layer(page)).w).toBe(Math.round(before.w / 2));
    await page.getByTestId("tf-apply").click();
    await expect(page.getByTestId("free-transform")).toHaveCount(0);
    expect((await layer(page)).w).toBe(Math.round(before.w / 2));
    expect(errors).toEqual([]);
  });

  test("diálogo: escala ancho y alto por separado", async ({ page }) => {
    const errors = await setup(page);
    const before = await layer(page);
    await page.getByTestId("image-menu").click();
    await page.getByTestId("img-transform").click();
    await page.getByTestId("tf-lock").uncheck();
    await page.getByTestId("tf-scale").fill("50");
    await page.getByTestId("tf-scale-h").fill("200");
    await page.getByTestId("photo-dialog-ok").click();
    const l = await layer(page);
    expect(l.w).toBe(Math.ceil(before.w / 2));
    expect(l.h).toBe(before.h * 2);
    expect(errors).toEqual([]);
  });
});
