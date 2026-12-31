import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

// Pantalla y micrófono de mentira de Chromium, sin preguntar.
test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--auto-accept-this-tab-capture",
      "--auto-select-desktop-capture-source=Entire screen",
    ],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

const clips = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return d.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => ({ ...c, track: t.name, media: d.timeline.media[c.mediaId] })));
  });

async function open(page: Page) {
  await page.getByTestId("record-screen").click();
  await page.getByTestId("screenrec-countdown").uncheck();
  await page.getByTestId("screenrec-start").click();
  await expect(page.getByTestId("screenrec-time")).toBeVisible();
}

test("graba la pantalla con micrófono, sigue a la vista en otro modo y queda en la línea de tiempo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  await open(page);
  await expect(page.getByTestId("screenrec-what")).toContainText("pantalla, micrófono");
  // Para un tutorial hay que poder trabajar en otro modo mientras graba.
  await switchTo(page, "Foto");
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("screenrec-badge")).toBeVisible();
  await page.getByTestId("screenrec-stop").click();
  await expect(page.getByTestId("screenrec-badge")).toHaveCount(0, { timeout: 20000 });

  const [clip] = await clips(page);
  expect(clip.media.kind).toBe("video");
  expect(clip.media.hasAudio).toBe(true);
  expect(clip.media.duration).toBeGreaterThan(1);
  expect(clip.media.duration).toBeLessThan(6);
  expect(clip.media.width).toBeGreaterThan(100);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect(await clips(page)).toHaveLength(0);
  expect(errors).toEqual([]);
});

test("descartar no deja nada, sin permiso lo explica y solo la persona puede empezar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  await open(page);
  await page.getByTestId("screenrec-discard").click();
  await expect(page.getByTestId("screenrec-discard")).toHaveText("¿Seguro?");
  await page.getByTestId("screenrec-discard").click();
  await expect(page.getByTestId("screenrec-badge")).toHaveCount(0);
  expect(await clips(page)).toHaveLength(0);

  // Abrir el comando del buscador enseña la tarjeta, pero no empieza a grabar.
  await page.keyboard.press("Control+k");
  await page.keyboard.type("grabar pantalla");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("screenrec-card")).toBeVisible();
  await expect(page.getByTestId("screenrec-badge")).toHaveCount(0);

  await page.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.getByTestId("screenrec-start").click();
  await expect(page.getByTestId("screenrec-error")).toContainText("No se eligió nada");
  await page.getByTestId("screenrec-cancel").click();
  await expect(page.getByTestId("screenrec-card")).toHaveCount(0);
  expect(errors).toEqual([]);
});
