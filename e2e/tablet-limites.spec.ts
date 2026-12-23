import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

const zoom = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.zoom as number);

async function open(page: Page) {
  await boot(page);
  await page.goto("/?tablet=1");
  await createFromHome(page, "Foto");
  await page.waitForTimeout(700);
}

test("Tablet: pellizcar pasado el máximo resiste y vuelve al soltar", async ({ page }) => {
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setView({ zoom: 24, fitted: false }));
  const send = (type: "touchStart" | "touchMove" | "touchEnd", d: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [
              { x: 640 - d, y: 400, id: 1 },
              { x: 640 + d, y: 400, id: 2 },
            ],
    });
  await send("touchStart", 40);
  for (let i = 1; i <= 8; i++) await send("touchMove", 40 + i * 25);
  expect(await zoom(page)).toBeGreaterThan(32);
  expect(await zoom(page)).toBeLessThan(48);
  await send("touchEnd", 0);
  await expect.poll(() => zoom(page)).toBeCloseTo(32, 1);
});

test("Una tarea larga muestra su avance en la cápsula y un error va por delante", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => (await import("/src/content/contentStore.ts" as string)).useContent.setState({ busy: "Exportando 2/4" }));
  const task = page.getByTestId("task-capsule");
  await expect(task).toContainText("Exportando 2/4");
  await page.evaluate(() => (window as any).__studio.useApp.getState().toast("No se pudo guardar", "error"));
  await expect(task).toHaveCount(0);
  await expect(page.locator(".toast.error")).toBeVisible();
});

test("Tablet en vertical: la barra de opciones de Foto avisa de que sigue", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1280 });
  await open(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("brush"));
  const bar = page.locator(".ws-photo .optionsbar");
  await expect(bar).toHaveAttribute("data-more", "right");
  await page.screenshot({ path: "test-results/barra-vertical.png" });
});
