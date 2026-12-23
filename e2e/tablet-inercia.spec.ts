import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

const pan = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.panX as number);

async function swipe(cdp: CDPSession, x0: number, x1: number, y: number, release = true) {
  const send = (type: string, x: number) =>
    cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await send("touchStart", x0);
  for (let i = 1; i <= 8; i++) await send("touchMove", x0 + ((x1 - x0) * i) / 8);
  if (release) await send("touchEnd", x1);
}

async function open(page: Page) {
  await boot(page);
  await page.goto("/?tablet=1");
  await createFromHome(page, "Foto");
  return page.context().newCDPSession(page);
}

test("Tablet: la vista sigue con inercia al soltar y otro toque la detiene", async ({ page }) => {
  const cdp = await open(page);
  await page.waitForTimeout(500);
  const box = (await page.locator(".ws-photo canvas").first().boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  // Se mide antes de soltar: en una máquina lenta, leer después ya incluiría buena parte de la inercia.
  await swipe(cdp, x - 100, x + 100, y, false);
  const released = await pan(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => pan(page)).toBeGreaterThan(released + 30);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  const stopped = await pan(page);
  await page.waitForTimeout(250);
  expect(await pan(page)).toBe(stopped);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});

test("Tablet: el cajón sigue al dedo y decide al soltar", async ({ page }) => {
  const cdp = await open(page);
  const app = page.locator(".app");
  await page.getByTestId("handle-right").click();
  await expect(app).toHaveAttribute("data-drawer", "right");
  const panel = page.locator(".ws-body .sidepanel:not(.narrow)").first();
  await expect.poll(async () => Math.round((await panel.boundingBox())!.x + (await panel.boundingBox())!.width)).toBeLessThanOrEqual(1280);
  await page.waitForTimeout(700); // el resorte termina de asentarse
  const b = (await panel.boundingBox())!;
  const y = b.y + 12;
  await swipe(cdp, b.x + 20, b.x + 80, y, false);
  expect((await panel.boundingBox())!.x).toBeGreaterThan(b.x + 40);
  await page.waitForTimeout(200);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(app).toHaveAttribute("data-drawer", "right"); // poco recorrido y sin impulso: vuelve
  await expect.poll(async () => Math.round((await panel.boundingBox())!.x)).toBe(Math.round(b.x));
  await swipe(cdp, b.x + 20, b.x + b.width - 10, y);
  await expect(app).toHaveAttribute("data-drawer", "none");
  await expect(panel).not.toHaveAttribute("style", /transform/);
});

test("Tablet: la cápsula de avisos se descarta arrastrándola hacia abajo", async ({ page }) => {
  const cdp = await open(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().toast("Proyecto guardado"));
  const toast = page.locator(".toast:not([data-ghost])");
  await expect(toast).toBeVisible();
  await page.waitForTimeout(500);
  const b = (await toast.boundingBox())!;
  const x = b.x + b.width / 2;
  const send = (type: "touchStart" | "touchMove", y: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y }] });
  await send("touchStart", b.y + 10);
  for (let i = 1; i <= 6; i++) await send("touchMove", b.y + 10 + i * 12);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(toast).toHaveCount(0);
});

test("Tablet: deslizar desde el borde abre el cajón sin mover el lienzo de más", async ({ page }) => {
  const cdp = await open(page);
  await page.waitForTimeout(700);
  const before = await pan(page);
  await swipe(cdp, 1274, 1050, 300);
  await expect(page.locator(".app")).toHaveAttribute("data-drawer", "right");
  await page.waitForTimeout(500);
  expect(Math.abs((await pan(page)) - before)).toBeLessThan(60);
});
