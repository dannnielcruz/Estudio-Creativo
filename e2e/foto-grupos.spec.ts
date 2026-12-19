import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const st = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return {
      layers: s.doc.layers.map((l: any) => ({ id: l.id, groupId: l.groupId ?? null, x: l.x })),
      groups: s.doc.groups ?? [],
      active: s.activeLayerId,
    };
  });

async function setup(page: Page, n = 3) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  for (let i = 0; i < n; i++) await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  return errors;
}

test.describe("Foto: grupos de capas", () => {
  test("elegir varias capas, agrupar, plegar, ocultar y desagrupar", async ({ page }) => {
    const errors = await setup(page);
    const rows = page.locator("ul.layers > li:not(.layer-group)");
    await expect(rows).toHaveCount(3);
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ["Control"] });
    await expect(page.locator("ul.layers > li.on")).toHaveCount(2);
    await page.getByTestId("layers-group").click();
    let s = await st(page);
    expect(s.groups).toHaveLength(1);
    expect(s.layers.filter((l: any) => l.groupId).length).toBe(2);
    await expect(page.getByTestId("group-row")).toHaveCount(1);
    // plegar oculta las filas de sus capas
    await page.getByTestId("group-fold").click();
    await expect(rows).toHaveCount(1);
    await page.getByTestId("group-fold").click();
    await expect(rows).toHaveCount(3);
    // ocultar el grupo
    await page.getByTestId("group-eye").click();
    s = await st(page);
    expect(s.groups[0].visible).toBe(false);
    // desagrupar con Ctrl+Mayús+G
    await page.getByTestId("group-row").click();
    await page.keyboard.press("Control+Shift+g");
    s = await st(page);
    expect(s.groups).toHaveLength(0);
    expect(s.layers.every((l: any) => !l.groupId)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("opacidad del grupo, renombrar, deshacer y guardar", async ({ page }) => {
    const errors = await setup(page, 2);
    const rows = page.locator("ul.layers > li:not(.layer-group)");
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ["Shift"] });
    await page.keyboard.press("Control+g");
    await expect(page.getByTestId("group-controls")).toHaveCount(0);
    await page.getByTestId("group-row").click();
    await expect(page.getByTestId("group-controls")).toBeVisible();
    await page.getByTestId("group-opacity").fill("40");
    await page.getByTestId("group-opacity").dispatchEvent("keyup");
    let s = await st(page);
    expect(s.groups[0].opacity).toBeCloseTo(0.4);
    await page.getByTestId("group-name").dblclick();
    await page.getByTestId("group-rename").fill("Fondo");
    await page.getByTestId("group-rename").press("Enter");
    await expect(page.getByTestId("group-name")).toHaveText("Fondo");
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    s = await st(page);
    expect(s.groups[0].name).not.toBe("Fondo");
    expect(errors).toEqual([]);
  });

  test("las capas de un grupo se mueven juntas", async ({ page }) => {
    const errors = await setup(page, 2);
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setTool("bucket");
    });
    const c = await page.locator("canvas").first().boundingBox();
    await page.mouse.click(c!.x + c!.width / 2, c!.y + c!.height / 2);
    const rows = page.locator("ul.layers > li:not(.layer-group)");
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ["Shift"] });
    await page.getByTestId("layers-group").click();
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
    const before = await st(page);
    await page.mouse.move(c!.x + c!.width / 2, c!.y + c!.height / 2);
    await page.mouse.down();
    await page.mouse.move(c!.x + c!.width / 2 + 60, c!.y + c!.height / 2, { steps: 5 });
    await page.mouse.up();
    const after = await st(page);
    const dx = after.layers.map((l: any, i: number) => l.x - before.layers[i].x);
    expect(dx[0]).not.toBe(0);
    expect(dx[0]).toBe(dx[1]);
    expect(errors).toEqual([]);
  });

  test("la opacidad del grupo se aplica al resultado", async ({ page }) => {
    const errors = await setup(page, 1);
    await page.evaluate(() => {
      const a = (window as any).__studio.useApp.getState();
      a.setColors({ fg: "#ff0000" });
      a.setTool("bucket");
    });
    const c = await page.locator("canvas").first().boundingBox();
    await page.mouse.click(c!.x + c!.width / 2, c!.y + c!.height / 2);
    const px = () =>
      page.evaluate(() => {
        const cv = document.querySelector("canvas") as HTMLCanvasElement;
        return Array.from(cv.getContext("2d")!.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data);
      });
    const full = await px();
    await page.getByTestId("layers-group").click();
    await page.getByTestId("group-row").click();
    await page.getByTestId("group-opacity").fill("50");
    await page.getByTestId("group-opacity").dispatchEvent("keyup");
    await expect.poll(async () => (await px())[1]).toBeGreaterThan(full[1] + 60);
    expect(errors).toEqual([]);
  });
});
