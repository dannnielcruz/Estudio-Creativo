import { expect, test, type Page } from "@playwright/test";
import { app, boot, createFromHome } from "./helpers";

/** Pinta un trazo horizontal con el ratón sobre el lienzo (coordenadas relativas 0..1 del documento). */
async function stroke(page: Page, y: number, x0 = 0.2, x1 = 0.8) {
  const r = await page.evaluate(() => {
    const b = document.querySelector(".viewport .stage canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.move(r.x + r.w * x0, r.y + r.h * y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + r.w * (x0 + ((x1 - x0) * i) / 8), r.y + r.h * y);
  await page.mouse.up();
}

/** Alfa del píxel (en coordenadas del documento) del bitmap de la capa activa. */
const alphaAt = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const st = (window as any).__studio.useApp.getState();
      const l = st.doc.layers.find((x: any) => x.id === st.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      if (!bmp) return -1;
      return bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data[3];
    },
    [fx, fy],
  );

test.describe("pintura con parches", () => {
  test("pintar, deshacer/rehacer y reconstruir versiones expulsadas de la caché", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setTool("brush");
      s.setOptions({ brushSize: 40, brushOpacity: 100 });
    });
    await stroke(page, 0.25);
    await stroke(page, 0.5);
    await stroke(page, 0.75);
    expect(await alphaAt(page, 0.5, 0.25)).toBeGreaterThan(200);
    expect(await alphaAt(page, 0.5, 0.75)).toBeGreaterThan(200);

    // Con una caché de 0 MB todas las versiones no fijadas se expulsan: deshacer debe reconstruirlas desde parches.
    await page.evaluate(() => (window as any).__perf.setBudgetMB(0));
    const undo = () => page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    const redo = () => page.evaluate(() => (window as any).__studio.useApp.getState().redo());
    await undo();
    expect(await alphaAt(page, 0.5, 0.75)).toBe(0);
    expect(await alphaAt(page, 0.5, 0.5)).toBeGreaterThan(200);
    await undo();
    expect(await alphaAt(page, 0.5, 0.5)).toBe(0);
    expect(await alphaAt(page, 0.5, 0.25)).toBeGreaterThan(200);
    await redo();
    await redo();
    expect(await alphaAt(page, 0.5, 0.75)).toBeGreaterThan(200);
    expect(await alphaAt(page, 0.5, 0.5)).toBeGreaterThan(200);
    expect(errors).toEqual([]);
  });

  test("lo pintado sobrevive a guardar y reabrir (PNG perezoso al guardar)", async ({ page }, testInfo) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setTool("brush");
      s.setOptions({ brushSize: 40, brushOpacity: 100 });
    });
    await stroke(page, 0.4);
    // El asset de pintura nace sin PNG...
    const lazy = await page.evaluate(() => {
      const st = (window as any).__studio.useApp.getState();
      const l = st.doc.layers.find((x: any) => x.kind === "raster");
      return st.doc.assets[l.assetId].src;
    });
    expect(lazy).toBe("");
    // ...y se genera al guardar el archivo.
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar" }).click()]);
    const path = testInfo.outputPath("pintura.estudio");
    await download.saveAs(path);
    await page.reload();
    await page.waitForFunction(() => !!(window as any).__studio);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(path);
    await expect.poll(async () => (await app(page)).layers).toBe(1);
    await page.evaluate(() => {
      const st = (window as any).__studio.useApp.getState();
      st.setActive(st.doc.layers[0].id);
    });
    await expect.poll(() => alphaAt(page, 0.5, 0.4)).toBeGreaterThan(200);
  });

  test("el autoguardado muestra su estado y avisa si falla", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    const status = page.getByTestId("save-status");
    await expect(status).toHaveText(/Guardado|Cambios sin guardar|Guardando/);
    await expect(status).toHaveText("Guardado", { timeout: 15_000 });
    // Simula almacenamiento lleno: IndexedDB rechaza escrituras.
    await page.evaluate(() => {
      const orig = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () {
        throw new DOMException("lleno", "QuotaExceededError");
      };
      (window as any).__restorePut = () => (IDBObjectStore.prototype.put = orig);
    });
    await page.evaluate(() => (window as any).__studio.useApp.getState().rename("Cambio"));
    await expect(status).toContainText("espacio de almacenamiento", { timeout: 20_000 });
    await expect(status.getByRole("button", { name: "Reintentar" })).toBeVisible();
    // Al recuperarse, Reintentar vuelve a "Guardado".
    await page.evaluate(() => (window as any).__restorePut());
    await status.getByRole("button", { name: "Reintentar" }).click();
    await expect(status).toHaveText("Guardado", { timeout: 15_000 });
  });
});
