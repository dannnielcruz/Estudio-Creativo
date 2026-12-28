import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

async function enter(page: Page) {
  await boot(page);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await page.getByTestId("draw-enter").click();
  await expect(page.getByTestId("draw-bar")).toBeVisible();
  await page.getByTestId("draw-first-ok").click();
  await page.evaluate(() =>
    (window as any).__studio.useApp.getState().setOptions({ brushSize: 12, brushHardness: 100, brushPressure: false }),
  );
  await page.waitForTimeout(300);
}
const at = async (page: Page, fx: number, fy: number) => {
  const r = (await page.locator(".viewport .stage canvas").first().boundingBox())!;
  return { x: r.x + r.width * fx, y: r.y + r.height * fy };
};
const darkness = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ({ fx, fy }) => {
      const c = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!;
      const t = document.createElement("canvas");
      t.width = c.width;
      t.height = c.height;
      const x = t.getContext("2d")!;
      x.drawImage(c, 0, 0);
      return 255 - x.getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data[0];
    },
    { fx, fy },
  );
async function drag(page: Page, path: [number, number][], hold = 0) {
  const pts = await Promise.all(path.map(([x, y]) => at(page, x, y)));
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y, { steps: 6 });
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}

test("simetría en espejo: el trazo aparece a los dos lados", async ({ page }) => {
  await enter(page);
  await page.getByTestId("draw-assist").click();
  await page.getByTestId("draw-sym-vertical").click();
  // El menú de ayudas tapa parte del lienzo: se cierra antes de dibujar.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("draw-sym-vertical")).toBeHidden();
  await drag(page, [
    [0.2, 0.6],
    [0.35, 0.6],
  ]);
  expect(await darkness(page, 0.28, 0.6)).toBeGreaterThan(200);
  expect(await darkness(page, 0.72, 0.6)).toBeGreaterThan(200);
});

test("mantener quieto al final endereza la línea", async ({ page }) => {
  await enter(page);
  await drag(
    page,
    [
      [0.3, 0.5],
      [0.5, 0.53],
      [0.7, 0.5],
    ],
    900,
  );
  expect(await darkness(page, 0.5, 0.5)).toBeGreaterThan(200);
  expect(await darkness(page, 0.5, 0.525 + 0.004)).toBeLessThan(40);
});

test("perspectiva de un punto: el trazo sigue la línea hacia el punto de fuga", async ({ page }) => {
  await enter(page);
  await page.getByTestId("draw-assist").click();
  await page.getByTestId("draw-persp-one").click();
  await expect(page.getByTestId("draw-vp-0")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("draw-persp-one")).toBeHidden();
  // Desde abajo a la izquierda hacia el centro (punto de fuga), con pulso torcido.
  await drag(page, [
    [0.15, 0.85],
    [0.22, 0.78],
    [0.3, 0.76],
    [0.4, 0.68],
  ]);
  expect(await darkness(page, 0.3, 0.7)).toBeGreaterThan(200);
});
