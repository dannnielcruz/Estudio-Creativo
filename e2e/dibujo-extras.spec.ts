import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

test("video del proceso y transformar la capa desde el modo de dibujo", async ({ page }) => {
  await boot(page);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await page.getByTestId("draw-enter").click();
  await page.getByTestId("draw-first-ok").click();
  await page.getByTestId("draw-hands").click();
  await page.getByTestId("draw-record").click();
  await page.getByTestId("draw-hands").click();
  await page.waitForTimeout(300);
  const r = (await page.locator(".viewport .stage canvas").first().boundingBox())!;
  for (const y of [0.3, 0.5, 0.7]) {
    await page.mouse.move(r.x + r.width * 0.3, r.y + r.height * y);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * 0.7, r.y + r.height * y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
  }
  await page.getByTestId("draw-hands").click();
  await expect(page.getByTestId("draw-save-video")).toContainText("cuadros");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("draw-save-video").click()]);
  expect(download.suggestedFilename()).toMatch(/-proceso\.(mp4|webm)$/);
  await page.getByTestId("draw-hands").click();

  await page.getByTestId("draw-select").click();
  await page.getByTestId("draw-transform").click();
  await expect(page.getByTestId("draw-confirm")).toBeVisible();
  await page.getByTestId("draw-tf-apply").click();
  await expect(page.getByTestId("draw-confirm")).toBeHidden();
});
