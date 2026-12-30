import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** La lista de fuentes prueba la que está bajo el puntero (o bajo el dedo, manteniendo pulsado) en todos los modos. */
async function open(page: Page, mode: string) {
  await page.setViewportSize({ width: 1480, height: 924 });
  const errors = await boot(page);
  await createFromHome(page, mode);
  return errors;
}
const doc = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__studio.useApp.getState().doc));
const option = (page: Page, name: string) => page.locator(`.font-pop [data-font="${name}"]`).first();
const pixels = (page: Page, sel: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((c: HTMLCanvasElement) => c.toDataURL());

test("Video: título probado en el fotograma; elegir lo aplica", async ({ page }) => {
  const errors = await open(page, "Video");
  await page.evaluate(async () => {
    const V: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    V.addTitle({ fontSize: 160 }, {}, "Requisitos");
  });
  await expect(page.getByTestId("title-font")).toBeVisible();
  // En el segundo 0 el título todavía está apareciendo.
  await page.evaluate(async () => {
    const V: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    await V.player.seek(1.5);
  });
  await page.waitForTimeout(500);
  const d0 = await doc(page),
    img0 = await pixels(page, '[data-testid="video-canvas"]');
  await page.getByTestId("title-font").click();
  await option(page, "Courier New").hover();
  await expect.poll(() => pixels(page, '[data-testid="video-canvas"]')).not.toBe(img0);
  expect(await doc(page)).toBe(d0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".font-pop")).toHaveCount(0);
  await page.getByTestId("title-font").click();
  await option(page, "Courier New").click();
  expect(await doc(page)).toContain("Courier New");
  expect(errors).toEqual([]);
});

test("UI/Web: la fuente del nodo se prueba sin cambiar el documento", async ({ page }) => {
  const errors = await open(page, "UI / Web");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
    const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
    let made = "";
    A.commitUi("Texto", (ui: any) => {
      const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 400, h: 300, name: "Pantalla" });
      const n = D.newUiNode("text", {
        text: "Hola mundo",
        x: 40,
        y: 40,
        w: 300,
        fontSize: 40,
        sizeW: "hug",
        sizeH: "hug",
        fill: "#111111",
      });
      made = n.id;
      return D.addNode(s.ui, n, s.id);
    });
    U.useUi.getState().setSel([made]);
    U.useUi.getState().fit();
  }, DOC);
  const canvas = page.locator('[data-testid="ui-canvas"]');
  const d0 = await doc(page);
  await page.getByTestId("ui-font").click();
  await option(page, "Georgia").hover();
  await expect(canvas.locator('text[font-family*="Georgia"], tspan[font-family*="Georgia"], [style*="Georgia"]').first()).toBeAttached();
  expect(await doc(page)).toBe(d0);
  await page.mouse.move(2, 2);
  await expect(canvas.locator('text[font-family*="Georgia"], tspan[font-family*="Georgia"], [style*="Georgia"]')).toHaveCount(0);
  await option(page, "Georgia").click();
  expect(await doc(page)).toContain("Georgia");
  expect(errors).toEqual([]);
});

test("UI/Web escribiendo en el lienzo: se prueban solo las letras elegidas sin cerrar la escritura", async ({ page }) => {
  const errors = await open(page, "UI / Web");
  const made = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
    const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
    let made = "";
    A.commitUi("Texto", (ui: any) => {
      const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 400, h: 300, name: "Pantalla" });
      const n = D.newUiNode("text", {
        text: "Hola mundo",
        x: 40,
        y: 40,
        w: 300,
        fontSize: 40,
        sizeW: "hug",
        sizeH: "hug",
        fill: "#111111",
      });
      made = n.id;
      return D.addNode(s.ui, n, s.id);
    });
    U.useUi.getState().setSel([made]);
    U.useUi.getState().fit();
    U.useUi.getState().setEditing(made);
    return made;
  }, DOC);
  const editor = page.getByRole("textbox", { name: "Escribir sobre el lienzo" });
  await editor.evaluate((el: HTMLTextAreaElement) => {
    el.setSelectionRange(0, 4);
    document.dispatchEvent(new Event("selectionchange"));
  });
  await page.locator(".viewport").getByTestId("style-font").click();
  await option(page, "Georgia").hover();
  await expect(page.getByTestId("ui-font-try")).toContainText("Hola mundo");
  await expect(editor).toBeFocused();
  await option(page, "Georgia").click();
  await expect(page.getByTestId("ui-font-try")).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.press("Control+Enter");
  const node = await page.evaluate((i) => (window as any).__studio.useApp.getState().doc.ui.nodes[i], made);
  expect(node.runs).toMatchObject([{ start: 0, end: 4 }]);
  expect(node.runs[0].fontFamily).toContain("Georgia");
  expect(errors).toEqual([]);
});

