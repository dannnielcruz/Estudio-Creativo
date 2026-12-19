import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const layers = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp.getState().doc.layers.map((l: any) => ({ x: l.x, y: l.y, w: l.width, h: l.height, shape: l.shape })),
  );

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, key?: string) {
  if (key) await page.keyboard.down(key);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
}

test("Foto: formas desde el centro con Alt o Ctrl/⌘", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const c = (await page.locator("canvas").first().boundingBox())!;
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  const zoom = await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.zoom);

  const shape = async (key?: string) => {
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("shape"));
    const before = (await layers(page)).length;
    await drag(page, mid, { x: mid.x + 100, y: mid.y + 60 }, key);
    return (await layers(page))[before];
  };
  const plain = await shape();
  expect(plain.w).toBeCloseTo(100 / zoom, -1);
  for (const key of ["Alt", "Control"]) {
    const l = await shape(key);
    // El punto donde empezó el arrastre queda en el centro de la forma: sale el doble de grande y desplazada media anchura.
    expect(Math.abs(l.w - 2 * plain.w)).toBeLessThan(4);
    expect(Math.abs(l.x - (plain.x - plain.w))).toBeLessThan(4);
    expect(Math.abs(l.y - (plain.y - plain.h))).toBeLessThan(4);
  }
  expect(errors).toEqual([]);
});

test("Foto: Alt + arrastrar duplica la capa y mueve la copia", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const c = (await page.locator("canvas").first().boundingBox())!;
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("shape"));
  await drag(page, mid, { x: mid.x + 120, y: mid.y + 80 });
  const before = await layers(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  const inside = { x: mid.x + 60, y: mid.y + 40 };
  await drag(page, inside, { x: inside.x + 90, y: inside.y }, "Alt");
  const after = await layers(page);
  expect(after.length).toBe(before.length + 1);
  const orig = after[before.length - 1],
    copy = after[before.length];
  expect(orig.x).toBe(before[before.length - 1].x);
  expect(copy.x).toBeGreaterThan(orig.x + 20);
  expect(copy.y).toBe(orig.y);
  // Sin Alt, arrastrar solo mueve (no duplica).
  await drag(page, { x: inside.x + 90, y: inside.y }, { x: inside.x + 120, y: inside.y });
  expect((await layers(page)).length).toBe(after.length);
  expect(errors).toEqual([]);
});

test("Foto: la marquesina se abre desde el centro con Alt durante el arrastre", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const c = (await page.locator("canvas").first().boundingBox())!;
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  const zoom = await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.zoom);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("marquee"));
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 40, mid.y + 30);
  await page.keyboard.down("Alt");
  await page.mouse.move(mid.x + 80, mid.y + 60);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const sel = await page.evaluate(() => (window as any).__studio.useApp.getState().selection);
  expect(Math.abs(sel.width - 160 / zoom)).toBeLessThan(4);
  expect(Math.abs(sel.height - 120 / zoom)).toBeLessThan(4);
  expect(errors).toEqual([]);
});

test("Vector: arrastrar una capa del panel la reordena; con Alt la duplica", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const c = (await page.locator("canvas, svg.vector-canvas, .viewport").first().boundingBox())!;
  const names = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => l.name));
  await page.evaluate(() => (window as any).__studio.useVector.getState().setShape?.("rect"));
  await page.keyboard.press("u");
  await drag(page, { x: c.x + 200, y: c.y + 200 }, { x: c.x + 260, y: c.y + 250 });
  await drag(page, { x: c.x + 320, y: c.y + 200 }, { x: c.x + 380, y: c.y + 250 });
  const first = await names();
  expect(first.length).toBe(2);
  const rows = page.getByTestId("vector-layers").locator("li");
  await rows.nth(0).dragTo(rows.nth(1));
  expect(await names()).toEqual([first[1], first[0]]);
  // Soltar con Alt: se envían los eventos de arrastre con el modificador (el navegador no siempre lo informa en un arrastre del sistema).
  await rows.nth(0).dispatchEvent("dragstart");
  await rows.nth(1).dispatchEvent("drop", { altKey: true });
  expect((await names()).length).toBe(3);
  expect(errors).toEqual([]);
});

test("Alt + rueda desplaza hacia los lados en Foto", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const c = (await page.locator("canvas").first().boundingBox())!;
  const view = () =>
    page.evaluate(() => {
      const v = (window as any).__studio.useApp.getState().wsUi.foto.view;
      return { x: v.panX, y: v.panY };
    });
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  const v0 = await view();
  await page.keyboard.down("Alt");
  await page.mouse.wheel(0, 120);
  await page.keyboard.up("Alt");
  await expect.poll(async () => (await view()).x).toBeLessThan(v0.x - 50);
  expect((await view()).y).toBe(v0.y);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await view()).y).toBeLessThan(v0.y - 50);
  expect(errors).toEqual([]);
});

test("Cada modo con lienzo tiene menú Vista con zoom que funciona", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const zoom = () => page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.zoom);
  const z0 = await zoom();
  await page.getByTestId("view-menu").click();
  await page.getByRole("menuitem", { name: "Acercar", exact: true }).click();
  await expect.poll(zoom).toBeGreaterThan(z0 * 1.2);
  await page.getByTestId("view-menu").click();
  await page.getByRole("menuitem", { name: "Tamaño real (100 %)" }).click();
  await expect.poll(zoom).toBe(1);
  await page.getByTestId("view-menu").click();
  await page.getByRole("menuitem", { name: "Ajustar a la pantalla" }).click();
  await expect.poll(zoom).toBeCloseTo(z0, 1);
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${mod}+=`);
  await expect.poll(zoom).toBeGreaterThan(z0 * 1.2);
  for (const ws of ["Vector", "Revelado", "UI / Web", "Video"]) {
    await page.locator("nav.switcher button.ws-tab", { hasText: ws }).click();
    await expect(page.getByTestId("view-menu")).toBeVisible();
  }
  expect(errors).toEqual([]);
});

for (const ws of ["Foto", "Vector"]) {
  test(`${ws}: los botones − y + de la barra inferior y Ctrl/⌘ + rueda hacen zoom progresivo`, async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, ws);
    const zoom = () =>
      page.evaluate(() => {
        const s = (window as any).__studio.useApp.getState();
        return s.wsUi[s.workspace].view.zoom as number;
      });
    const z0 = await zoom();
    await page.locator(".statusbar button", { hasText: "+" }).click();
    await expect.poll(zoom).toBeCloseTo(z0 * 1.25, 2);
    await page.locator(".statusbar button", { hasText: "−" }).click();
    await expect.poll(zoom).toBeCloseTo(z0, 2);
    // Una muesca de la rueda con Ctrl/⌘ cambia el zoom ~13 % (antes pasaba de 16 % a 42 %).
    const c = (await page.locator("canvas").first().boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.keyboard.down(process.platform === "darwin" ? "Meta" : "Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up(process.platform === "darwin" ? "Meta" : "Control");
    await expect.poll(zoom).toBeGreaterThan(z0 * 1.1);
    expect(await zoom()).toBeLessThan(z0 * 1.2);
    expect(errors).toEqual([]);
  });
}
