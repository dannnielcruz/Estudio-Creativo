import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const st = <T>(page: Page, f: (s: any) => T) =>
  page.evaluate((src) => new Function("s", `return (${src})(s)`)((window as any).__studio.useApp.getState()), f.toString()) as Promise<T>;
const layer = (page: Page) =>
  st(page, (s) => {
    const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
    return (
      l && {
        text: l.text,
        font: l.fontFamily,
        size: l.fontSize,
        bold: l.bold,
        italic: l.italic,
        color: l.color,
        lh: l.lineHeight,
        runs: l.runs ?? null,
      }
    );
  });
const tool = (page: Page) => st(page, (s) => s.wsUi[s.workspace].tool);
const input = (page: Page) => page.getByTestId("text-canvas-input");

/** WebKit (Mac) no enfoca los botones al hacer clic; Chromium sí. Se imita para que la prueba cubra los dos. */
const webkitButtons = (page: Page) =>
  page.addInitScript(() =>
    document.addEventListener("mousedown", (e) => {
      if (!e.defaultPrevented && (e.target as Element).closest("button")) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }
    }),
  );

async function write(page: Page, press: (x: number, y: number) => Promise<void>) {
  await createFromHome(page, "Foto");
  await page.keyboard.press("t");
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  await press(b.x + b.width * 0.3, b.y + b.height * 0.4);
  await expect(input(page)).toBeFocused();
  await page.keyboard.type("Requisitos:");
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await press(b.x + b.width * 0.3 + 12, b.y + b.height * 0.4 + 6);
  await expect(input(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  return b;
}

async function pickFont(page: Page, trigger: string, name: string, press: "click" | "tap") {
  await page.getByTestId(trigger)[press]();
  await page.locator(`.font-pop [data-font="${name}"]`).first()[press]();
}

for (const engine of ["Chromium", "WebKit (imitado)"]) {
  test(`fuente, tamaño, negrita y cursiva del texto seleccionado sin salir de la escritura (${engine})`, async ({ page }) => {
    if (engine !== "Chromium") await webkitButtons(page);
    const errors = await boot(page);
    await write(page, (x, y) => page.mouse.click(x, y));
    await pickFont(page, "opt-font", "Georgia", "click");
    await expect(input(page)).toBeFocused();
    expect(await tool(page)).toBe("text");
    expect((await layer(page))!.font).toContain("Georgia");
    const bold = (await layer(page))!.bold;
    await page.getByTestId("opt-bold").click();
    await page.getByTestId("opt-italic").click();
    expect(await layer(page)).toMatchObject({ bold: !bold, italic: true });
    await page.getByTestId("opt-font-size").fill("90");
    await page.getByTestId("opt-font-size").press("Enter");
    expect((await layer(page))!.size).toBe(90);
    expect(await tool(page)).toBe("text");
    await expect(input(page)).toBeVisible();
    // Un clic fuera, con el foco en el número, cierra la escritura.
    await page
      .locator(".viewport")
      .first()
      .click({ position: { x: 8, y: 8 } });
    expect(errors).toEqual([]);
  });
}

test("solo las letras seleccionadas cambian de fuente; cada cambio se deshace", async ({ page }) => {
  const errors = await boot(page);
  await write(page, (x, y) => page.mouse.click(x, y));
  const before = (await layer(page))!.font;
  await input(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 3));
  await pickFont(page, "opt-font", "Georgia", "click");
  await expect(input(page)).toBeFocused();
  const l = (await layer(page))!;
  expect(l.font).toBe(before);
  expect(l.runs).toMatchObject([{ start: 0, end: 3 }]);
  await expect(page.getByTestId("opt-font")).toContainText("Georgia");
  await page.keyboard.press("Escape");
  await st(page, (s) => s.undo());
  expect((await layer(page))!.runs).toBeNull();
  expect((await layer(page))!.text).toBe("Requisitos:");
  expect(errors).toEqual([]);
});

test("los controles del panel (fuente, color, interlineado) no cierran la escritura", async ({ page }) => {
  await webkitButtons(page);
  const errors = await boot(page);
  await write(page, (x, y) => page.mouse.click(x, y));
  const panel = page.locator(".sidepanel");
  await pickFont(page, "text-font", "Georgia", "click");
  await expect(input(page)).toBeFocused();
  expect((await layer(page))!.font).toContain("Georgia");
  await panel.getByRole("button", { name: /^Color del texto/ }).click();
  await expect(page.getByTestId("color-window")).toBeVisible();
  const hex = page.getByTestId("color-hex");
  await hex.fill("#ff0000");
  await hex.press("Enter");
  expect((await layer(page))!.color.toLowerCase()).toBe("#ff0000");
  await expect(input(page)).toBeVisible();
  await page.getByTestId("text-lh").fill("2");
  await page.getByTestId("text-lh").press("Enter");
  expect((await layer(page))!.lh).toBe(2);
  await expect(input(page)).toBeVisible();
  expect(await tool(page)).toBe("text");
  expect(errors).toEqual([]);
});

test.describe("con el dedo en la tablet", () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 800 } });
  test("elegir fuente y negrita tocando no cierra la escritura", async ({ page }) => {
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    // El texto se crea como con el S Pen (un dedo solo mueve la vista); los controles se tocan con el dedo.
    await write(page, (x, y) => page.mouse.click(x, y));
    await pickFont(page, "opt-font", "Georgia", "tap");
    await expect(input(page)).toBeFocused();
    const bold = (await layer(page))!.bold;
    await page.getByTestId("opt-bold").tap();
    expect(await layer(page)).toMatchObject({ bold: !bold });
    expect((await layer(page))!.font).toContain("Georgia");
    await expect(input(page)).toBeFocused();
    expect(await tool(page)).toBe("text");
    expect(errors).toEqual([]);
  });
});

