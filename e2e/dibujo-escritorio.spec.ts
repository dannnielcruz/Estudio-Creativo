import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1400, height: 900 } });

const painted = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const half = (from: number, to: number) => {
      let n = 0;
      for (let y = 0; y < c.height; y += 2)
        for (let x = from; x < to; x += 2) if (d[(y * c.width + x) * 4] < 120 && d[(y * c.width + x) * 4 + 3] > 200) n++;
      return n;
    };
    return { left: half(0, c.width / 2), right: half(c.width / 2, c.width) };
  });

async function stroke(page: Page) {
  const box = (await page.locator(".viewport .stage canvas").first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.6, { steps: 8 });
  await page.mouse.up();
}

test("escritorio: «Dibujar» funciona con ratón, sin reglas de la mano, y Mayús+D y Esc entran y salen", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("draw-enter").click();
  await expect(page.locator(".app")).toHaveAttribute("data-workspace", "dibujo");
  await expect(page.getByTestId("draw-first-hint")).toHaveCount(0);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#000000" }));
  await page.waitForTimeout(300);
  await stroke(page);
  await expect.poll(async () => (await painted(page)).left).toBeGreaterThan(20);
  await page.getByTestId("draw-hands").click();
  await expect(page.getByTestId("draw-fit")).toBeVisible();
  await expect(page.getByTestId("draw-pen-only")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator(".app")).toHaveAttribute("data-workspace", "foto");
  await page.keyboard.press("Shift+D");
  await expect(page.locator(".app")).toHaveAttribute("data-workspace", "dibujo");
});

test("escritorio: pinceles, simetría y guías desde el pincel de Foto, sin entrar al modo", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.keyboard.press("b");
  await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#000000" }));
  await page.getByTestId("photo-library").click();
  await page.getByTestId("draw-group-Tinta").click();
  await page.getByTestId("draw-preset-tinta").click();
  await page.getByTestId("photo-guides").click();
  await page.getByTestId("draw-sym-vertical").click();
  await expect(page.getByTestId("draw-shape-assist")).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("photo-pop-guides")).toHaveCount(0);
  await expect(page.getByTestId("photo-library")).toContainText("Tinta");
  await expect(page.getByTestId("brush-preset")).toHaveCount(0);
  await expect(page.locator(".draw-axis")).toHaveCount(1);
  await stroke(page);
  await expect.poll(async () => (await painted(page)).right).toBeGreaterThan(20);
});
