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
  await page.waitForTimeout(200); // el lienzo se ajusta al tamaño nuevo
}

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return {
      view: s.wsUi.dibujo.view,
      strokes: s.histLabels.filter((l: string) => l === "Pincel").length,
      hist: s.histLabels.length,
      index: s.histIndex,
    };
  });

/** Contactos simulados sobre el lienzo: [tipo, evento, id, x, y, tamaño, espera en ms]. */
type Step = [string, string, number, number, number, number?, number?];
const fire = (page: Page, steps: Step[]) =>
  page.evaluate(async (steps) => {
    Element.prototype.setPointerCapture = () => {};
    const stage = document.querySelector(".viewport .stage")!;
    const r = document.querySelector(".viewport")!.getBoundingClientRect();
    for (const [pointerType, type, pointerId, x, y, size = 12, wait = 0] of steps) {
      if (wait) await new Promise((res) => setTimeout(res, wait));
      const down = type !== "pointerup";
      stage.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerType,
          pointerId,
          clientX: r.x + r.width / 2 + x,
          clientY: r.y + r.height / 2 + y,
          width: size,
          height: size,
          button: type === "pointermove" ? -1 : 0,
          buttons: down ? 1 : 0,
          pressure: down ? 0.5 : 0,
        }),
      );
    }
  }, steps);

const pinch: Step[] = [
  ["touch", "pointerdown", 11, -80, 0],
  ["touch", "pointerdown", 12, 80, 0],
  ["touch", "pointermove", 11, -140, 0],
  ["touch", "pointermove", 12, 140, 0],
  ["touch", "pointerup", 11, -140, 0],
  ["touch", "pointerup", 12, 140, 0],
];

