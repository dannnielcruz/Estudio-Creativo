import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const addText = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const layer = D.newTextLayer({ x: 100, y: 100, text: "Hola", fontSize: 283 });
    st.commit("Texto", (d: any) => D.addLayer(d, layer, null));
    st.setActive(layer.id);
    st.setTool("text");
  }, DOC);

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const text = s.doc.layers.find((l: any) => l.kind === "text");
    return { size: text?.fontSize as number, steps: s.histIndex as number, brush: s.options.brushSize as number };
  });

/** Arrastra desde el centro de `selector` (el nombre del valor) `dx` píxeles a un lado. */
async function drag(page: Page, selector: string, dx: number) {
  const b = (await page.locator(selector).first().boundingBox())!;
  const x = b.x + 12,
    y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 10 });
  await page.mouse.up();
}

test.describe("Valores numéricos: borrar, escribir y arrastrar", () => {
  test("el tamaño del texto se borra entero, se escribe y se arrastra, con un solo paso de deshacer", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addText(page);
    const field = page.getByTestId("opt-font-size");
    const before = (await state(page)).steps;

    await field.click();
    await field.press("Control+a");
    await field.press("Backspace");
    await expect(field).toHaveValue("");
    await field.pressSequentially("150");
    await expect(field).toHaveValue("150");
    await field.press("Enter");
    expect(await state(page)).toMatchObject({ size: 150, steps: before + 1 });

    // Borrar y salir sin escribir deja el valor que había.
    await field.click();
    await field.press("Control+a");
    await field.press("Backspace");
    await field.press("Tab");
    await expect(field).toHaveValue("150");

    // Arrastrar sobre el nombre: un píxel de cada dos es una unidad, y todo el gesto es un paso.
    const label = '.optionsbar label:has([data-testid="opt-font-size"])';
    await expect(page.locator(label)).toHaveCSS("cursor", "ew-resize");
    await drag(page, label, 80);
    await expect(field).toHaveValue("190");
    expect(await state(page)).toMatchObject({ size: 190, steps: before + 2 });
    await expect(field).not.toBeFocused();
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await state(page)).size).toBe(150);
    expect(errors).toEqual([]);
  });

  test("también con los deslizadores de la barra y de los paneles", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.keyboard.press("b");
    const start = (await state(page)).brush;
    await drag(page, '.optionsbar label:has-text("Tamaño")', 60);
    expect((await state(page)).brush).toBe(start + 30);

    await addText(page);
    const before = (await state(page)).steps;
    const rot = 'label:has([data-testid="text-rot"])';
    await page.locator(rot).scrollIntoViewIfNeeded();
    await drag(page, rot, -40);
    await expect(page.getByTestId("text-rot")).toHaveValue("-20");
    expect((await state(page)).steps).toBe(before + 1);
    expect(errors).toEqual([]);
  });

  test("con el dedo: arrastrar de lado cambia el valor", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addText(page);
    const rot = page.locator('label:has([data-testid="text-rot"])').first();
    await rot.scrollIntoViewIfNeeded();
    const b = (await rot.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const x = b.x + 12,
      y = b.y + b.height / 2;
    const touch = (type: string, dx: number) =>
      cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y }] });
    await touch("touchStart", 0);
    for (let dx = 8; dx <= 64; dx += 8) await touch("touchMove", dx);
    await touch("touchEnd", 64);
    await expect(page.getByTestId("text-rot").first()).not.toHaveValue("0");
    expect(errors).toEqual([]);
    await context.close();
  });
});
