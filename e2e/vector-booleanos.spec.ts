import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Vector: la unión de dos elipses conserva curvas (pocos nodos con manijas)", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const mk = (x: number, y: number) =>
      D.newPathLayer({ x, y, subpaths: D.ellipsePath(240, 160), fill: "#6d5efc", stroke: null, strokeWidth: 0 });
    const a = mk(100, 100),
      b = mk(220, 160);
    s.commit("Elipses", (d: any) => D.addLayer(D.addLayer(d, a, null), b, null));
    (window as any).__studio.useVector.getState().setSel([a.id, b.id]);
  }, DOC);
  await page.locator('[data-op="union"]').click();
  await expect.poll(async () => (await app(page)).doc.layers.filter((l: any) => l.kind === "path").length).toBe(1);
  const nodes = (await app(page)).doc.layers.find((l: any) => l.kind === "path").subpaths[0].nodes;
  expect(nodes.length).toBeLessThanOrEqual(16);
  expect(nodes.some((n: any) => n.outX || n.outY || n.inX || n.inY)).toBe(true);
  expect(errors).toEqual([]);
});
