import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const guides = (page: Page) =>
  page.evaluate(() => ((window as any).__studio.useApp.getState().doc.guides ?? []) as { axis: string; pos: number }[]);
const rulersOn = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().setShowRulers(true));

test.describe("Reglas, guías y regla de medir", () => {
  test("Vector: ⌘R muestra las reglas y se crea una guía arrastrando desde la regla", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.keyboard.press("Control+r");
    await expect(page.getByTestId("ruler-h")).toBeVisible();
    const r = await page.getByTestId("ruler-h").boundingBox();
    await page.mouse.move(r!.x + 300, r!.y + 10);
    await page.mouse.down();
    await page.mouse.move(r!.x + 300, r!.y + 200, { steps: 5 });
    await page.mouse.up();
    const g = await guides(page);
    expect(g).toHaveLength(1);
    expect(g[0].axis).toBe("y");
    await expect(page.getByTestId("guide")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("Vector: una guía se quita arrastrándola de vuelta a la regla", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await rulersOn(page);
    const r = await page.getByTestId("ruler-v").boundingBox();
    await page.mouse.move(r!.x + 10, r!.y + 300);
    await page.mouse.down();
    await page.mouse.move(r!.x + 250, r!.y + 300, { steps: 5 });
    await page.mouse.up();
    expect(await guides(page)).toHaveLength(1);
    const hit = await page.getByTestId("guide").boundingBox();
    await page.mouse.move(hit!.x + hit!.width / 2, r!.y + 300);
    await page.mouse.down();
    await page.mouse.move(r!.x + 5, r!.y + 300, { steps: 5 });
    await page.mouse.up();
    expect(await guides(page)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  for (const space of ["Motion", "UI / Web"]) {
    test(`${space}: ⌘R muestra las reglas y arrastrar crea una guía`, async ({ page }) => {
      const errors = await boot(page);
      await createFromHome(page, space);
      await page.keyboard.press("Control+r");
      await expect(page.getByTestId("ruler-h")).toBeVisible();
      const r = await page.getByTestId("ruler-h").boundingBox();
      await page.mouse.move(r!.x + r!.width / 2, r!.y + 10);
      await page.mouse.down();
      await page.mouse.move(r!.x + r!.width / 2, r!.y + 150, { steps: 5 });
      await page.mouse.up();
      expect(await guides(page)).toHaveLength(1);
      await page.screenshot({ path: `/tmp/reglas-${space.startsWith("UI") ? "ui" : "motion"}.png` });
      expect(errors).toEqual([]);
    });
  }

  test("regla de medir: Foto mide distancia y ángulo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.keyboard.press("Shift+I");
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.tool)).toBe("ruler");
    const c = await page.locator("canvas").first().boundingBox();
    await page.mouse.move(c!.x + 100, c!.y + 100);
    await page.mouse.down();
    await page.mouse.move(c!.x + 200, c!.y + 100, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByTestId("measure-line")).toBeVisible();
    await expect(page.getByTestId("measure-line").locator("text")).toContainText("Á: 0°");
    expect(errors).toEqual([]);
  });

  test("regla de medir en Vector", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.keyboard.press("Shift+I");
    const v = await page.locator(".vector-view").boundingBox();
    await page.mouse.move(v!.x + 200, v!.y + 200);
    await page.mouse.down();
    await page.mouse.move(v!.x + 300, v!.y + 200, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByTestId("measure-line")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("ocultar (⌘;) y bloquear (⌥⌘;) las guías", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await rulersOn(page);
    const r = await page.getByTestId("ruler-h").boundingBox();
    await page.mouse.move(r!.x + 300, r!.y + 10);
    await page.mouse.down();
    await page.mouse.move(r!.x + 300, r!.y + 200, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByTestId("guide")).toHaveCount(1);
    await page.keyboard.press("Control+;");
    await expect(page.getByTestId("guide")).toHaveCount(0);
    await page.keyboard.press("Control+;");
    await expect(page.getByTestId("guide")).toHaveCount(1);
    await page.keyboard.press("Control+Alt+;");
    const hit = await page.getByTestId("guide").boundingBox();
    const before = (await guides(page))[0].pos;
    await page.mouse.move(hit!.x + 100, hit!.y + hit!.height / 2);
    await page.mouse.down();
    await page.mouse.move(hit!.x + 100, hit!.y + 120, { steps: 4 });
    await page.mouse.up();
    expect((await guides(page))[0].pos).toBe(before);
    expect(errors).toEqual([]);
  });
});
