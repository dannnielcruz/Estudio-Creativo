import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

const layers = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.doc.layers.map((l: any) => ({ id: l.id, name: l.name, mask: !!l.mask }));
  });

/** Un trazo de lápiz sobre el lienzo, de lado a lado, a la altura `y` (0..1). */
const stroke = (page: Page, y: number) =>
  page.evaluate(async (y) => {
    Element.prototype.setPointerCapture = () => {};
    const stage = document.querySelector(".viewport .stage")!;
    const r = stage.querySelector("canvas")!.getBoundingClientRect();
    const send = (type: string, x: number) =>
      stage.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: "pen",
          pointerId: 5,
          button: type === "pointermove" ? -1 : 0,
          buttons: type === "pointerup" ? 0 : 1,
          pressure: 0.8,
          clientX: r.left + r.width * x,
          clientY: r.top + r.height * y,
        }),
      );
    send("pointerdown", 0.2);
    send("pointermove", 0.8);
    send("pointerup", 0.8);
    await new Promise((res) => setTimeout(res, 300));
  }, y);

test("Dibujo es un modo de la barra y trabaja sobre el mismo proyecto", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await switchTo(page, "Dibujo");
  await expect(page.getByTestId("draw-bar")).toBeVisible();
  await expect(page.getByTestId("draw-side")).toBeVisible();
  await expect(page.getByTestId("draw-exit")).toHaveCount(0); // llegando por la pestaña no hay a dónde «salir»
  await stroke(page, 0.3);
  const drawn = await layers(page);
  expect(drawn.length).toBeGreaterThan(0);
  await switchTo(page, "Foto");
  await expect(page.getByTestId("draw-bar")).toHaveCount(0);
  expect(await layers(page)).toEqual(drawn);
  await page.keyboard.press("Control+Alt+0");
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Dibujo");
  expect(errors).toEqual([]);
});

test("panel de capas de Dibujo: máscara, renombrar, combinar, aplanar y deshacer", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Dibujo");
  await stroke(page, 0.3);
  const side = page.getByTestId("draw-side");
  await side.getByTitle("Nueva capa").click();
  await stroke(page, 0.7);
  await expect.poll(async () => (await layers(page)).length).toBe(2);
  const top = side.locator(".layers li").first();
  await top.locator(".lname").dblclick();
  await side.getByTestId("layer-rename").fill("Tinta");
  await side.getByTestId("layer-rename").press("Enter");
  await expect(top.locator(".lname")).toHaveText("Tinta");
  await side.getByTestId("layer-act-mask-reveal").click();
  await expect(side.getByTestId("layer-act-mask-paint")).toHaveAttribute("aria-pressed", "true");
  await side.getByTestId("layer-act-mask-apply").click();
  await expect.poll(async () => (await layers(page))[1].mask).toBe(false);

  /** Alfa del píxel del centro a esa altura en la capa activa. */
  const alpha = (y: number) =>
    page.evaluate((y) => {
      const studio = (window as any).__studio;
      const s = studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const bmp = studio.getBitmap(l.assetId);
      return bmp.getContext("2d").getImageData(Math.floor(bmp.width / 2), Math.floor(bmp.height * y), 1, 1).data[3];
    }, y);
  await side.getByTestId("layer-act-merge-down").click();
  await expect.poll(async () => (await layers(page)).length).toBe(1);
  expect(await alpha(0.3)).toBeGreaterThan(0);
  expect(await alpha(0.7)).toBeGreaterThan(0);
  await page.getByTestId("draw-undo").click();
  await expect.poll(async () => (await layers(page)).length).toBe(2);
  await side.getByTestId("layer-act-flatten").click();
  await expect.poll(async () => (await layers(page)).length).toBe(1);
  expect(await alpha(0.05)).toBe(255); // el fondo blanco queda dentro
  await side.getByTestId("layer-act-clear").click();
  await side.getByTestId("layer-act-fill").click();
  expect(await alpha(0.05)).toBe(255);

  // El panel se esconde y vuelve desde la cápsula.
  await page.getByTestId("draw-layers").click();
  await expect(side).toHaveCount(0);
  await page.getByTestId("draw-layers").click();
  await expect(side).toBeVisible();
  expect(errors).toEqual([]);
});
