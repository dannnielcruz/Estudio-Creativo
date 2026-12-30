import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Preferencias: se abren con Ctrl+, y el buscador, se aplican al momento y se recuerdan", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 320, height: 240 }), "foto");
  }, DOC);
  const app = () =>
    page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      return { theme: s.theme as string, grid: s.gridSize as number, steps: s.histLabels.length as number };
    });

  await page.keyboard.press("Control+,");
  await expect(page.getByTestId("preferences")).toBeVisible();
  await page.getByTestId("pref-theme-dark").click();
  expect((await app()).theme).toBe("dark");
  await page.getByTestId("pref-grid").fill("24");
  await page.getByTestId("pref-grid").press("Enter");
  await page.getByTestId("pref-history-30").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("preferences")).toHaveCount(0);

  // La cuadrícula usa la separación elegida y el historial respeta el límite.
  await page.keyboard.press("Control+'");
  expect((await app()).grid).toBe(24);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    for (let i = 0; i < 40; i++) s.commit("Paso " + i, (d: any) => ({ ...d, name: "n" + i }));
  });
  expect((await app()).steps).toBe(30);

  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("preferencias");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("pref-history-30")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("prefs-reset").click();
  await expect(page.getByTestId("pref-history-100")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("pref-grid")).toHaveValue("50");
  await page.getByTestId("prefs-close").click();
  expect(errors).toEqual([]);
});
