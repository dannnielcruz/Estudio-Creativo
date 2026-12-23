import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 } });

/** Documento con una capa de línea (un cuadro negro con un hueco) y otra de color encima. */
async function setup(page: Page) {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.keyboard.press("b");
}

const at = async (page: Page, fx: number, fy: number) => {
  const r = (await page.locator(".viewport .stage canvas").first().boundingBox())!;
  return { x: r.x + r.width * fx, y: r.y + r.height * fy };
};
const stroke = async (page: Page, from: [number, number], to: [number, number]) => {
  const a = await at(page, ...from),
    b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
};
const pixel = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ({ fx, fy }) => {
      const c = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!;
      const t = document.createElement("canvas");
      t.width = c.width;
      t.height = c.height;
      const x = t.getContext("2d")!;
      x.drawImage(c, 0, 0);
      return Array.from(x.getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data.slice(0, 3));
    },
    { fx, fy },
  );
const set = (page: Page, fg: string, options: Record<string, unknown>) =>
  page.evaluate(
    ({ fg, options }) => {
      const s = (window as any).__studio.useApp.getState();
      s.setColors({ fg });
      s.setOptions(options);
    },
    { fg, options },
  );
const addLayer = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
const run = async (page: Page, command: string) => {
  await page.keyboard.press("ControlOrMeta+f");
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
};

test("píxeles transparentes bloqueados: el pincel solo recolorea lo ya pintado", async ({ page }) => {
  await setup(page);
  await addLayer(page);
  await set(page, "#000000", { brushSize: 60, brushHardness: 100, brushPressure: false });
  await stroke(page, [0.2, 0.5], [0.5, 0.5]);
  await run(page, "Bloquear píxeles transparentes");
  await expect(page.getByText("Alfa", { exact: true })).toBeVisible();
  await set(page, "#ff0000", {});
  await stroke(page, [0.2, 0.5], [0.8, 0.5]);
  expect(await pixel(page, 0.35, 0.5)).toEqual([255, 0, 0]);
  expect(await pixel(page, 0.7, 0.5)).toEqual([255, 255, 255]);
});

test("capa de referencia: el bote rellena otra capa siguiendo la línea y cierra el hueco", async ({ page }) => {
  await setup(page);
  await addLayer(page);
  await set(page, "#000000", { brushSize: 8, brushHardness: 100, brushPressure: false });
  await stroke(page, [0.3, 0.3], [0.7, 0.3]);
  await stroke(page, [0.7, 0.3], [0.7, 0.7]);
  await stroke(page, [0.7, 0.7], [0.3, 0.7]);
  await stroke(page, [0.3, 0.7], [0.3, 0.32]); // queda un hueco pequeño en la esquina
  await run(page, "Usar como referencia del bote");
  await expect(page.getByText("Referencia", { exact: true })).toBeVisible();
  await addLayer(page);
  await set(page, "#00ff00", { bucketGap: 20 });
  await page.keyboard.press("k");
  const c = await at(page, 0.5, 0.5);
  await page.mouse.click(c.x, c.y);
  expect(await pixel(page, 0.5, 0.5)).toEqual([0, 255, 0]);
  expect(await pixel(page, 0.1, 0.1)).toEqual([255, 255, 255]);
  expect(await pixel(page, 0.5, 0.3)).toEqual([0, 0, 0]);
});
