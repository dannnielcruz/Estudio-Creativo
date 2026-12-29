import { expect, test, type Page } from "@playwright/test";
import { abrV6 } from "../apps/desktop/src/draw/abrFixture";
import { boot, createFromHome, switchTo } from "./helpers";

/** Una barra vertical fina: un sello suyo se distingue de cualquier pincel de la app. */
const FILE = Buffer.from(
  abrV6(
    [{ key: "$abcdefab-0001", w: 100, h: 100, at: (x) => (x >= 45 && x < 55 ? 255 : 0), rle: true }],
    [
      { name: "Barra", key: "$abcdefab-0001", diameter: 100, spacing: 100, extra: { useTexture: true } },
      { name: "Redondo suave de PS", diameter: 40, spacing: 25, hardness: 0 },
    ],
  ),
);

/** Alfa de la capa de pintura en un punto del documento, leída del lienzo principal (fondo blanco → oscuro = pintado). */
const dark = (page: Page, x: number, y: number) =>
  page.evaluate(
    async ([x, y]) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!.getContext("2d")!.getImageData(x, y, 1, 1).data[0] < 80;
    },
    [x, y],
  );

async function importInDraw(page: Page) {
  await switchTo(page, "Dibujo");
  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Importados").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("draw-import-abr").click();
  await (await chooser).setFiles({ name: "mios.abr", mimeType: "application/octet-stream", buffer: FILE });
}

test("importar pinceles .abr: avisa lo que se pierde, pintan con su forma y siguen tras recargar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await importInDraw(page);
  const report = page.getByTestId("draw-abr-report");
  await expect(report).toContainText("Se importaron 2 pinceles.");
  await expect(report).toContainText("textura del pincel (1)");
  await page.getByRole("button", { name: "Barra", exact: true }).click();
  await page.getByTestId("draw-settings").click();

  // Un solo toque en (400, 300): la marca es una barra vertical, no un círculo.
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#000000" });
    s.setOptions({ brushPressure: false });
  });
  const at = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!;
    const r = c.getBoundingClientRect();
    return { x: r.left + (400 * r.width) / c.width, y: r.top + (300 * r.height) / c.height };
  });
  await page.mouse.click(at.x, at.y);
  expect(await dark(page, 400, 300)).toBe(true);
  expect(await dark(page, 400, 340)).toBe(true);
  expect(await dark(page, 430, 300)).toBe(false);

  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await switchTo(page, "Dibujo");
  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Importados").click();
  await expect(page.getByRole("button", { name: "Barra", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Barra", exact: true }).click();
  await page.getByRole("button", { name: "Eliminar pincel: Barra" }).click();
  await expect(page.getByRole("button", { name: "Barra", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().options.brushTip)).toBe("round");
  expect(errors).toEqual([]);
});

test("un archivo que no es .abr se rechaza sin romper nada", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("brush"));
  await page.getByTestId("photo-library").click();
  await page.getByTestId("draw-group-Importados").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("draw-import-abr").click();
  await (await chooser).setFiles({ name: "foto.abr", mimeType: "application/octet-stream", buffer: Buffer.from("esto no es un pincel") });
  await expect(page.getByText("No es un archivo de pinceles de Photoshop (.abr).")).toBeVisible();
});
