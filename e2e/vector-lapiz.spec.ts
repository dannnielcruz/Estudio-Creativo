import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test("Vector: el lápiz convierte un trazo a mano en una curva con pocos nodos", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await page.keyboard.press("n");
  await expect(page.locator('[title^="Lápiz"]').first()).toBeVisible();
  const box = (await page.locator(".viewport").first().boundingBox())!;
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  await page.mouse.move(cx - 150, cy);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) {
    const t = (i / 60) * Math.PI;
    await page.mouse.move(cx - 150 + (i / 60) * 300, cy - Math.sin(t) * 100 + Math.sin(i * 3) * 0.6);
  }
  await page.mouse.up();
  const paths = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.filter((l: any) => l.kind === "path"));
  expect(paths).toHaveLength(1);
  const sp = paths[0].subpaths[0];
  expect(sp.closed).toBe(false);
  expect(sp.nodes.length).toBeGreaterThanOrEqual(2);
  expect(sp.nodes.length).toBeLessThan(12);
  // Es curva: alguna manija no es cero.
  expect(sp.nodes.some((n: any) => n.outX || n.outY || n.inX || n.inY)).toBe(true);
  // Deshacer lo quita.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect(
    await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.filter((l: any) => l.kind === "path").length),
  ).toBe(0);
  expect(errors).toEqual([]);
});
