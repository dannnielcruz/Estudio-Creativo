import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Micrófono de mentira de Chromium: un tono continuo, sin preguntar permiso.
test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

const voice = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    const tracks = d.timeline.tracks.filter((t: any) => t.kind === "audio" && t.voice);
    const clips = tracks.flatMap((t: any) => t.clips);
    return { tracks: tracks.length, clips, media: clips.map((c: any) => d.timeline.media[c.mediaId]) };
  });

async function record(page: Page, ms: number) {
  await page.getByTestId("record-voice").click();
  await page.getByTestId("record-countdown").uncheck();
  await page.getByTestId("record-start").click();
  await expect(page.getByTestId("record-stop")).toBeVisible();
  await page.waitForTimeout(ms);
  await page.getByTestId("record-stop").click();
  await expect(page.getByTestId("record-card")).toHaveCount(0);
}

test("graba la voz, la deja en una pista de voz como WAV y se puede deshacer y guardar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  await record(page, 1500);
  const first = await voice(page);
  expect(first.tracks).toBe(1);
  expect(first.clips).toHaveLength(1);
  expect(first.media[0].mime).toBe("audio/wav");
  expect(first.media[0].duration).toBeGreaterThan(1);
  expect(first.media[0].duration).toBeLessThan(4);

  // La segunda toma en el mismo sitio va a otra pista de voz, sin pisar la primera.
  await page.evaluate(() => (window as any).__studio.useApp.getState().toast(""));
  await page.keyboard.press("Home");
  await record(page, 700);
  const second = await voice(page);
  expect(second.clips).toHaveLength(2);
  expect(second.tracks).toBe(2);

  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await voice(page)).clips).toHaveLength(1);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar", exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.estudio$/);
  expect(errors).toEqual([]);
});

test("cancelar no añade nada y sin permiso explica cómo darlo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  await page.getByTestId("record-voice").click();
  await page.getByTestId("record-start").click();
  await expect(page.getByTestId("record-count")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("record-card")).toHaveCount(0);
  expect((await voice(page)).clips).toHaveLength(0);

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.getByTestId("record-voice").click();
  await page.getByTestId("record-start").click();
  await expect(page.getByTestId("record-error")).toContainText("No hay permiso para usar el micrófono");
  await page.getByTestId("record-cancel").click();
  expect(errors).toEqual([]);
});
