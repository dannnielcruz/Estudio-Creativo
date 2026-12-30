import { expect, test } from "@playwright/test";
import path from "node:path";
import { boot } from "./helpers";

test.describe("Revelado: RAW y corrección de lente", () => {
  test("abre un RAW (DNG), lo revela y la lente cambia la imagen", async ({ page }) => {
    const errors = await boot(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(path.join(process.cwd(), "e2e", "fixtures", "prueba.dng"));
    await expect(page.getByTestId("raw-dialog")).toBeVisible();
    await page.getByTestId("raw-lens").uncheck();
    await page.getByTestId("raw-open").click();
    await page.waitForFunction(
      () =>
        (window as any).__studio.useApp.getState().workspace === "revelado" &&
        (window as any).__studio.useApp.getState().doc?.layers.length === 1,
      null,
      { timeout: 30_000 },
    );
    const info = await page.evaluate(() => {
      const d = (window as any).__studio.useApp.getState().doc,
        l = d.layers[0];
      return { w: l.width, h: l.height, name: l.name, kind: l.kind };
    });
    expect(info).toMatchObject({ kind: "raster", name: "prueba" });
    expect(info.w).toBeGreaterThan(50);
    // la imagen revelada tiene color: izquierda rojiza, derecha azulada
    await page.waitForTimeout(500);
    const px = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="reveal-after"]')!;
      const g = c.getContext("2d")!,
        w = c.width,
        h = c.height;
      const at = (fx: number) => Array.from(g.getImageData(Math.floor(w * fx), Math.floor(h * 0.3), 1, 1).data);
      return { left: at(0.15), right: at(0.85), w, h };
    });
    expect(px.left[0]).toBeGreaterThan(px.left[2]);
    expect(px.right[2]).toBeGreaterThan(px.right[0]);

    // lente: la distorsión mueve los píxeles del reveal
    const before = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="reveal-after"]')!;
      return c.toDataURL();
    });
    await page.getByRole("button", { name: /^Lente/ }).click();
    await page.getByRole("button", { name: "Gran angular" }).click();
    const adj = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers[0].adjustments);
    expect(adj).toMatchObject({ lensDistortion: 30, lensVignette: 35, lensCa: 20 });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="reveal-after"]')!;
      return c.toDataURL();
    });
    expect(after).not.toBe(before);
    expect(errors.filter((e) => !/favicon|WebGL|GPU/i.test(e))).toEqual([]);
  });

  test("Curar manchas lleva a Foto con la curación puntual", async ({ page }) => {
    await boot(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(path.join(process.cwd(), "e2e", "fixtures", "prueba.dng"));
    await page.getByTestId("raw-open").click();
    await page.getByTestId("reveal-heal").click();
    const state = await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      return { ws: s.workspace, tool: s.wsUi.foto.tool };
    });
    expect(state).toEqual({ ws: "foto", tool: "spot" });
  });
});
