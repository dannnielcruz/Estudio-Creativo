import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test("Foto: la prueba de color CMYK apaga el rojo en pantalla sin tocar los píxeles y muestra CMYK bajo el cursor", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 100, y: 100, width: 200, height: 200 });
    s.setColors({ fg: "#ff0000" });
    return { w: s.doc.width, h: s.doc.height };
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const sx = r.x + (r.w * 200) / dims.w,
    sy = r.y + (r.h * 200) / dims.h;
  await page.mouse.click(sx, sy);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setTool("move");
  });

  // El cursor sobre el rojo muestra su CMYK.
  await page.mouse.move(sx, sy);
  await expect(page.getByTestId("cmyk-readout")).toHaveText("C 0 M 100 Y 100 K 0");

  await expect(page.getByTestId("proof-canvas")).toHaveCount(0);
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-proof").click();
  await expect(page.getByTestId("proof-canvas")).toHaveCount(1);
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 120)))));
  const px = (sel: string) =>
    page.evaluate(
      (q) => Array.from((document.querySelector(q) as HTMLCanvasElement).getContext("2d")!.getImageData(200, 200, 1, 1).data) as number[],
      sel,
    );
  const proofed = await px('[data-testid="proof-canvas"]');
  expect(proofed[0]).toBeGreaterThan(240);
  expect(proofed[1]).toBeGreaterThan(8);
  expect(proofed[1]).toBeLessThan(60);
  // El lienzo real sigue en rojo puro.
  const main = await page.evaluate(
    () =>
      Array.from(
        (document.querySelectorAll("canvas")[0] as HTMLCanvasElement).getContext("2d")!.getImageData(200, 200, 1, 1).data,
      ) as number[],
  );
  expect(main.slice(0, 3)).toEqual([255, 0, 0]);

  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-proof").click();
  await expect(page.getByTestId("proof-canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});
