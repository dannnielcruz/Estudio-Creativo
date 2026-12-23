import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

const win = (page: Page) => page.getByTestId("color-window");
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { fg: s.fg as string, history: s.histLabels.length as number, layers: s.doc.layers as any[] };
  });

async function dragIn(page: Page, testid: string, from: [number, number], to: [number, number]) {
  const b = (await win(page).getByTestId(testid).boundingBox())!;
  await page.mouse.move(b.x + b.width * from[0], b.y + b.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * to[0], b.y + b.height * to[1], { steps: 12 });
  await page.mouse.up();
}

async function inside(page: Page) {
  const b = (await win(page).boundingBox())!;
  const v = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(v.width);
  expect(b.y + b.height).toBeLessThanOrEqual(v.height);
}

test("color principal: arrastrar, HEX, anterior, Esc y fijado", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await page.getByTestId("swatch-fg").click();
  await inside(page);
  await dragIn(page, "color-hue", [0, 0.5], [0.6, 0.5]);
  await dragIn(page, "color-area", [0.2, 0.8], [0.9, 0.1]);
  const dragged = (await state(page)).fg;
  expect(dragged).not.toBe("#111111");
  await win(page).getByTestId("color-hex").fill("#ff8800");
  await win(page).getByTestId("color-hex").press("Enter");
  await expect.poll(async () => (await state(page)).fg).toBe("#ff8800");
  await win(page).getByRole("button", { name: "RGB", exact: true }).click();
  await expect(win(page).getByLabel("G", { exact: true })).toHaveValue("136");
  await win(page).getByTestId("color-before").click();
  await expect.poll(async () => (await state(page)).fg).toBe("#111111");
  await page.keyboard.press("Escape");
  await expect(win(page)).toHaveCount(0);

  // Sin fijar, tocar el lienzo lo cierra; fijado, se queda mientras se pinta.
  await page.getByTestId("swatch-fg").click();
  await page.getByTestId("color-pin").click();
  const canvas = (await page.locator(".ws-photo canvas").first().boundingBox())!;
  await page.mouse.click(canvas.x + canvas.width - 40, canvas.y + canvas.height - 40);
  await expect(win(page)).toBeVisible();
  await page.getByTestId("color-pin").click();
  await page.mouse.click(canvas.x + canvas.width - 40, canvas.y + canvas.height - 40);
  await expect(win(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("un arrastre sobre una capa es un solo paso de deshacer, y el cuentagotas toma del lienzo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await page.evaluate(async () => {
    const st = (window as any).__studio.useApp.getState();
    const D: any = await import(/* @vite-ignore */ "/@id/@estudio/document");
    const layer = D.newShapeLayer({ x: 0, y: 0, width: st.doc.width, height: st.doc.height, shape: "rect", fill: "#2266cc" });
    st.commit("Forma", (d: any) => D.addLayer(d, layer, null));
    (window as any).__studio.useApp.getState().setActive(layer.id);
  });
  const before = (await state(page)).history;
  await page.getByRole("button", { name: "Relleno", exact: true }).click();
  await inside(page);
  await dragIn(page, "color-area", [0.1, 0.9], [0.8, 0.2]);
  await expect.poll(async () => (await state(page)).history).toBe(before + 1);
  await win(page).getByTestId("color-dropper-btn").click();
  const canvas = (await page.locator(".ws-photo canvas").first().boundingBox())!;
  const fill = (await state(page)).layers.at(-1)!.fill;
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect(page.getByTestId("color-dropper")).toHaveCount(0);
  await expect(win(page).getByTestId("color-hex")).toHaveValue(fill.toUpperCase());
  expect(errors).toEqual([]);
});

test("todos los modos usan el selector propio", async ({ page }) => {
  await boot(page);
  await createFromHome(page);
  for (const mode of ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"]) {
    await switchTo(page, mode);
    await expect(page.locator("input[type=color]")).toHaveCount(0);
  }
});

/** Nada de la app puede quedar corrido hacia un lado. */
const unscrolled = async (page: Page) =>
  expect(
    await page.evaluate(() =>
      [document.scrollingElement!, ...document.querySelectorAll(".app, .app .ws, .app .ws-body")].map((e) => e.scrollLeft).filter(Boolean),
    ),
  ).toEqual([]);

test("con teclado el foco entra en el área; con ratón no", async ({ page }) => {
  await boot(page);
  await createFromHome(page);
  await page.getByTestId("swatch-fg").click();
  await expect(win(page).getByTestId("color-area")).not.toBeFocused();
  await page.keyboard.press("Escape");
  await page.getByTestId("swatch-fg").focus();
  await page.keyboard.press("Enter");
  await expect(win(page).getByTestId("color-area")).toBeFocused();
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 1480, height: 924 }, hasTouch: true });
  test("cabe, no corta Capas y se puede reducir", async ({ page }) => {
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page);
    // Lo que espera fuera de la pantalla (los cajones) no puede arrastrar consigo la app.
    await page.evaluate(() => document.querySelector<HTMLElement>(".sidepanel button")!.focus());
    await unscrolled(page);
    await page.getByTestId("swatch-fg").tap();
    await unscrolled(page);
    await expect(win(page).getByTestId("color-area")).not.toBeFocused();
    await page.getByTestId("color-pin").tap();
    await unscrolled(page);
    await inside(page);
    const full = (await win(page).boundingBox())!.height;
    await page.getByTestId("color-compact").tap();
    await unscrolled(page);
    await inside(page);
    expect((await win(page).boundingBox())!.height).toBeLessThan(full);
    await page.getByTestId("color-close").tap();
    await unscrolled(page);
  });
});
