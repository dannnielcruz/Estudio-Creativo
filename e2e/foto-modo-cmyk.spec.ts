import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { boot, createFromHome } from "./helpers";

const raf2 = (page: import("@playwright/test").Page) =>
  page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 150)))));

async function pngCenter(path: string, page: import("@playwright/test").Page) {
  const b64 = readFileSync(path).toString("base64");
  return page.evaluate(async (data) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + data)).blob());
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    return Array.from(x.getImageData(200, 200, 1, 1).data) as number[];
  }, b64);
}

test("Foto: modo CMYK del documento (vista, colores, exportación y guardado)", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 100, y: 100, width: 200, height: 200 });
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    const d = (window as any).__studio.useApp.getState().doc;
    return { x: b.x, y: b.y, w: b.width, h: b.height, dw: d.width, dh: d.height };
  });
  const sx = r.x + (r.w * 200) / r.dw,
    sy = r.y + (r.h * 200) / r.dh;

  // En RGB el verde puro se queda tal cual y no hay insignia ni lienzo de prueba.
  await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#00ff00" }));
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().fg)).toBe("#00ff00");
  await expect(page.getByTestId("cmyk-badge")).toHaveCount(0);
  await page.mouse.click(sx, sy);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  await raf2(page);

  // Exportación PNG en RGB: verde puro.
  await page.getByRole("button", { name: /Exportar/ }).click();
  let [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /^PNG/ }).click()]);
  const rgbPx = await pngCenter((await dl.path())!, page);
  expect(rgbPx[1]).toBeGreaterThan(250);
  expect(rgbPx[0]).toBeLessThan(5);

  // Pasa a CMYK desde Editar: insignia, vista de prueba y colores ajustados.
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-colormode").click();
  await expect(page.getByTestId("cmyk-badge")).toBeVisible();
  await expect(page.getByTestId("proof-canvas")).toBeVisible();
  await raf2(page);
  const proofed = await page.evaluate(
    () =>
      Array.from(
        (document.querySelector('[data-testid="proof-canvas"]') as HTMLCanvasElement).getContext("2d")!.getImageData(200, 200, 1, 1).data,
      ) as number[],
  );
  expect(proofed[0]).toBeGreaterThan(rgbPx[0] + 10); // el verde puro no se imprime: la tinta no llega al 0 de pantalla
  const fg = await page.evaluate(() => (window as any).__studio.useApp.getState().fg);
  expect(fg).not.toBe("#00ff00"); // el primer plano se ajustó al entrar
  await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#00ff00" }));
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().fg)).not.toBe("#00ff00"); // y los nuevos también

  // PNG en CMYK sale como se ve impreso.
  await page.getByRole("button", { name: /Exportar/ }).click();
  [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /^PNG/ }).click()]);
  const cmykPx = await pngCenter((await dl.path())!, page);
  expect(Math.abs(cmykPx[0] - proofed[0])).toBeLessThanOrEqual(2);
  expect(cmykPx[0]).toBeGreaterThan(rgbPx[0] + 10);

  // Se deshace y se rehace como cualquier cambio; el modo se guarda en el proyecto.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect(page.getByTestId("cmyk-badge")).toHaveCount(0);
  await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
  await expect(page.getByTestId("cmyk-badge")).toBeVisible();
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.colorMode)).toBe("cmyk");

  // Vuelve a RGB.
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-colormode").click();
  await expect(page.getByTestId("cmyk-badge")).toHaveCount(0);
  expect(errors).toEqual([]);
});
