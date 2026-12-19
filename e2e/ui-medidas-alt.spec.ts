import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test("UI: al mantener Alt sobre otro objeto se miden las distancias con el seleccionado", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, { x: 0, y: 0, w: 800, h: 600, fill: "#ffffff" });
    const a = uiActions.createNode("rect", f, { x: 100, y: 100, w: 100, h: 100, fill: "#ff0000" });
    uiActions.createNode("rect", f, { x: 300, y: 150, w: 80, h: 80, fill: "#0000ff" });
    useUi.getState().setSel([a]);
    useUi.getState().setView({ zoom: 1, panX: 50, panY: 50 });
  });
  const svg = page.getByTestId("ui-canvas").locator("svg").first();
  const box = (await svg.boundingBox())!;
  await expect(page.locator("[data-measure]")).toHaveCount(0);
  // Pasar el cursor por el rectángulo azul sin Alt no mide; con Alt sí.
  await page.mouse.move(box.x + 50 + 340, box.y + 50 + 190);
  await expect(page.locator("[data-measure]")).toHaveCount(0);
  await page.keyboard.down("Alt");
  await expect(page.locator('[data-measure="x"]')).toHaveCount(1);
  expect(await page.locator('[data-measure="x"]').getAttribute("data-value")).toBe("100"); // 300 − (100 + 100)
  const ys = await page.locator('[data-measure="y"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-value")).sort());
  expect(ys).toEqual(["30", "50"]); // 150 − 100 arriba y (100 + 100) − (150 + 80)
  await page.keyboard.up("Alt");
  await expect(page.locator("[data-measure]")).toHaveCount(0);
  expect(errors).toEqual([]);
});
