import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome, switchTo } from "./helpers";

const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Capa de pintura gris medio que cubre el lienzo. */
async function grayLayer(page: Page) {
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setColors({ fg: "#808080" });
    s.setSelection({ x: 0, y: 0, width: s.doc.width, height: s.doc.height });
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + r.w * 0.5, r.y + r.h * 0.5);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
}

const locals = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return (s.doc.layers.find((l: any) => l.id === s.activeLayerId)?.local ?? []) as any[];
  });

test.describe("Revelado: ajustes locales", () => {
  test("un degradado local aclara solo una parte de la foto", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await grayLayer(page);
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const s = (window as any).__studio.useApp.getState();
      const l = D.newLocal("linear", { x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.5 });
      l.adj = D.setAdjustment(D.defaultAdjustments(), "exposure", 2);
      s.commit("Degradado local", (d: any) => D.addLocal(d, s.activeLayerId, l));
    }, DOC);
    await frames(page);
    await page.waitForTimeout(100);
    const px = await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      const ctx = c.getContext("2d")!;
      const at = (fx: number) => Array.from(ctx.getImageData(Math.floor(c.width * fx), Math.floor(c.height * 0.5), 1, 1).data);
      return { left: at(0.12), right: at(0.88) };
    });
    expect(px.left[0]).toBeGreaterThan(px.right[0] + 40);
    expect(Math.abs(px.right[0] - 128)).toBeLessThan(12);
    expect(errors).toEqual([]);
  });

  test("se dibujan un degradado y un pincel sobre la foto desde el panel", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await grayLayer(page);
    await switchTo(page, "Revelado");
    const view = page.getByTestId("reveal-after");
    await expect(view).toBeVisible();
    const b = (await view.boundingBox())!;

    await page.locator('[data-local-tool-btn="linear"]').click();
    await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5, { steps: 4 });
    await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.5, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await locals(page)).map((l) => l.kind)).toEqual(["linear"]);
    await expect(page.getByTestId("local-overlay")).toBeVisible();
    await page.locator('[data-slider="local-exposure"] input').fill("1");
    await page.locator('[data-slider="local-exposure"] input').press("ArrowRight"); // suelta: confirma el cambio
    await page.getByTestId("local-invert").check();
    await expect.poll(async () => (await locals(page))[0].invert).toBe(true);

    await page.locator('[data-local-tool-btn="brush"]').click();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.4, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await locals(page)).map((l) => l.kind)).toEqual(["linear", "brush"]);
    expect((await locals(page))[1].strokes.length).toBe(1);

    // Quitar uno y deshacer lo devuelve.
    await page.locator('.local-item[data-local="linear"] button[aria-label="Eliminar ajuste local"]').click();
    await expect.poll(async () => (await locals(page)).map((l) => l.kind)).toEqual(["brush"]);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    await expect.poll(async () => (await locals(page)).length).toBe(2);
    expect(errors).toEqual([]);
  });
});