test("modo de dibujo: es un modo más, con capas a la vista y lienzo completo opcional", async ({ page }) => {
  await enter(page);
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Dibujo");
  await expect(page.getByTestId("draw-side")).toBeVisible();
  await expect(page.locator(".ws-dibujo .toolbar")).toHaveCount(0);
  await page.getByTestId("draw-full").tap();
  for (const sel of ["header.topbar", ".viewport .statusbar", ".mode-menus"]) await expect(page.locator(sel)).toBeHidden();
  await expect(page.getByTestId("draw-side")).toHaveCount(0);
  await expect
    .poll(async () => {
      const box = (await page.locator(".viewport").boundingBox())!;
      return [box.width, box.height];
    })
    .toEqual([1280, 800]);
  await page.getByTestId("draw-eraser").tap();
  await expect(page.getByTestId("draw-eraser")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("draw-eraser").tap(); // segundo toque: ajustes de la herramienta
  await expect(page.getByTestId("draw-pop-tool")).toContainText("Tamaño");
  await page.getByTestId("draw-layers").tap();
  await expect(page.getByTestId("draw-pop-layers")).toContainText("Capas");
  await page.getByTestId("draw-collapse").tap();
  await expect(page.getByTestId("draw-brush")).toBeHidden();
  await page.getByTestId("draw-full").tap();
  await expect(page.locator("header.topbar")).toBeVisible();
  await page.getByTestId("draw-exit").tap(); // vuelve a Foto, de donde se entró
  await expect(page.getByTestId("draw-bar")).toHaveCount(0);
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Foto");
});

test("modo de dibujo: la mano no dibuja, no mueve el lienzo ni deshace", async ({ page }) => {
  await enter(page);
  const before = await state(page);
  // Un dedo, una palma ancha y dos contactos de palma: nada.
  await fire(page, [
    ["touch", "pointerdown", 1, -100, 0],
    ["touch", "pointermove", 1, 60, 40],
    ["touch", "pointerup", 1, 60, 40],
    ["touch", "pointerdown", 2, 100, 100, 90],
    ["touch", "pointerdown", 3, 200, 120, 70],
    ["touch", "pointermove", 2, 40, 60, 90],
    ["touch", "pointermove", 3, 260, 180, 70],
    ["touch", "pointerup", 2, 40, 60, 90],
    ["touch", "pointerup", 3, 260, 180, 70],
  ]);
  expect(await state(page)).toEqual(before);
  // La mano apoyada antes del lápiz y quieta mientras se dibuja; el trazo lo hace solo el lápiz.
  await fire(page, [
    ["touch", "pointerdown", 4, 150, 150],
    ["pen", "pointerdown", 5, -100, -50],
    ["pen", "pointermove", 5, 0, -50],
    ["touch", "pointermove", 4, 300, 300],
    ["pen", "pointermove", 5, 100, -50],
    ["pen", "pointerup", 5, 100, -50],
  ]);
  const drawn = await state(page);
  expect(drawn.strokes).toBe(1);
  expect(drawn.view).toEqual(before.view);
  // Entre trazos (lápiz levantado) un pellizco no mueve nada ni dos dedos deshacen.
  await fire(page, pinch);
  await fire(page, [
    ["touch", "pointerdown", 13, -60, 0],
    ["touch", "pointerdown", 14, 60, 0],
    ["touch", "pointerup", 13, -60, 0],
    ["touch", "pointerup", 14, 60, 0],
  ]);
  expect(await state(page)).toEqual(drawn);
});

test("modo de dibujo: dos dedos hacen zoom sin lápiz cerca; «Solo lápiz» lo bloquea", async ({ page }) => {
  await enter(page);
  const z0 = (await state(page)).view.zoom;
  await fire(page, pinch);
  const z1 = (await state(page)).view.zoom;
  expect(z1).toBeGreaterThan(z0 * 1.4);
  await page.getByTestId("draw-hands").tap();
  await page.getByTestId("draw-pen-only").tap();
  await fire(page, pinch);
  expect((await state(page)).view.zoom).toBeCloseTo(z1, 5);
});

test("modo de dibujo: «Dibujar con el dedo» pinta con uno", async ({ page }) => {
  await enter(page);
  await page.getByTestId("draw-hands").tap();
  await page.getByTestId("draw-finger").tap();
  const before = await state(page);
  await fire(page, [
    ["touch", "pointerdown", 1, -100, 0],
    ["touch", "pointermove", 1, 80, 0],
    ["touch", "pointerup", 1, 80, 0],
  ]);
  expect((await state(page)).strokes).toBe(before.strokes + 1);
});

test("modo de dibujo: preajustes a la vista y el primer trazo con el panel abierto también pinta", async ({ page }) => {
  await enter(page);
  await expect(page.getByTestId("draw-first-hint")).toContainText("un toque con dos dedos deshace");
  await page.getByTestId("draw-first-ok").tap();
  await page.getByTestId("draw-settings").tap();
  await page.getByTestId("draw-preset-duro").tap();
  await expect(page.getByTestId("draw-preset-duro")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".tip.show")).toHaveCount(0);
  const before = await state(page);
  await fire(page, [
    ["pen", "pointerdown", 5, -100, -200],
    ["pen", "pointermove", 5, 100, -200],
    ["pen", "pointerup", 5, 100, -200],
  ]);
  await expect(page.getByTestId("draw-pop-tool")).toHaveCount(0);
  expect((await state(page)).strokes).toBe(before.strokes + 1);
});