/** Huella del lienzo, para saber si lo pintado cambió. */
const painted = (page: Page) =>
  page
    .locator(".viewport canvas")
    .first()
    .evaluate((c: HTMLCanvasElement) => c.toDataURL());
const history = (page: Page) => st(page, (s) => `${s.histIndex}/${s.histLabels.length}`);

for (const mode of ["escribiendo", "con la capa elegida", "solo unas letras"] as const) {
  test(`al recorrer la lista, el texto muestra la fuente bajo el puntero sin aplicarla (${mode})`, async ({ page }) => {
    const errors = await boot(page);
    await write(page, (x, y) => page.mouse.click(x, y));
    if (mode === "con la capa elegida") {
      await page.keyboard.press("Escape");
      await page.keyboard.press("t");
    }
    if (mode === "solo unas letras") await input(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 3));
    const before = await layer(page);
    const doc0 = await st(page, (s) => JSON.stringify(s.doc.layers));
    const h0 = await history(page);
    await page.waitForTimeout(200);
    const img0 = await painted(page);
    await page.getByTestId("opt-font").click();
    await page.locator('.font-pop [data-font="Courier New"]').first().hover();
    await expect.poll(() => painted(page)).not.toBe(img0);
    expect(await st(page, (s) => JSON.stringify(s.doc.layers))).toBe(doc0);
    expect(await history(page)).toBe(h0);
    // Fuera de la lista vuelve la original; Esc también la quita.
    await page.mouse.move(5, 5);
    await expect.poll(() => painted(page)).toBe(img0);
    await page.locator('.font-pop [data-font="Georgia"]').first().hover();
    await page.locator(".font-trigger").first().click();
    await expect(page.locator(".font-pop")).toHaveCount(0);
    expect(await layer(page)).toEqual(before);
    expect(await st(page, (s) => JSON.stringify(s.doc.layers))).toBe(doc0);
    // Elegir sí la aplica.
    await pickFont(page, "opt-font", "Courier New", "click");
    const after = (await layer(page))!;
    if (mode === "solo unas letras") expect(after.runs).toMatchObject([{ start: 0, end: 3 }]);
    else expect(after.font).toContain("Courier New");
    expect(errors).toEqual([]);
  });
}
