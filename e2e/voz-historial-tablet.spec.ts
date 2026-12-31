import { expect, test } from "@playwright/test";
import { createFromHome } from "./helpers";
import { installTauriMock } from "./tauri-mock";

/* Tablet (vertical y horizontal): grabar voz, historial y PSD se alcanzan con el dedo. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
test.use({
  hasTouch: true,
  userAgent: ANDROID,
  permissions: ["microphone"],
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

for (const [name, size] of [
  ["vertical", { width: 924, height: 1452 }],
  ["horizontal", { width: 1480, height: 900 }],
] as const) {
  test(`${name}: graba voz y abre el historial y el PSD desde el menú`, async ({ page }) => {
    await page.setViewportSize(size);
    await installTauriMock(page, []);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Video");

    await page.getByTestId("record-voice").tap();
    await page.getByTestId("record-countdown").uncheck();
    await page.getByTestId("record-start").tap();
    await expect(page.getByTestId("record-stop")).toBeInViewport();
    await page.waitForTimeout(800);
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/voz-${name}.png` });
    await page.getByTestId("record-stop").tap();
    await expect(page.getByTestId("record-card")).toHaveCount(0);
    await expect(page.locator(".clip.audio")).toHaveCount(1);

    await page.getByTestId("menu-open").tap();
    await page.getByTestId("sheet-versions").tap();
    await expect(page.getByTestId("version-create")).toBeInViewport();
    await page.getByTestId("version-create").tap();
    await expect(page.getByTestId("version-restore").first()).toBeInViewport();
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/historial-${name}.png` });
    await page.getByRole("button", { name: "Cerrar", exact: true }).tap();

    await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("foto"));
    await page.getByTestId("menu-open").tap();
    await page.getByTestId("menu-sheet").getByTestId("export-psd").tap();
    await expect(page.getByTestId("psd-export")).toBeInViewport();
  });
}
