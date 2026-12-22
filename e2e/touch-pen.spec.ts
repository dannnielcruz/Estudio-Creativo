import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

/** Lanza un evento de puntero sintético sobre el lienzo (Chromium de escritorio no tiene pantalla táctil). */
const fire = (page: Page, type: string, o: Record<string, unknown>) =>
  page.evaluate(
    ([t, init]) => {
      const vp = document.querySelector(".viewport")!;
      vp.dispatchEvent(new PointerEvent(t as string, { bubbles: true, cancelable: true, isPrimary: true, ...(init as object) }));
    },
    [type, o] as const,
  );
const view = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.wsUi[s.workspace].view;
  });

test("Tablet: pellizco de dos dedos hace zoom y desplaza", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const v0 = await view(page);
  const t = (id: number, x: number, y: number) => ({
    pointerId: id,
    pointerType: "touch",
    clientX: x,
    clientY: y,
    button: 0,
    buttons: 1,
    width: 20,
    height: 20,
  });
  await fire(page, "pointerdown", t(1, 600, 400));
  await fire(page, "pointerdown", t(2, 700, 400));
  await fire(page, "pointermove", t(2, 800, 400));
  const v1 = await view(page);
  expect(v1.zoom).toBeGreaterThan(v0.zoom * 1.8);
  expect(v1.fitted).toBe(false);
  await fire(page, "pointerup", t(2, 800, 400));
  await fire(page, "pointerup", t(1, 600, 400));
  expect(errors).toEqual([]);
});

test("Tablet: un dedo mueve la vista y el botón del S Pen también", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  const v0 = await view(page);
  const t = (x: number, y: number) => ({
    pointerId: 3,
    pointerType: "touch",
    clientX: x,
    clientY: y,
    button: 0,
    buttons: 1,
    width: 20,
    height: 20,
  });
  await fire(page, "pointerdown", t(600, 400));
  await fire(page, "pointermove", t(650, 430));
  await fire(page, "pointerup", t(650, 430));
  const v1 = await view(page);
  expect(v1.panX - v0.panX).toBeCloseTo(50, 0);
  expect(v1.panY - v0.panY).toBeCloseTo(30, 0);
  // Botón lateral del lápiz: mueve la vista en vez de usar la herramienta.
  await page.waitForTimeout(800);
  const p = (x: number, y: number, buttons: number) => ({
    pointerId: 4,
    pointerType: "pen",
    clientX: x,
    clientY: y,
    button: buttons ? 2 : -1,
    buttons,
    pressure: 0.5,
  });
  await fire(page, "pointerdown", { ...p(600, 400, 2), button: 2 });
  await fire(page, "pointermove", p(640, 420, 2));
  await fire(page, "pointerup", p(640, 420, 0));
  const v2 = await view(page);
  expect(v2.panX - v1.panX).toBeCloseTo(40, 0);
});

test("Tablet: rechazo de palma mientras el lápiz está cerca", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  const v0 = await view(page);
  await fire(page, "pointermove", { pointerId: 5, pointerType: "pen", clientX: 500, clientY: 300, button: -1, buttons: 0, pressure: 0 });
  const palm = (x: number, y: number) => ({
    pointerId: 6,
    pointerType: "touch",
    clientX: x,
    clientY: y,
    button: 0,
    buttons: 1,
    width: 20,
    height: 20,
  });
  await fire(page, "pointerdown", palm(600, 400));
  await fire(page, "pointermove", palm(700, 450));
  await fire(page, "pointerup", palm(700, 450));
  expect(await view(page)).toEqual(v0);
});
