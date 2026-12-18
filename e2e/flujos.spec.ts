import { expect, test } from "@playwright/test";
import { addRectLayer, app, boot, createFromHome, DOC, switchTo } from "./helpers";

test.describe("flujos principales", () => {
  test("crear proyecto desde Inicio", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.getByRole("heading", { name: /qué quieres crear/i })).toBeVisible();
    await createFromHome(page, "Foto");
    expect((await app(page)).screen).toBe("editor");
    expect(errors).toEqual([]);
  });

  test("cambiar de espacio conserva el estado del proyecto", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    for (const ws of ["Vector", "Revelado", "Video", "Motion", "UI / Web", "Marca", "Foto"]) {
      await switchTo(page, ws);
      await page.waitForTimeout(150);
      const s = await app(page);
      expect(s.layers, `capas tras cambiar a ${ws}`).toBe(1);
      expect(s.screen).toBe("editor");
    }
    expect(errors).toEqual([]);
  });

  test("deshacer/rehacer entre espacios", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    await switchTo(page, "Motion");
    expect((await app(page)).layers).toBe(1);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await app(page)).layers).toBe(0);
    await switchTo(page, "Vector");
    await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
    expect((await app(page)).layers).toBe(1);
    // También con el botón de la barra superior
    await page.getByRole("button", { name: /Deshacer/ }).click();
    expect((await app(page)).layers).toBe(0);
    await page.getByRole("button", { name: /Rehacer/ }).click();
    expect((await app(page)).layers).toBe(1);
  });

  test("guardar y reabrir (autoguardado local y archivo .estudio)", async ({ page }, testInfo) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    await page.locator(".doc-name").fill("Mi proyecto E2E");
    await page.locator(".doc-name").blur();
    // El autoguardado escribe en IndexedDB; esperamos a que se marque como guardado.
    await page.waitForFunction(() => !(window as any).__studio.useApp.getState().dirty, undefined, { timeout: 10_000 });
    // Reabrir tras recargar desde Recientes
    await page.reload();
    await page.waitForFunction(() => !!(window as any).__studio);
    await page.locator(".recent", { hasText: "Mi proyecto E2E" }).locator(".thumb").click();
    await expect.poll(async () => (await app(page)).layers).toBe(1);

    // Guardar a archivo y volver a abrirlo desde el selector
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar" }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.estudio$/);
    const path = testInfo.outputPath("proyecto.estudio");
    await download.saveAs(path);
    await page.reload();
    await page.waitForFunction(() => !!(window as any).__studio);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(path);
    await expect.poll(async () => (await app(page)).layers).toBe(1);
    expect((await app(page)).name).toBe("Mi proyecto E2E");
  });

  test("exportar PNG y JPG", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    for (const [label, ext] of [
      ["PNG", "png"],
      ["JPG", "jpg"],
    ]) {
      await page.getByRole("button", { name: "Exportar" }).click();
      const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".menu-pop button", { hasText: label }).click()]);
      expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
      expect((await (await import("node:fs/promises")).stat((await download.path())!)).size).toBeGreaterThan(100);
    }
  });

  test("abrir un archivo v1 antiguo migra al modelo común", async ({ page }) => {
    await boot(page);
    const mig = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const v1 = JSON.stringify({
        format: "estudio",
        version: 1,
        savedAt: 1,
        document: {
          id: "old",
          name: "Viejo",
          width: 640,
          height: 360,
          layers: [],
          artboards: [],
          assets: {},
          timeline: { fps: 30, duration: 10, tracks: [] },
          video: {
            fps: 24,
            media: {},
            tracks: [
              { id: "t1", kind: "video", clips: [{ id: "k1", kind: "title", name: "T", start: 0, duration: 2, title: { text: "Hola" } }] },
            ],
          },
          motion: { version: 1, activeId: "c", comps: [{ id: "c", name: "A", fps: 24, duration: 2, anims: {} }] },
        },
      });
      await (window as any).__studio.useApp.getState().openDocument(D.parseDocument(v1), "video");
      const d = (window as any).__studio.useApp.getState().doc;
      return {
        fps: d.timeline.fps,
        clips: d.timeline.tracks.flatMap((t: any) => t.clips).length,
        comp: d.timeline.activeComp,
        legacy: "video" in d || "motion" in d,
      };
    }, DOC);
    expect(mig).toEqual({ fps: 24, clips: 1, comp: "c", legacy: false });
  });
});
