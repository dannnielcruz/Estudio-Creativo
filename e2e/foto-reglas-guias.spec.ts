import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: reglas, guías arrastrables, imán al mover y guardado de guías", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { w: s.doc.width, h: s.doc.height };
  });
  const to = async (x: number, y: number) => {
    const r = await page.evaluate(() => {
      const b = document.querySelector("canvas")!.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    });
    return { x: r.x + (r.w * x) / dims.w, y: r.y + (r.h * y) / dims.h };
  };

  // Una forma de 100 de ancho en x=100.
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("shape"));
  let a = await to(100, 100),
    b = await to(200, 180);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  const layerId = (await app(page)).activeLayerId as string;
  const layerX = async () => (await app(page)).doc.layers.find((l: any) => l.id === layerId).x as number;
  expect(await layerX()).toBe(100);

  // Mostrar reglas.
  await expect(page.getByTestId("ruler-v")).toHaveCount(0);
  await page.getByTestId("view-menu").click();
  await page.getByTestId("edit-rulers").click();
  await expect(page.getByTestId("ruler-v")).toBeVisible();
  await expect(page.getByTestId("ruler-h")).toBeVisible();

  // Arrastrar desde la regla izquierda crea una guía vertical en x=300.
  const rv = await page.getByTestId("ruler-v").boundingBox();
  const g = await to(300, 400);
  await page.mouse.move(rv!.x + 8, g.y);
  await page.mouse.down();
  await page.mouse.move(g.x, g.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => ((await app(page)).doc.guides ?? []).length).toBe(1);
  const guide = (await app(page)).doc.guides[0];
  expect(guide.axis).toBe("x");
  expect(Math.abs(guide.pos - 300)).toBeLessThan(4);

  // Mover la forma cerca de la guía: el borde derecho (x+100) se pega a la guía.
  a = await to(150, 140);
  const dx = (await to(guide.pos - 100 + 3 + 50, 140)).x - a.x;
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + dx, a.y, { steps: 6 });
  await page.mouse.up();
  expect(await layerX()).toBe(guide.pos - 100);

  // Arrastrar la guía fuera del lienzo la quita; deshacer la devuelve.
  const gp = await to(guide.pos, 500);
  await page.mouse.move(gp.x, gp.y);
  await page.mouse.down();
  await page.mouse.move(rv!.x + 4, gp.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => ((await app(page)).doc.guides ?? []).length).toBe(0);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => ((await app(page)).doc.guides ?? []).length).toBe(1);

  // Borrar todas desde el menú.
  await page.getByTestId("view-menu").click();
  await page.getByTestId("edit-clear-guides").click();
  await expect.poll(async () => ((await app(page)).doc.guides ?? []).length).toBe(0);

  // Cuadrícula: se muestra y hace de imán.
  await expect(page.getByTestId("photo-grid")).toHaveCount(0);
  await page.getByTestId("view-menu").click();
  await page.getByTestId("edit-grid").click();
  await expect(page.getByTestId("photo-grid")).toBeVisible();
  expect((await app(page)).gridSize).toBe(50);
  const c = await to(155, 140);
  const gx = (await to(155 + 4, 140)).x - c.x;
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + gx, c.y, { steps: 6 });
  await page.mouse.up();
  expect((await layerX()) % 50).toBe(0);
  await page.getByTestId("view-menu").click();
  await page.getByTestId("edit-grid").click();
  await expect(page.getByTestId("photo-grid")).toHaveCount(0);
  expect(errors).toEqual([]);
});
