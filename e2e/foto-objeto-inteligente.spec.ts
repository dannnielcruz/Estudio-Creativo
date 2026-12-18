import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const BLUE_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==";
const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: objeto inteligente (convertir, proteger píxeles, reemplazar contenido y rasterizar)", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 100, y: 100, width: 200, height: 200 });
    s.setColors({ fg: "#ff0000" });
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    const s = (window as any).__studio.useApp.getState();
    return { x: b.x, y: b.y, w: b.width, h: b.height, dw: s.doc.width, dh: s.doc.height };
  });
  await page.mouse.click(r.x + (r.w * 200) / r.dw, r.y + (r.h * 200) / r.dh);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setTool("move");
  });
  const id = (await app(page)).activeLayerId as string;
  const layer = async () => (await app(page)).doc.layers.find((l: any) => l.id === id);

  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart").click();
  expect((await layer()).smart).toBe(true);
  await expect(page.getByTestId("smart-hint")).toBeVisible();

  // Con un objeto inteligente no se pinta ni se filtra: el bitmap original queda intacto.
  const before = (await layer()).assetId;
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("brush"));
  await page.mouse.move(r.x + 20, r.y + 20);
  await page.mouse.down();
  await page.mouse.move(r.x + 80, r.y + 80, { steps: 4 });
  await page.mouse.up();
  expect((await layer()).assetId).toBe(before);

  // Girar sigue permitido; reemplazar contenido conserva giro y centro.
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  await page.getByTestId("raster-rot").fill("30");
  const l0 = await layer();
  const cx = l0.x + l0.width / 2,
    cy = l0.y + l0.height / 2;
  await page.getByTestId("layer-menu").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("layer-smart-replace").click()]);
  await chooser.setFiles({ name: "azul.png", mimeType: "image/png", buffer: Buffer.from(BLUE_PNG, "base64") });
  await expect.poll(async () => (await layer()).assetId).not.toBe(before);
  const l1 = await layer();
  expect(l1.rotation).toBe(30);
  expect(l1.smart).toBe(true);
  expect(Math.abs(l1.x + l1.width / 2 - cx)).toBeLessThanOrEqual(1);
  expect(Math.abs(l1.y + l1.height / 2 - cy)).toBeLessThanOrEqual(1);
  expect(l1.width).toBe(l1.height); // la imagen de 1×1 se ajusta dentro de la caja sin deformarse

  // Rasterizar devuelve la capa a pintura normal.
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart-release").click();
  expect((await layer()).smart).toBeUndefined();
  expect(errors).toEqual([]);
});
