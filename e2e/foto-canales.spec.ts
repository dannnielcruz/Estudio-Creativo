import { expect, test } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const sel = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.selMask
      ? { x: s.selMask.x, y: s.selMask.y, w: s.selMask.width, h: s.selMask.height }
      : s.selection
        ? { x: s.selection.x, y: s.selection.y, w: s.selection.width, h: s.selection.height }
        : null;
  });

test("Foto: guardar selecciones como canales, combinarlas y que sobrevivan al guardado", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.getByText("Canales y selecciones").click();
  await expect(page.getByTestId("ch-save")).toBeDisabled();

  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection({ x: 10, y: 10, width: 100, height: 60 }));
  await page.getByTestId("ch-save").click();
  await expect(page.getByTestId("ch-row")).toHaveCount(1);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection({ x: 60, y: 10, width: 100, height: 60 }));
  await page.getByTestId("ch-save").click();
  await expect(page.getByTestId("ch-row")).toHaveCount(2);

  // Cargar la primera reemplaza; restar la segunda deja una franja de 50 px de ancho.
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  await page.getByTestId("ch-load").first().click();
  await expect.poll(() => sel(page)).toMatchObject({ x: 10, w: 100 });
  await page.getByTestId("ch-sub").nth(1).click();
  await expect.poll(() => sel(page)).toMatchObject({ x: 10, w: 50, h: 60 });
  // Intersectar con la segunda desde cero da la parte común.
  await page.getByTestId("ch-load").first().click();
  await page.getByTestId("ch-int").nth(1).click();
  await expect.poll(() => sel(page)).toMatchObject({ x: 60, w: 50 });

  // Renombrar con doble clic.
  await page.getByTestId("ch-row").first().locator(".name").dblclick();
  await page.getByTestId("ch-name-input").fill("Cielo");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ch-row").first()).toContainText("Cielo");

  // Canal de luz: la imagen es blanca (fondo del documento), así que selecciona todo.
  await page.evaluate(() => (window as any).__studio.useApp.getState().commit("Fondo", (d: any) => ({ ...d, background: "#ffffff" })));
  await page.getByTestId("ch-lum").click();
  await expect.poll(() => sel(page)).toMatchObject({ x: 0, y: 0 });

  // Sobreviven a guardar y abrir.
  const n = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const R: any = await import(/* @vite-ignore */ "/src/raster.ts");
    await R.materializeSources(d);
    const { bytes } = await D.writeProjectPackage(d, {});
    const back = await D.openProject(bytes);
    return D.channelsOf(back.doc).map((c: any) => c.name);
  }, DOC);
  expect(n).toEqual(["Cielo", "Selección 2"]);

  // Borrar y deshacer.
  await page.getByTestId("ch-del").first().click();
  await expect(page.getByTestId("ch-row")).toHaveCount(1);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect(page.getByTestId("ch-row")).toHaveCount(2);
  expect(errors).toEqual([]);
});
