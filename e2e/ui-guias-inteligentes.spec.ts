import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test("UI: al arrastrar un objeto se pega a los bordes de otro y muestra la guía", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const { a, b } = await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, { x: 0, y: 0, w: 800, h: 600, fill: "#ffffff" });
    const a = uiActions.createNode("rect", f, { x: 100, y: 100, w: 100, h: 100, fill: "#ff0000" });
    const b = uiActions.createNode("rect", f, { x: 300, y: 300, w: 80, h: 80, fill: "#0000ff" });
    useUi.getState().setSel([b]);
    useUi.getState().setView({ zoom: 1, panX: 50, panY: 50 });
    return { a, b };
  });
  void a;
  const svg = page.getByTestId("ui-canvas").locator("svg").first();
  const box = (await svg.boundingBox())!;
  // El centro del rectángulo azul está en (340, 340) del documento; se arrastra a que su borde izquierdo quede a 3 px del borde del rojo.
  const sx = box.x + 50 + 340,
    sy = box.y + 50 + 340;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx - 100, sy - 100, { steps: 5 });
  await page.mouse.move(sx - 237, sy - 100, { steps: 5 }); // borde izq. = 300 − 237 = 63… luego se acerca a 103
  await page.mouse.move(sx - 197, sy - 40, { steps: 5 }); // borde izq. = 103, arriba = 260
  expect(await page.locator("[data-guide]").count()).toBeGreaterThan(0);
  await page.mouse.up();
  const pos = await page.evaluate((id) => {
    const n = (window as any).__studio.uiActions.getUi().nodes[id];
    return { x: n.x, y: n.y };
  }, b);
  expect(pos.x).toBe(100); // se pegó al borde izquierdo del rojo (antes 103)
  await expect(page.locator("[data-guide]")).toHaveCount(0); // las guías desaparecen al soltar
  expect(errors).toEqual([]);
});
