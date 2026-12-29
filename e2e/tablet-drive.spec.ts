import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, app, createFromHome } from "./helpers";
import { installTauriMock, PROVIDERS, type MockAccount } from "./tauri-mock";

// Google Drive en la tablet, de punta a punta con Android y Google simulados: conectar, guardar, abrir,
// importar y quitar la cuenta. El inicio de sesión real (Play Services) solo se puede probar en la tablet.
test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 16; SM-X910) AppleWebKit/537.36 Chrome/140 Safari/537.36",
  viewport: { width: 1480, height: 924 },
  hasTouch: true,
});

// Lo que responde la app en Android (accounts.rs): solo Drive.
const ANDROID_PROVIDERS = PROVIDERS.map((p) => ({ ...p, configured: p.provider === "gdrive" }));
const PNG = [...Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64")];
const ACCOUNT = "gdrive:nuevo";

async function boot(page: Page, url = "/?tablet=1", accounts: MockAccount[] = []) {
  await installTauriMock(page, [], [], "", { providers: ANDROID_PROVIDERS, accounts });
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__studio);
}
const call = <T>(page: Page, expr: string) => page.evaluate(`(() => { const r = window.__remote; return ${expr}; })()`) as Promise<T>;
const sheet = async (page: Page, item: string) => {
  await page.getByTestId("menu-open").tap();
  await page.getByTestId("menu-sheet").getByRole("menuitem", { name: item, exact: true }).tap();
};

test("Tablet: conectar Google Drive, guardar, abrir, importar y quitar la cuenta", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);

  // Conectar: solo Google Drive, y se puede cancelar.
  await sheet(page, "Guardar en la nube…");
  await expect(page.getByTestId("connect-onedrive")).toHaveCount(0);
  await expect(page.getByTestId("connect-dropbox")).toHaveCount(0);
  await page.getByTestId("connect-gdrive").tap();
  await expect(page.getByTestId("connecting")).toContainText("ventana de Google");
  await page.getByTestId("connect-cancel").tap();
  await expect(page.getByTestId("account-item")).toHaveCount(0);
  await page.getByTestId("connect-gdrive").tap();
  await expect(page.getByTestId("connecting")).toBeVisible();
  await call(page, `r.complete("dani@example.com")`);
  await expect(page.getByTestId("remote-browser")).toBeVisible();
  await call(
    page,
    `r.seed("${ACCOUNT}", [{ id: "f1", name: "Proyectos", is_dir: true }, { id: "img1", name: "logo.png", bytes: ${JSON.stringify(PNG)} }])`,
  );

  // Guardar en Drive; «Guardar» reescribe el mismo archivo.
  await page.keyboard.press("Escape");
  await sheet(page, "Guardar en la nube…");
  await page.getByTestId("account-item").tap();
  await page.getByTestId("remote-dir").filter({ hasText: "Proyectos" }).tap();
  await page.getByTestId("cloud-name").fill("Cartel");
  await page.getByTestId("cloud-save").tap();
  await expect(page.getByTestId("cloud-dialog")).toBeHidden();
  const layers = (await app(page)).layers;
  await addRectLayer(page);
  await sheet(page, "Guardar");
  await expect.poll(() => call<number>(page, "r.writes.length")).toBe(2);
  expect(await call<string>(page, "r.writes[1].exp")).toBe("same");

  // Abrir desde Inicio.
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await page.getByTestId("home-cloud").tap();
  await page.getByTestId("account-item").tap();
  await page.getByTestId("remote-dir").filter({ hasText: "Proyectos" }).tap();
  await page.getByTestId("remote-file").filter({ hasText: "Cartel.estudio" }).tap();
  await expect(page.getByTestId("cloud-dialog")).toBeHidden();
  expect((await app(page)).layers).toBe(layers + 1);

  // Importar una imagen.
  await sheet(page, "Importar desde la nube…");
  await page.getByTestId("account-item").tap();
  await page.getByTestId("remote-file").filter({ hasText: "logo.png" }).tap();
  await expect(page.getByTestId("cloud-dialog")).toBeHidden();
  await expect.poll(async () => (await app(page)).layers).toBe(layers + 2);

  // Quitar la cuenta.
  await sheet(page, "Abrir desde la nube…");
  await page.getByTestId("account-item").tap();
  await page.getByTestId("account-disconnect").tap();
  await expect(page.getByTestId("account-item")).toHaveCount(0);
  await expect(page.getByTestId("connect-gdrive")).toBeVisible();
  expect(await call<string[]>(page, "r.calls")).toContain("account_disconnect");

  // El selector de Android sigue ahí, con o sin cuenta.
  await page.keyboard.press("Escape");
  await sheet(page, "Abrir archivo o imagen…");
  await expect.poll(() => page.evaluate(() => (window as any).__fs.calls.includes("plugin:dialog|open"))).toBe(true);
});

test("Tablet: OneDrive y Dropbox inician sesión en el navegador y quedan conectados", async ({ page }) => {
  await installTauriMock(page, [], [], "", { providers: PROVIDERS.map((p) => ({ ...p, configured: true })), accounts: [] });
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await sheet(page, "Guardar en la nube…");
  await expect(page.getByTestId("connect-onedrive")).toBeVisible();
  await page.getByTestId("connect-dropbox").tap();
  await expect(page.getByTestId("connecting")).toContainText("en el navegador");
  await call(page, `r.complete("dani@example.com")`);
  await expect(page.getByTestId("remote-browser")).toBeVisible();
});

test("Tablet en DeX (con ratón): el menú Nube está en la barra, sin tapar nada ni repetir «Guardar como»", async ({ page }) => {
  await boot(page, "/"); // sin forzar la interfaz de dedo
  await createFromHome(page, "Foto");
  await page.mouse.move(300, 300);
  await page.mouse.move(340, 320);
  await expect(page.locator(".app")).toHaveAttribute("data-dex", "true");
  await page.getByTestId("cloud-menu").click();
  await expect(page.getByTestId("cloud-open-item")).toBeVisible();
  await expect(page.getByTestId("save-as-item")).toHaveCount(0);
  // En la pantalla externa la barra no se sale de la ventana.
  const bar = page.locator("header.topbar");
  expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
