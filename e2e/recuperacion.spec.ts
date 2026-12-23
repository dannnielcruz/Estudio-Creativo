import { expect, test } from "@playwright/test";
import { installTauriMock } from "./tauri-mock";
import { addRectLayer, app, boot, createFromHome, switchTo } from "./helpers";

const studio = (page: import("@playwright/test").Page, patch: Record<string, unknown>) =>
  page.evaluate((p) => (window as any).__studio.useApp.setState(p), patch);

test("usar el Cuentagotas en Foto y pasar a Vector no deja la app en blanco", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  // «Medir» y «Vista» existen en los dos modos con herramientas distintas.
  await page.keyboard.press("i");
  await expect(page.locator('.toolbar [data-family="measure"]')).toHaveAttribute("data-tool", "eyedropper");
  await switchTo(page, "Vector");
  await expect(page.locator('.toolbar [data-family="measure"]')).toHaveAttribute("data-tool", "ruler");
  await switchTo(page, "Foto");
  await expect(page.locator('.toolbar [data-family="measure"]')).toHaveAttribute("data-tool", "eyedropper");
  expect(errors).toEqual([]);
});

test("si un modo falla, sale un aviso, el proyecto sigue y se puede volver a intentar o reiniciar", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  const layers = (await app(page)).layers;

  await studio(page, { layerSel: null }); // provoca un fallo al dibujar el panel de Capas
  await expect(page.getByTestId("recovery-modo")).toBeVisible();
  await expect(page.locator("header.topbar")).toBeVisible();
  await studio(page, { layerSel: [] });
  await page.getByTestId("recovery-retry").click();
  await expect(page.locator(".ws-photo")).toBeVisible();
  expect((await app(page)).layers).toBe(layers);

  await studio(page, { layerSel: null });
  await page.getByTestId("recovery-restart").click();
  await expect(page.locator(".ws-photo")).toBeVisible();
  await expect.poll(async () => (await app(page)).layers).toBe(layers);
  const log = await page.evaluate(() => localStorage.getItem("estudio.errores.v1") ?? "");
  expect(log).toContain('"kind":"modo"');
});

test("si falla toda la interfaz, hay salida y el informe se puede guardar", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await studio(page, { toasts: null });
  await expect(page.getByTestId("recovery-app")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByTestId("recovery-report").click();
  expect((await download).suggestedFilename()).toBe("informe-estudio-creativo.txt");
  await studio(page, { toasts: [] });
  await page.getByTestId("recovery-retry").click();
  await expect(page.locator(".ws-photo")).toBeVisible();
});

test("tras varios fallos seguidos no reabre el proyecto solo", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => localStorage.setItem("estudio.recuperaciones", JSON.stringify([Date.now(), Date.now()])));
  await studio(page, { toasts: null });
  await page.getByTestId("recovery-restart").click();
  await expect(page.locator(".toast").filter({ hasText: "Recientes" })).toBeVisible();
  expect((await app(page)).screen).toBe("home");
});

test("si macOS cierra el proceso de la interfaz, al recargar reabre el proyecto autoguardado", async ({ page }) => {
  await installTauriMock(page, []);
  // Simula la respuesta de Rust (webcrash.rs): «esta ventana se recargó porque murió su proceso».
  await page.addInitScript(() => {
    const internals = (window as any).__TAURI_INTERNALS__;
    const invoke = internals.invoke;
    internals.invoke = (cmd: string, ...rest: unknown[]) => {
      if (cmd !== "take_web_crash") return invoke(cmd, ...rest);
      const died = sessionStorage.getItem("prueba.caida") === "1";
      sessionStorage.removeItem("prueba.caida");
      return Promise.resolve(died);
    };
  });
  await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  const layers = (await app(page)).layers;
  // El autoguardado corre solo a los 3 s sin cambios; la caída no da tiempo a nada más.
  await expect.poll(async () => (await app(page)).dirty, { timeout: 15_000 }).toBe(false);
  await page.evaluate(() => sessionStorage.setItem("prueba.caida", "1"));
  await page.reload();
  await expect(page.locator(".ws-photo")).toBeVisible();
  await expect.poll(async () => (await app(page)).layers).toBe(layers);
});
