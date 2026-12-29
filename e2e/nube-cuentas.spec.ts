import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, app, boot, createFromHome } from "./helpers";
import { ANA, installTauriMock, PROVIDERS, type MockAccount } from "./tauri-mock";

// Cuentas de nube por OAuth (Google Drive, OneDrive, Dropbox) con proveedores simulados dentro de Chromium:
// conectar/cancelar, explorar, guardar, abrir, importar, conflictos y sesión caducada.
// El flujo OAuth real (PKCE, servidor local, llavero, APIs) lo cubre `cargo test`.
const PNG = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15,
  0xc4, 0x89, 0, 0, 0, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xff, 0xff, 0x3f, 0, 5, 0xfe, 0x02, 0xfe, 0xa7, 0x35, 0x81,
  0x84, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
];
const remote = (page: Page) => ({
  seed: (acc: string, nodes: unknown[]) =>
    page.evaluate(([a, n]) => (window as any).__remote.seed(a, n), [acc, nodes] as [string, unknown[]]),
  complete: (name?: string) => page.evaluate((n) => (window as any).__remote.complete(n), name),
  expire: (acc: string) => page.evaluate((a) => (window as any).__remote.expire(a), acc),
  touch: (acc: string, id: string) => page.evaluate(([a, i]) => (window as any).__remote.touch(a, i), [acc, id]),
  drop: (acc: string, id: string) => page.evaluate(([a, i]) => (window as any).__remote.drop(a, i), [acc, id]),
  find: (acc: string, name: string) =>
    page.evaluate(([a, n]) => (window as any).__remote.find(a, n)?.id ?? null, [acc, name] as [string, string]),
  names: (acc: string) => page.evaluate((a) => (window as any).__remote.names(a) as string[], acc),
  writes: () =>
    page.evaluate(() => (window as any).__remote.writes as { name: string; exp: string; id: string | null; parent: string | null }[]),
});
const toast = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().toasts.at(-1)?.text as string);
const SEED = [{ id: "f1", name: "Proyectos", is_dir: true }];

async function start(page: Page, accounts: MockAccount[] = [ANA]) {
  await installTauriMock(page, [], [], "", { providers: PROVIDERS, accounts });
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await remote(page).seed(ANA.id, SEED);
  return errors;
}
const openDialog = async (page: Page, item: "cloud-open-item" | "cloud-save-item" | "cloud-import-item") => {
  await page.getByTestId("cloud-menu").click();
  await page.getByTestId(item).click();
  await expect(page.getByTestId("cloud-dialog")).toBeVisible();
};
const clickSave = (page: Page) => page.locator("header.topbar").getByRole("button", { name: "Guardar", exact: true }).click();

/** Nube → Guardar en la nube → cuenta → carpeta Proyectos → nombre → Guardar aquí. */
async function saveToAccount(page: Page, name = "Cartel") {
  await openDialog(page, "cloud-save-item");
  await page.getByTestId("account-item").first().click();
  await page.getByTestId("remote-dir").filter({ hasText: "Proyectos" }).click();
  await page.getByTestId("cloud-name").fill(name);
  await page.getByTestId("cloud-save").click();
  await expect(page.getByTestId("cloud-dialog")).toBeHidden();
}