test("modo de dibujo: los puntos agrupados del lápiz se pintan todos y la capa se puede recortar", async ({ page }) => {
  await enter(page);
  const alpha = await page.evaluate(async () => {
    Element.prototype.setPointerCapture = () => {};
    const stage = document.querySelector(".viewport .stage")!;
    const r = stage.getBoundingClientRect();
    const at = (x: number, y: number) => ({
      bubbles: true,
      composed: true,
      pointerType: "pen",
      pointerId: 5,
      clientX: r.x + r.width * x,
      clientY: r.y + r.height * y,
      buttons: 1,
      pressure: 0.8,
    });
    stage.dispatchEvent(new PointerEvent("pointerdown", { ...at(0.2, 0.5), button: 0 }));
    // Un solo evento que trae un rodeo: sin los puntos agrupados sería una línea recta.
    const grouped = [at(0.5, 0.2), at(0.8, 0.5)].map((p) => new PointerEvent("pointermove", p));
    stage.dispatchEvent(new PointerEvent("pointermove", { ...at(0.8, 0.5), coalescedEvents: grouped }));
    stage.dispatchEvent(new PointerEvent("pointerup", { ...at(0.8, 0.5), buttons: 0, button: 0 }));
    await new Promise((res) => setTimeout(res, 300));
    const st = (window as any).__studio.useApp.getState();
    const l = st.doc.layers.find((x: any) => x.id === st.activeLayerId);
    const bmp = (window as any).__studio.getBitmap(l.assetId);
    return bmp.getContext("2d").getImageData(Math.floor(bmp.width * 0.5), Math.floor(bmp.height * 0.2), 1, 1).data[3];
  });
  expect(alpha).toBeGreaterThan(0);
  await page.waitForTimeout(600); // recién usado el lápiz, los toques en la cápsula se toman por la mano
  await expect(page.getByTestId("layer-act-clip")).toBeDisabled(); // la capa de más abajo no tiene a qué recortarse
  await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  await page.getByTestId("layer-act-clip").tap();
  await expect(page.getByTestId("layer-act-clip")).toHaveAttribute("aria-pressed", "true");
});

test("modo de dibujo: el color abre el selector propio y cambia el color del pincel", async ({ page }) => {
  await enter(page);
  await page.getByTestId("draw-bar").getByRole("button", { name: "Color principal" }).click();
  const win = page.getByTestId("color-window");
  await expect(win).toBeVisible();
  await win.getByTestId("color-hex").fill("#12ab34");
  await win.getByTestId("color-hex").press("Enter");
  await expect.poll(() => page.evaluate(() => (window as any).__studio.useApp.getState().fg)).toBe("#12ab34");
});

test("modo de dibujo: con presión en la opacidad, apretar poco pinta translúcido, y se mide el retraso", async ({ page }) => {
  await enter(page);
  await page.evaluate(() =>
    (window as any).__studio.useApp.getState().setOptions({ brushPressure: false, brushPressureOpacity: true, brushHardness: 100 }),
  );
  const darkness = (y: number, pressure: number) =>
    page.evaluate(
      async ({ y, pressure }) => {
        Element.prototype.setPointerCapture = () => {};
        const stage = document.querySelector(".viewport .stage")!;
        const canvas = stage.querySelector("canvas")!;
        const r = canvas.getBoundingClientRect();
        const cy = r.top + r.height * y;
        const send = (type: string, x: number) =>
          stage.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerType: "pen",
              pointerId: 5,
              isPrimary: true,
              button: type === "pointermove" ? -1 : 0,
              buttons: type === "pointerup" ? 0 : 1,
              clientX: x,
              clientY: cy,
              pressure: type === "pointerup" ? 0 : pressure,
            }),
          );
        send("pointerdown", r.left + r.width * 0.3);
        for (let i = 1; i <= 10; i++) {
          await new Promise((res) => requestAnimationFrame(res));
          send("pointermove", r.left + r.width * (0.3 + i * 0.04));
        }
        send("pointerup", r.left + r.width * 0.7);
        await new Promise((res) => setTimeout(res, 300));
        const c = document.createElement("canvas");
        c.width = canvas.width;
        c.height = canvas.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(canvas, 0, 0);
        return 255 - ctx.getImageData(Math.round(canvas.width * 0.5), Math.round(canvas.height * y), 1, 1).data[0];
      },
      { y, pressure },
    );
  const soft = await darkness(0.3, 0.2);
  const hard = await darkness(0.7, 1);
  expect(soft).toBeGreaterThan(10);
  expect(hard).toBeGreaterThan(soft + 60);
  await page.getByTestId("draw-hands").click();
  await expect(page.getByTestId("draw-latency")).toContainText(" ms");
});
