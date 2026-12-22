import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, createFromHome } from "./helpers";

/** Los atajos deben seguir vivos después de usar un deslizador, una casilla o un número y volver al lienzo. */
test.use({ viewport: { width: 1480, height: 924 }, hasTouch: true });

const start = async (page: Page, url = "/?tablet=1") => {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
};
const app = <T>(page: Page, fn: string) =>
  page.evaluate(`(() => { const s = window.__studio.useApp.getState(); return ${fn}; })()`) as Promise<T>;
/** Pone en la barra de opciones un control de ese tipo con el foco (como queda tras tocarlo). */
const focusField = (page: Page, type: string) =>
  page.evaluate((type) => {
    const el = document.createElement("input");
    el.type = type;
    el.id = "probe";
    document.querySelector(".ws")!.prepend(el);
    el.focus();
  }, type);

for (const url of ["/?tablet=1", "/"])
  test(`Ctrl+Z y las herramientas responden con el foco en un deslizador (${url})`, async ({ page }) => {
    await start(page, url);
    await addRectLayer(page);
    const layers = await app<number>(page, "s.doc.layers.length");
    await focusField(page, "range");
    await page.keyboard.press("Control+z");
    expect(await app<number>(page, "s.doc.layers.length")).toBe(layers - 1);
    await page.keyboard.press("Control+Shift+z");
    expect(await app<number>(page, "s.doc.layers.length")).toBe(layers);
    await page.keyboard.press("b");
    expect(await app<string>(page, "s.wsUi.foto.tool")).toBe("brush");
  });

test("Tocar el lienzo suelta el campo numérico y Ctrl+Z vuelve a deshacer", async ({ page }) => {
  await start(page);
  await addRectLayer(page);
  const layers = await app<number>(page, "s.doc.layers.length");
  await focusField(page, "number");
  await page.keyboard.press("Control+z"); // dentro del campo, Ctrl+Z es del campo
  expect(await app<number>(page, "s.doc.layers.length")).toBe(layers);
  const r = (await page.locator(".viewport").boundingBox())!;
  await page.mouse.click(r.x + 20, r.y + r.height - 60);
  await page.keyboard.press("Control+z");
  expect(await app<number>(page, "s.doc.layers.length")).toBe(layers - 1);
});

test("En Android, Ctrl+N y Ctrl+S los atiende la app (no hay menú nativo)", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
    hasTouch: true,
  });
  const page = await context.newPage();
  await start(page);
  const download = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  expect((await download).suggestedFilename()).toContain(".estudio");
  await page.keyboard.press("Control+n");
  expect(await app<string>(page, "s.screen")).toBe("home");
  await context.close();
});

test("Ctrl+Z de un teclado que no dice la letra o no dice la tecla física", async ({ page }) => {
  await start(page);
  await addRectLayer(page);
  const layers = await app<number>(page, "s.doc.layers.length");
  const cdp = await page.context().newCDPSession(page);
  const ctrlZ = async (key: string, code: string) => {
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 2, key, code });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key, code });
  };
  await ctrlZ("Unidentified", "KeyZ");
  await expect.poll(() => app<number>(page, "s.doc.layers.length")).toBe(layers - 1);
  await ctrlZ("y", "");
  await expect.poll(() => app<number>(page, "s.doc.layers.length")).toBe(layers);
});