test.describe("cuentas de nube (OAuth)", () => {
  test("conectar: espera el navegador, se puede cancelar, y la cuenta aparece lista para explorar", async ({ page }) => {
    const errors = await start(page, []);
    await openDialog(page, "cloud-open-item");
    // Falta registrar la app en Dropbox: el botón no se ofrece (no queda un botón muerto).
    await expect(page.getByTestId("connect-dropbox")).toHaveCount(0);
    await expect(page.getByTestId("connect-gdrive")).toBeEnabled();

    await page.getByTestId("connect-gdrive").click();
    await expect(page.getByTestId("connecting")).toContainText("Esperando el inicio de sesión");
    await page.getByTestId("connect-cancel").click();
    await expect(page.getByTestId("connecting")).toBeHidden();
    await expect(page.getByTestId("account-item")).toHaveCount(0);

    await page.getByTestId("connect-gdrive").click();
    await expect(page.getByTestId("connecting")).toBeVisible();
    await remote(page).complete("dani@example.com");
    await expect(page.getByTestId("account-item")).toHaveText([/dani@example\.com/]);
    await expect(page.getByTestId("remote-browser")).toBeVisible(); // la cuenta nueva se abre sola
    expect(errors).toEqual([]);
  });

  test("sin ningún servicio registrado, «Cuentas en línea» explica qué pasa", async ({ page }) => {
    await installTauriMock(page, [], [], "", { providers: PROVIDERS.map((p) => ({ ...p, configured: false })), accounts: [] });
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await openDialog(page, "cloud-open-item");
    await expect(page.getByTestId("accounts-unavailable")).toContainText("todavía no puede conectar Google Drive");
    await expect(page.getByTestId("connect-gdrive")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("guarda en la cuenta, Guardar reescribe el mismo archivo y la carpeta lo muestra", async ({ page }) => {
    const errors = await start(page);
    await addRectLayer(page);
    await saveToAccount(page);
    expect(await toast(page)).toBe("Proyecto guardado en Google Drive");
    const w = await remote(page).writes();
    expect(w[0]).toMatchObject({ name: "Cartel.estudio", exp: "absent", id: null, parent: "f1" });
    await addRectLayer(page);
    await clickSave(page);
    await expect.poll(async () => (await remote(page).writes()).length).toBe(2);
    const w2 = (await remote(page).writes())[1];
    expect(w2).toMatchObject({ exp: "same", name: "Cartel.estudio" });
    expect(w2.id).toBeTruthy();
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();
    expect(await remote(page).names(ANA.id)).toEqual(["Proyectos", "Cartel.estudio"]);
    expect(errors).toEqual([]);
  });

  test("abre desde la cuenta y Guardar vuelve a escribir en el mismo archivo", async ({ page }) => {
    await start(page);
    await addRectLayer(page);
    const layers = (await app(page)).layers;
    await saveToAccount(page);
    await page.locator("button.brand").click();
    await page.getByTestId("home-cloud").click();
    await page.getByTestId("account-item").first().click();
    await page.getByTestId("remote-dir").filter({ hasText: "Proyectos" }).click();
    await page.getByTestId("remote-file").filter({ hasText: "Cartel.estudio" }).click();
    await expect(page.getByTestId("cloud-dialog")).toBeHidden();
    const s = await app(page);
    expect(s.screen).toBe("editor");
    expect(s.layers).toBe(layers);
    await addRectLayer(page);
    await clickSave(page);
    await expect.poll(async () => (await remote(page).writes()).length).toBe(2);
    expect((await remote(page).writes())[1].exp).toBe("same");
  });

  test("nombre ya usado en la carpeta pide «Reemplazar»", async ({ page }) => {
    await start(page);
    await saveToAccount(page);
    await openDialog(page, "cloud-save-item");
    await page.getByTestId("account-item").first().click();
    await page.getByTestId("remote-dir").filter({ hasText: "Proyectos" }).click();
    await page.getByTestId("cloud-name").fill("Cartel");
    await expect(page.getByTestId("cloud-save")).toHaveText("Reemplazar");
    await page.getByTestId("cloud-save").click();
    await expect(page.getByTestId("cloud-dialog")).toBeHidden();
    const w = await remote(page).writes();
    expect(w.at(-1)).toMatchObject({ exp: "force" });
    expect(await remote(page).names(ANA.id)).toEqual(["Proyectos", "Cartel.estudio"]); // sigue siendo uno solo
  });

  test("conflicto en la nube: no se pisa; se puede guardar copia o sobrescribir a propósito", async ({ page }) => {
    await start(page);
    await saveToAccount(page);
    const id = (await remote(page).find(ANA.id, "Cartel.estudio"))!;
    await remote(page).touch(ANA.id, id); // otro equipo lo cambió
    await addRectLayer(page);
    await clickSave(page);
    await expect(page.getByTestId("conflict-dialog")).toContainText("cambió en la nube");
    expect((await remote(page).writes()).length).toBe(1); // nada se escribió

    await page.getByTestId("conflict-copy").click();
    await expect.poll(() => remote(page).names(ANA.id)).toContain("Cartel (copia en conflicto).estudio");
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();

    // Ahora el proyecto vive en la copia; tocarla y sobrescribir a propósito.
    const copyId = (await remote(page).find(ANA.id, "Cartel (copia en conflicto).estudio"))!;
    await remote(page).touch(ANA.id, copyId);
    await addRectLayer(page);
    await clickSave(page);
    await page.getByTestId("conflict-overwrite").click();
    await expect.poll(async () => (await remote(page).writes()).at(-1)?.exp).toBe("force");
    await expect(page.getByTestId("conflict-dialog")).toBeHidden();
  });

  test("aviso al volver a la ventana si el archivo de la nube cambió o desapareció", async ({ page }) => {
    await start(page);
    await saveToAccount(page);
    const id = (await remote(page).find(ANA.id, "Cartel.estudio"))!;
    await remote(page).touch(ANA.id, id);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByTestId("disk-banner")).toContainText("cambió en el disco");
    await page.getByTestId("disk-dismiss").click();
    await remote(page).drop(ANA.id, id);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByTestId("disk-banner")).toContainText("ya no está");
  });

  test("importa una imagen de la cuenta como capa del proyecto abierto", async ({ page }) => {
    await start(page);
    await remote(page).seed(ANA.id, [
      { id: "img1", name: "logo.png", parent: null, bytes: PNG },
      { id: "txt", name: "notas.txt", parent: null },
    ]);
    const before = (await app(page)).layers;
    await openDialog(page, "cloud-import-item");
    await expect(page.getByTestId("remote-file")).toHaveCount(2); // al importar se ven todos los archivos
    await page.getByTestId("remote-file").filter({ hasText: "logo.png" }).click();
    await expect(page.getByTestId("cloud-dialog")).toBeHidden();
    await expect.poll(async () => (await app(page)).layers).toBe(before + 1);
  });

  test("sesión caducada: lo explica y ofrece volver a conectar", async ({ page }) => {
    await start(page);
    await remote(page).expire(ANA.id);
    await openDialog(page, "cloud-open-item");
    await page.getByTestId("account-item").first().click();
    await expect(page.getByTestId("remote-list")).toContainText("caducó");
    await expect(page.getByTestId("account-reconnect")).toBeVisible();
    await page.getByTestId("account-reconnect").click();
    await remote(page).complete(ANA.name);
    await expect(page.getByTestId("remote-dir")).toHaveText([/Proyectos/]); // vuelve a listar sola
    await expect(page.getByTestId("account-item")).toHaveCount(1);
  });

  test("Guardar con la sesión caducada no pierde nada y, tras reconectar, guarda en el mismo archivo", async ({ page }) => {
    await start(page);
    await saveToAccount(page);
    await addRectLayer(page);
    const layers = (await app(page)).layers;
    await remote(page).expire(ANA.id);
    await clickSave(page);
    await expect.poll(() => toast(page)).toContain("Volver a conectar");
    expect((await app(page)).layers).toBe(layers);

    await openDialog(page, "cloud-open-item");
    await page.getByTestId("account-item").first().click();
    await page.getByTestId("account-reconnect").click();
    await remote(page).complete(ANA.name);
    await expect(page.getByTestId("remote-dir")).toBeVisible();
    await page.keyboard.press("Escape");
    await clickSave(page);
    await expect.poll(async () => (await remote(page).writes()).length).toBe(2);
    expect((await remote(page).writes())[1].exp).toBe("same");
  });

  test("desconectar quita la cuenta de la lista", async ({ page }) => {
    await start(page);
    await openDialog(page, "cloud-open-item");
    await page.getByTestId("account-item").first().click();
    await page.getByTestId("account-disconnect").click();
    await expect(page.getByTestId("account-item")).toHaveCount(0);
    await expect(page.getByTestId("cloud-none")).toBeVisible();
  });
});

test.describe("tipografías del sistema (app de escritorio)", () => {
  test("la lista de fuentes sale de Rust (system_fonts) y llega al selector de texto", async ({ page }) => {
    const errors = await start(page, []);
    await page.keyboard.press("t");
    const sel = page.locator(".font-select .font-trigger").first();
    await expect(sel).toBeVisible();
    await sel.click();
    await expect(page.locator('.font-pop [role="option"]', { hasText: "Ábaco Display" })).toHaveCount(1);
    await expect(page.locator('.font-pop [role="option"]', { hasText: "Zapfino Test Sans" })).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});
