import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, app, boot, createFromHome } from "./helpers";
import { DROPBOX, ICLOUD, installTauriMock } from "./tauri-mock";

// Nube por carpeta (app de escritorio simulada): detectar carpetas, guardar y abrir, guardado en su sitio y
// detección de conflicto. La parte de Rust (atomicidad, rutas permitidas) la cubre `cargo test`.
const FILE = `${ICLOUD.path}/Proyectos/Cartel.estudio`;
const fs = (page: Page) => ({
  exists: (p: string) => page.evaluate((p) => (window as any).__fs.exists(p), p),
  size: (p: string) => page.evaluate((p) => (window as any).__fs.size(p), p),
  bytes: (p: string) => page.evaluate((p) => (window as any).__fs.read(p) as number[], p),
  put: (p: string, b: number[]) => page.evaluate(([p, b]) => (window as any).__fs.put(p, b), [p, b] as [string, number[]]),
  remove: (p: string) => page.evaluate((p) => (window as any).__fs.remove(p), p),
  queueSave: (p: string | null) => page.evaluate((p) => (window as any).__fs.saveQueue.push(p), p),
  calls: () => page.evaluate(() => (window as any).__fs.calls as string[]),
});
const toast = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().toasts.at(-1)?.text as string);

async function start(page: Page) {
  await installTauriMock(page, [ICLOUD, DROPBOX], [`${ICLOUD.path}/Proyectos`]);
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  return errors;
}

/** Nube → Guardar en la nube… → carpeta Proyectos → nombre → Guardar aquí. */
async function saveToCloud(page: Page, name = "Cartel") {
  await page.getByTestId("cloud-menu").hover();
  await page.getByTestId("cloud-save-item").click();
  await expect(page.getByTestId("cloud-dialog")).toBeVisible();
  await page.getByTestId("cloud-dir").filter({ hasText: "Proyectos" }).click();
  await page.getByTestId("cloud-name").fill(name);
  await page.getByTestId("cloud-save").click();
  await expect(page.getByTestId("cloud-dialog")).toBeHidden();
}
const clickSave = (page: Page) => page.locator("header.topbar").getByRole("button", { name: "Guardar", exact: true }).click();

