import { expect, test, type Page } from "@playwright/test";
import { createFromHome } from "./helpers";
import { installTauriMock } from "./tauri-mock";

// La app instalada en la tablet: el selector de Android entrega direcciones content://, no rutas.
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const DOC_URI = "content://com.android.providers.downloads.documents/document/42";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");

test.use({ userAgent: ANDROID, viewport: { width: 1480, height: 924 }, hasTouch: true });

async function boot(page: Page) {
  await installTauriMock(page, []);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
}
const fs = <T>(page: Page, fn: string) => page.evaluate(`(() => { const fs = window.__fs; return ${fn}; })()`) as Promise<T>;
const sheet = async (page: Page, item: string) => {
  await page.getByTestId("menu-open").tap();
  await page.getByTestId("menu-sheet").getByRole("menuitem", { name: item, exact: true }).tap();
};

test("Tablet: Guardar escribe el proyecto en el archivo elegido y Abrir lo recupera", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await fs(page, `fs.saveQueue.push("${DOC_URI}")`);
  await sheet(page, "Guardar");
  await expect.poll(() => fs<number>(page, `fs.size("${DOC_URI}")`)).toBeGreaterThan(100);
  // Llega por trozos (nunca de golpe) y es un paquete zip entero.
  expect(await fs<number>(page, `fs.calls.filter((c) => c === "stage_chunk").length`)).toBeGreaterThan(0);
  expect(await fs<number[]>(page, `fs.read("${DOC_URI}").slice(0, 4)`)).toEqual([80, 75, 3, 4]);
  // El segundo Guardar no vuelve a preguntar.
  await sheet(page, "Guardar");
  await expect.poll(() => fs<number>(page, `fs.calls.filter((c) => c === "content_write").length`)).toBe(2);
  expect(await fs<number>(page, `fs.calls.filter((c) => c === "plugin:dialog|save").length`)).toBe(1);

  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await fs(page, `fs.openQueue.push("${DOC_URI}")`);
  await page.getByRole("button", { name: "Abrir", exact: true }).tap();
  await expect(page.locator(".app")).toHaveAttribute("data-workspace", "foto");
});

test("Tablet: si el guardado se corta no dice «guardado» y ofrece otro sitio", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await fs(page, `(fs.failWrite = true, fs.saveQueue.push("${DOC_URI}"))`);
  await sheet(page, "Guardar");
  await expect(page.getByText("El archivo anterior se conservó")).toBeVisible();
  await expect(page.getByText("Proyecto guardado")).toHaveCount(0);
});

test("Tablet: un guardado a medias se avisa al volver a abrir", async ({ page }) => {
  await boot(page);
  await page.evaluate(() => localStorage.setItem("estudio.escritura", "Cartel"));
  await page.reload();
  await expect(page.getByText("El último guardado de «Cartel» se interrumpió")).toBeVisible();
});

test("Tablet: Abrir una imagen crea el proyecto con su nombre", async ({ page }) => {
  await boot(page);
  const uri = "content://media/external/images/1000000033";
  await page.evaluate(([u, b]) => ((window as any).__fs.put(u, b), (window as any).__fs.names.set(u, "playa.png")), [
    uri,
    [...PNG],
  ] as const);
  await fs(page, `fs.openQueue.push("${uri}")`);
  await page.getByRole("button", { name: "Abrir", exact: true }).tap();
  await expect.poll(() => page.evaluate(() => (window as any).__studio.useApp.getState().doc?.name)).toBe("playa");
});

test("Tablet: no se ofrecen carpetas sincronizadas ni otras ventanas", async ({ page }) => {
  await boot(page);
  await page.getByTestId("home-cloud").tap();
  await expect(page.getByTestId("cloud-dialog")).toBeVisible();
  await expect(page.getByTestId("cloud-root")).toHaveCount(0);
  await expect(page.getByText("En este equipo")).toHaveCount(0);
  await expect(page.getByText("iCloud Drive: Apple")).toHaveCount(0);
  expect(await fs<number>(page, `fs.calls.filter((c) => c === "cloud_folders").length`)).toBe(0);
  await page.keyboard.press("Escape");
  await createFromHome(page, "Foto");
  await expect(page.getByTestId("save-as-button")).toBeVisible();
  await page.getByTestId("window-menu").tap();
  await expect(page.getByTestId("pen-pad")).toBeVisible();
  await expect(page.getByTestId("new-window-vector")).toHaveCount(0);
});

test("Tablet: exportar escribe el archivo entero con la misma ruta comprobada", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  const uri = "content://com.android.providers.downloads.documents/document/43";
  await fs(page, `fs.saveQueue.push("${uri}")`);
  await sheet(page, "Exportar · PNG (con transparencia)");
  await expect.poll(() => fs<number>(page, `fs.size("${uri}")`)).toBeGreaterThan(100);
  expect(await fs<number[]>(page, `fs.read("${uri}").slice(0, 4)`)).toEqual([137, 80, 78, 71]);
  expect(await fs<number>(page, `fs.calls.filter((c) => c === "plugin:fs|write_file").length`)).toBe(0);
});

test("Tablet: un archivo de 0 bytes se explica al abrirlo", async ({ page }) => {
  await boot(page);
  const uri = "content://com.android.providers.downloads.documents/document/44";
  await page.evaluate((u) => ((window as any).__fs.put(u, []), (window as any).__fs.names.set(u, "Cartel.estudio")), uri);
  await fs(page, `fs.openQueue.push("${uri}")`);
  await page.getByRole("button", { name: "Abrir", exact: true }).tap();
  await expect(page.getByText("Este archivo está vacío (0 bytes)")).toBeVisible();
});
