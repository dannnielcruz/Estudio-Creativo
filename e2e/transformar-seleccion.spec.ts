import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

/** Punto del documento → punto de la pantalla. */
const at = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!;
      const r = c.getBoundingClientRect();
      return { x: r.left + (x * r.width) / c.width, y: r.top + (y * r.height) / c.height };
    },
    [x, y],
  );

/** ¿Se ve rojo en ese punto del documento? */
const red = (page: Page, x: number, y: number) =>
  page.evaluate(
    async ([x, y]) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const d = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!.getContext("2d")!.getImageData(x, y, 1, 1).data;
      return d[0] > 200 && d[1] < 60 && d[2] < 60;
    },
    [x, y],
  );

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
    return { x: l.x, y: l.y, w: l.width, h: l.height, asset: l.assetId, layers: s.doc.layers.length, selection: s.selection };
  });

const tool = (page: Page, id: string) => page.evaluate((id) => (window as any).__studio.useApp.getState().setTool(id), id);

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from),
    b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

/** Capa de pintura con un cuadrado rojo de 200 px en (100,100) y seleccionada su mitad izquierda. */
async function setup(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#ff0000" });
    s.setTool("marquee");
  });
  await drag(page, [100, 100], [300, 300]);
  await tool(page, "bucket");
  const p = await at(page, 200, 200);
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => red(page, 150, 200)).toBe(true);
  await tool(page, "marquee");
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  await drag(page, [80, 80], [200, 320]);
  await tool(page, "move");
  return errors;
}

test.describe("Transformar lo seleccionado", () => {
  test("Ctrl+T mueve solo lo elegido, y deshacer y rehacer devuelven píxeles y selección", async ({ page }) => {
    const errors = await setup(page);
    const before = await state(page);
    await page.keyboard.press("Control+t");
    await expect(page.getByTestId("transform-bar")).toContainText("Transformar selección");
    await drag(page, [150, 200], [550, 200]);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("free-transform")).toHaveCount(0);
    expect(await red(page, 150, 200)).toBe(false); // lo elegido ya no está donde estaba
    expect(await red(page, 250, 200)).toBe(true); // lo no elegido no se movió
    expect(await red(page, 550, 200)).toBe(true);
    const after = await state(page);
    expect(after.layers).toBe(before.layers);
    expect(after.selection.x).toBeGreaterThan(400); // la selección viaja con los píxeles

    await page.keyboard.press("Control+z");
    expect(await red(page, 150, 200)).toBe(true);
    expect(await red(page, 550, 200)).toBe(false);
    expect((await state(page)).selection).toEqual(before.selection);
    await page.keyboard.press("Control+Shift+z");
    expect(await red(page, 550, 200)).toBe(true);
    expect((await state(page)).selection).toEqual(after.selection);
    expect(errors).toEqual([]);
  });

  test("escalar y girar con las medidas; Esc deja todo como estaba", async ({ page }) => {
    const errors = await setup(page);
    const before = await state(page);
    await page.keyboard.press("Control+t");
    // La caja se ajusta a lo pintado dentro de la selección (100 × 200).
    await expect(page.getByTestId("tf-w")).toHaveValue("100");
    await expect(page.getByTestId("tf-h")).toHaveValue("200");
    await page.getByTestId("tf-rot").fill("90");
    await page.getByTestId("tf-rot").press("Tab");
    expect(await red(page, 60, 200)).toBe(true); // girado sobre su centro (150,200): ahora ocupa de 50 a 250
    expect(await red(page, 150, 120)).toBe(false);
    expect((await state(page)).asset).toBe(before.asset); // el documento no se toca hasta aplicar
    await page.getByTestId("tf-cancel").click();
    expect(await red(page, 60, 200)).toBe(false);
    expect(await red(page, 150, 120)).toBe(true);
    expect(await state(page)).toEqual(before);

    await page.keyboard.press("Control+t");
    await page.getByTestId("tf-w").fill("50");
    await page.getByTestId("tf-w").press("Tab");
    await page.getByTestId("tf-apply").click();
    expect(await red(page, 110, 200)).toBe(false);
    expect(await red(page, 150, 200)).toBe(true);
    expect(await red(page, 250, 200)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("arrastrar dentro de la selección con Mover; Ctrl+Z con el cuadro abierto retrocede el paso", async ({ page }) => {
    const errors = await setup(page);
    await drag(page, [150, 150], [150, 550]);
    await expect(page.getByTestId("free-transform")).toBeVisible();
    expect(await red(page, 150, 550)).toBe(true);
    await page.keyboard.press("Control+z");
    expect(await red(page, 150, 550)).toBe(false);
    expect(await red(page, 150, 150)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("free-transform")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("en Dibujo: el S Pen mueve lo seleccionado y la mano no hace nada", async ({ page }) => {
    const errors = await setup(page);
    await switchTo(page, "Dibujo");
    await tool(page, "move");
    await page.getByTestId("draw-select").click();
    await expect(page.getByTestId("draw-transform")).toHaveText("Transformar lo seleccionado");
    await page.getByTestId("draw-transform").click();
    await expect(page.getByTestId("free-transform")).toBeVisible();

    const pointer = async (pointerType: "pen" | "touch", from: [number, number], to: [number, number]) => {
      const a = await at(page, ...from),
        b = await at(page, ...to);
      await page.getByTestId("ft-body").evaluate(
        (el, { pointerType, a, b }) => {
          Element.prototype.setPointerCapture = () => {};
          const send = (type: string, p: { x: number; y: number }) =>
            el.dispatchEvent(
              new PointerEvent(type, {
                bubbles: true,
                pointerType,
                pointerId: pointerType === "pen" ? 5 : 9,
                button: type === "pointermove" ? -1 : 0,
                buttons: type === "pointerup" ? 0 : 1,
                pressure: 0.6,
                clientX: p.x,
                clientY: p.y,
              }),
            );
          send("pointerdown", a);
          send("pointermove", b);
          send("pointerup", b);
        },
        { pointerType, a, b },
      );
    };
    await pointer("touch", [150, 200], [150, 500]);
    expect(await red(page, 150, 500)).toBe(false);
    await pointer("pen", [150, 200], [550, 200]);
    expect(await red(page, 550, 200)).toBe(true);
    await page.getByTestId("draw-tf-apply").click();
    expect(await red(page, 550, 200)).toBe(true);
    expect(await red(page, 150, 200)).toBe(false);
    await page.getByTestId("draw-undo").click();
    expect(await red(page, 150, 200)).toBe(true);
    expect(errors).toEqual([]);
  });
});
