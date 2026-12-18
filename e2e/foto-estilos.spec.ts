import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** Color visible en el lienzo principal en un punto del documento. */
const seenDoc = async (page: Page, dx: number, dy: number) => {
  await frames(page);
  await page.waitForTimeout(40);
  return page.evaluate(
    ([dx, dy]) => {
      const s = (window as any).__studio.useApp.getState();
      const c = document.querySelector("canvas")!;
      return Array.from(
        c.getContext("2d")!.getImageData(Math.floor((c.width * dx) / s.doc.width), Math.floor((c.height * dy) / s.doc.height), 1, 1).data,
      ) as number[];
    },
    [dx, dy],
  );
};

test("estilos de capa: sombra, trazo y brillo se ven, se deshacen y se quitan", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  // Cuadrado rojo en el centro de una capa de pintura.
  const box = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    const W = s.doc.width,
      H = s.doc.height;
    const b = { x: Math.round(W * 0.4), y: Math.round(H * 0.4), w: Math.round(W * 0.2), h: Math.round(H * 0.2) };
    s.setSelection({ x: b.x, y: b.y, width: b.w, height: b.h });
    s.setColors({ fg: "#ff0000" });
    return b;
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const doc = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { w: s.doc.width, h: s.doc.height };
  });
  await page.mouse.click(r.x + (r.w * (box.x + box.w / 2)) / doc.w, r.y + (r.h * (box.y + box.h / 2)) / doc.h);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));

  const outside = [box.x + box.w + 8, box.y + box.h / 2] as const; // 8 px a la derecha del cuadrado
  const before = await seenDoc(page, ...outside);
  expect((await seenDoc(page, box.x + box.w / 2, box.y + box.h / 2))[1]).toBeLessThan(60);

  await page.getByRole("button", { name: "Estilos de capa" }).click();
  // Sombra
  await page.getByTestId("fx-shadow").check();
  await page.getByTestId("fx-shadow-blur").fill("0");
  await page.getByTestId("fx-shadow-opacity").fill("100");
  await page.getByTestId("fx-shadow-dx").fill("20");
  await page.getByTestId("fx-shadow-dy").fill("0");
  await expect.poll(async () => (await seenDoc(page, ...outside))[0]).toBeLessThan(before[0] - 40);
  expect((await app(page)).doc.layers.at(-1).fx.shadow.dx).toBe(20);

  // Trazo exterior blanco sobre la sombra
  await page.getByTestId("fx-stroke").check();
  await page.getByTestId("fx-stroke-width").fill("20");
  await expect.poll(async () => (await seenDoc(page, ...outside))[1]).toBeGreaterThan(200);

  // Trazo interior: el borde del propio cuadrado se vuelve blanco
  await page.getByTestId("fx-stroke-inside").click();
  const inner = [box.x + box.w - 6, box.y + box.h / 2] as const;
  await expect.poll(async () => (await seenDoc(page, ...inner))[1]).toBeGreaterThan(200);
  expect((await seenDoc(page, box.x + box.w / 2, box.y + box.h / 2))[1]).toBeLessThan(60); // el centro sigue rojo

  // Brillo
  await page.getByTestId("fx-glow").check();
  expect((await app(page)).doc.layers.at(-1).fx.glow.enabled).toBe(true);

  // Quitar estilos devuelve el aspecto original, y deshacer los recupera
  await page.getByTestId("fx-clear").click();
  await expect.poll(async () => (await seenDoc(page, ...outside))[0]).toBe(before[0]);
  expect((await app(page)).doc.layers.at(-1).fx).toBeUndefined();
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await app(page)).doc.layers.at(-1).fx?.glow?.enabled).toBe(true);
  expect(errors).toEqual([]);
});
