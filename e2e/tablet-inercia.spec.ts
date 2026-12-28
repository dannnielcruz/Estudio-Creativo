import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

const pan = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.panX as number);

/**
 * Desliza con marcas de tiempo fijas (un toque cada 16 ms). Sin ellas, la velocidad dependía de lo que tardara la
 * máquina entre una orden y la siguiente: con más de 80 ms entre el último movimiento y soltar, la app entiende
 * (bien) que el dedo se detuvo y no hay inercia, y la prueba fallaba de forma intermitente.
 */
async function swipe(cdp: CDPSession, x0: number, x1: number, y: number, release = true) {
  const t0 = Date.now() / 1000 - 0.2;
  const send = (type: string, x: number, ms: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      timestamp: t0 + ms / 1000,
    });
  await send("touchStart", x0, 0);
  for (let i = 1; i <= 8; i++) await send("touchMove", x0 + ((x1 - x0) * i) / 8, 16 * i);
  if (release) await send("touchEnd", x1, 136);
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
  // La posición «al soltar» se anota dentro de la página, antes de que la inercia mueva nada.
  await page.evaluate(() => {
    const w = window as any;
    const note = () => (w.__released = w.__studio.useApp.getState().wsUi.foto.view.panX);
    window.addEventListener("pointerup", note, { capture: true, once: true });
  });
  await swipe(cdp, x - 100, x + 100, y);
  const released = await page.evaluate(() => (window as any).__released as number);
  await expect.poll(() => pan(page)).toBeGreaterThan(released + 30);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  const stopped = await pan(page);
  await page.waitForTimeout(250);
  expect(await pan(page)).toBe(stopped);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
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