test("Contenido: el estilo de párrafo se prueba en la página", async ({ page }) => {
  const errors = await open(page, "Contenido");
  await page.getByTestId("content-kind").click();
  await page.getByTestId("tab-documento").click();
  await page.getByTestId("styles-basic").click();
  await page.getByTestId("text-add").click();
  await page.getByTestId("style-row").nth(2).getByRole("button").first().click();
  await page.waitForTimeout(500);
  const stage = '[data-testid="book-frame"] canvas';
  const d0 = await doc(page),
    img0 = await pixels(page, stage);
  await page.locator(".book-style-edit .font-trigger").click();
  await option(page, "Courier New").hover();
  await expect.poll(() => pixels(page, stage)).not.toBe(img0);
  expect(await doc(page)).toBe(d0);
  await page.mouse.move(2, 2);
  await expect.poll(() => pixels(page, stage)).toBe(img0);
  expect(errors).toEqual([]);
});

test("barra de la selección: prueba y aplica solo a esas letras", async ({ page }) => {
  const errors = await open(page, "Foto");
  await page.keyboard.press("t");
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.6);
  await page.keyboard.type("Requisitos");
  await page.getByTestId("text-canvas-input").evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 4));
  await page.waitForTimeout(300);
  const d0 = await doc(page),
    img0 = await pixels(page, ".viewport canvas");
  await page.getByTestId("style-font").click();
  await option(page, "Courier New").hover();
  await expect.poll(() => pixels(page, ".viewport canvas")).not.toBe(img0);
  expect(await doc(page)).toBe(d0);
  await option(page, "Courier New").click();
  await expect(page.getByTestId("text-canvas-input")).toBeFocused();
  expect(await doc(page)).toContain('"runs":[{"start":0,"end":4');
  expect(errors).toEqual([]);
});

test.describe("tablet", () => {
  test.use({ hasTouch: true });
  test("S Pen al pasar por encima prueba; con el dedo, mantener pulsado prueba y soltar no elige", async ({ page }) => {
    const errors = await open(page, "Foto");
    await page.goto("/?tablet=1");
    await createFromHome(page, "Foto");
    await page.keyboard.press("t");
    const b = (await page.locator(".viewport canvas").first().boundingBox())!;
    await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.6);
    await page.keyboard.type("Requisitos");
    await page.getByTestId("opt-font").tap();
    const pop = page.locator(".font-pop");
    const d0 = await doc(page),
      img0 = await pixels(page, ".viewport canvas");
    const item = option(page, "Courier New");
    await item.dispatchEvent("pointerover", { pointerType: "pen", bubbles: true });
    await expect.poll(() => pixels(page, ".viewport canvas")).not.toBe(img0);
    await pop.dispatchEvent("pointerout", { pointerType: "pen", bubbles: true });
    await expect.poll(() => pixels(page, ".viewport canvas")).toBe(img0);

    const r = (await item.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string) =>
      cdp.send("Input.dispatchTouchEvent", {
        type: type as "touchStart",
        touchPoints: type === "touchEnd" ? [] : [{ x: r.x + 40, y: r.y + r.height / 2 }],
      });
    await touch("touchStart");
    await expect(pop).toHaveAttribute("data-holding", "true");
    await expect.poll(() => pixels(page, ".viewport canvas")).not.toBe(img0);
    await touch("touchEnd");
    // Sigue abierta, sin aplicar nada, y la prueba se mantiene hasta elegir o cerrar.
    await expect(pop).not.toHaveAttribute("data-holding", "true");
    await expect(pop).toBeVisible();
    expect(await doc(page)).toBe(d0);
    await item.tap();
    await expect(pop).toHaveCount(0);
    expect(await doc(page)).toContain("Courier New");
    expect(errors).toEqual([]);
  });
});