test.describe("nube por carpeta", () => {
  test("detecta las carpetas, guarda en la nube y el proyecto aparece en Inicio", async ({ page }) => {
    const errors = await start(page);
    await addRectLayer(page);
    await page.getByTestId("cloud-menu").hover();
    await page.getByTestId("cloud-save-item").click();
    const roots = page.getByTestId("cloud-root");
    await expect(roots).toHaveText([/iCloud Drive/, /Dropbox/]);
    await page.getByTestId("cloud-dir").filter({ hasText: "Proyectos" }).click();
    await page.getByTestId("cloud-name").fill("Cartel");
    await expect(page.getByTestId("cloud-save")).toHaveText("Guardar aquí");
    await page.getByTestId("cloud-save").click();
    await expect(page.getByTestId("cloud-dialog")).toBeHidden();
    expect(await fs(page).exists(FILE)).toBe(true);
    expect((await fs(page).bytes(FILE)).slice(0, 2)).toEqual([0x50, 0x4b]); // "PK": paquete zip
    expect(await toast(page)).toBe("Proyecto guardado");

    await page.locator("button.brand").click(); // Inicio
    await expect(page.getByTestId("cloud-recent")).toHaveAttribute("data-name", "Cartel.estudio");
    expect(errors).toEqual([]);
  });

  test("Guardar reescribe el mismo archivo sin volver a preguntar", async ({ page }) => {
    await start(page);
    await saveToCloud(page);
    const before = await fs(page).size(FILE);
    await addRectLayer(page);
    await clickSave(page);
    await expect.poll(() => fs(page).size(FILE)).not.toBe(before);
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();
    expect(await toast(page)).toBe("Proyecto guardado");
  });

  test("abre un proyecto desde la nube y Guardar vuelve a escribir en él", async ({ page }) => {
    await start(page);
    await addRectLayer(page);
    const layers = (await app(page)).layers;
    await saveToCloud(page);
    await page.locator("button.brand").click();
    await page.getByTestId("home-cloud").click();
    await page.getByTestId("cloud-dir").filter({ hasText: "Proyectos" }).click();
    await page.getByTestId("cloud-file").filter({ hasText: "Cartel.estudio" }).click();
    await expect(page.getByTestId("cloud-dialog")).toBeHidden();
    const s = await app(page);
    expect(s.screen).toBe("editor");
    expect(s.layers).toBe(layers);
    const before = await fs(page).size(FILE);
    await addRectLayer(page);
    await clickSave(page);
    await expect.poll(() => fs(page).size(FILE)).not.toBe(before);
  });

  test("guardar sobre un nombre existente pide confirmar con «Reemplazar»", async ({ page }) => {
    await start(page);
    await saveToCloud(page);
    await page.getByTestId("cloud-menu").hover();
    await page.getByTestId("cloud-save-item").click();
    await page.getByTestId("cloud-dir").filter({ hasText: "Proyectos" }).click();
    await page.getByTestId("cloud-name").fill("Cartel");
    await expect(page.getByTestId("cloud-save")).toHaveText("Reemplazar");
    await page.getByTestId("cloud-name").fill("Otro");
    await expect(page.getByTestId("cloud-save")).toHaveText("Guardar aquí");
  });

  test("conflicto: si el archivo cambió por fuera no se pisa; se puede sobrescribir a propósito", async ({ page }) => {
    await start(page);
    await saveToCloud(page);
    const theirs = [1, 2, 3, 4];
    await fs(page).put(FILE, theirs); // otro equipo / el sincronizador
    await addRectLayer(page);
    await clickSave(page);
    await expect(page.getByTestId("conflict-dialog")).toBeVisible();
    expect(await fs(page).bytes(FILE)).toEqual(theirs); // intacto
    await page.getByTestId("conflict-overwrite").click();
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();
    await expect.poll(async () => (await fs(page).bytes(FILE)).slice(0, 2)).toEqual([0x50, 0x4b]);
  });

  test("conflicto: guardar mi versión como copia deja intacto el archivo ajeno", async ({ page }) => {
    await start(page);
    await saveToCloud(page);
    const theirs = [9, 9, 9];
    await fs(page).put(FILE, theirs);
    await addRectLayer(page);
    await clickSave(page);
    const copy = `${ICLOUD.path}/Proyectos/Cartel (copia en conflicto).estudio`;
    await fs(page).queueSave(copy);
    await page.getByTestId("conflict-copy").click();
    await expect.poll(() => fs(page).exists(copy)).toBe(true);
    expect(await fs(page).bytes(FILE)).toEqual(theirs);
    // Desde ahora el proyecto vive en la copia: Guardar la reescribe sin conflicto.
    const before = await fs(page).size(copy);
    await addRectLayer(page);
    await clickSave(page);
    await expect.poll(() => fs(page).size(copy)).not.toBe(before);
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();
  });

  test("conflicto: recargar descarta mis cambios y muestra la versión del disco", async ({ page }) => {
    await start(page);
    await saveToCloud(page);
    const v1 = await fs(page).bytes(FILE);
    const layersV1 = (await app(page)).layers;
    await addRectLayer(page);
    await clickSave(page); // v2 en disco
    await expect.poll(() => fs(page).size(FILE)).not.toBe(v1.length);
    await fs(page).put(FILE, v1); // un equipo viejo vuelve a subir la v1
    await addRectLayer(page);
    await clickSave(page);
    await expect(page.getByTestId("conflict-dialog")).toBeVisible();
    await page.getByTestId("conflict-reload").click();
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();
    await expect.poll(async () => (await app(page)).layers).toBe(layersV1);
  });

  test("al volver a la ventana avisa si el archivo cambió o desapareció", async ({ page }) => {
    await start(page);
    await saveToCloud(page);
    const v1 = await fs(page).bytes(FILE);
    await fs(page).put(FILE, v1.concat([0])); // cambia firma
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByTestId("disk-banner")).toContainText("cambió en el disco");
    await page.getByTestId("disk-dismiss").click();
    await expect(page.getByTestId("disk-banner")).toBeHidden();

    await fs(page).remove(FILE);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByTestId("disk-banner")).toContainText("ya no está");
    await addRectLayer(page);
    await clickSave(page);
    await expect(page.getByTestId("conflict-dialog")).toContainText("ya no existe");
    await page.getByTestId("conflict-overwrite").click(); // «Volver a crear el archivo»
    await expect.poll(() => fs(page).exists(FILE)).toBe(true);
  });

  test("sin carpetas de nube lo explica y no rompe", async ({ page }) => {
    await installTauriMock(page, []);
    await boot(page);
    await createFromHome(page, "Foto");
    await page.getByTestId("cloud-menu").hover();
    await page.getByTestId("cloud-open-item").click();
    await expect(page.getByTestId("cloud-none")).toContainText("No encontramos carpetas de nube");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("cloud-dialog")).toBeHidden();
  });

  test("en el navegador no hay menú de nube y Guardar sigue descargando", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await expect(page.getByTestId("cloud-menu")).toHaveCount(0);
    const [dl] = await Promise.all([page.waitForEvent("download"), clickSave(page)]);
    expect(dl.suggestedFilename()).toMatch(/\.estudio$/);
    expect(errors).toEqual([]);
  });
});
