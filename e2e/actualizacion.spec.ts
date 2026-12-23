import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, app, boot, createFromHome } from "./helpers";

// Lo que la app hace antes de instalar una actualización (en escritorio lo pide Rust; aquí se llama igual).
const prepare = (page: Page) => page.evaluate(() => (window as any).__update.prepareForUpdate());

test("antes de actualizar se guarda ya, y al volver se reabren las pestañas donde estaban", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  const first = (await app(page)).layers;
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await createFromHome(page, "Vector");
  await addRectLayer(page);
  await addRectLayer(page);
  const active = await app(page);
  expect(active.dirty).toBe(true); // el autoguardado todavía no habría corrido

  expect(await prepare(page)).toEqual({ status: "ok", paths: [] });
  expect((await app(page)).dirty).toBe(false);

  await page.reload();
  await expect.poll(async () => (await app(page)).layers).toBe(active.layers);
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
  const tabs = await page.evaluate(async () => (await import("/src/store.ts" as string)).tabList().length);
  expect(tabs).toBe(2);
  await page.evaluate(async () => {
    const s = await import("/src/store.ts" as string);
    await s.useApp.getState().switchTab(s.tabList().find((t: any) => t.id !== s.useApp.getState().doc.id).id);
  });
  expect((await app(page)).layers).toBe(first);

  // Solo se reabre una vez: un arranque normal se queda en Inicio.
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.waitForTimeout(500);
  expect((await app(page)).screen).toBe("home");
  expect(errors).toEqual([]);
});

test("espera a que termine el trazo antes de guardar", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await page.evaluate(async () => {
    const { paintState } = await import("/src/raster.ts" as string);
    paintState.active = true;
    (window as any).__prep = (window as any).__update.prepareForUpdate().then((r: any) => ((window as any).__done = r));
  });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).__done)).toBeUndefined();
  await page.evaluate(async () => {
    (await import("/src/raster.ts" as string)).paintState.active = false;
    await (window as any).__prep;
  });
  expect(await page.evaluate(() => (window as any).__done.status)).toBe("ok");
  expect((await app(page)).dirty).toBe(false);
});

test("con un trabajo en curso no guarda ni reinicia: avisa cuál es", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await page.evaluate(() => ((window as any).__end = (window as any).__update.beginTask("una exportación de video")));
  expect(await prepare(page)).toEqual({ status: "busy", detail: "una exportación de video" });
  await page.evaluate(() => (window as any).__end());
  expect((await prepare(page)).status).toBe("ok");
});

test("si no se puede guardar, contesta con el motivo y no anota nada para reabrir", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("lleno", "QuotaExceededError");
    };
  });
  expect(await prepare(page)).toEqual({ status: "error", detail: "No hay espacio de almacenamiento en este equipo." });
  expect(await page.evaluate(() => localStorage.getItem("estudio.actualizando"))).toBeNull();
});
