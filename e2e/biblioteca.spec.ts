import { expect, test } from "@playwright/test";
import { boot, createFromHome, DOC, switchTo } from "./helpers";

test("Biblioteca: lo guardado en un proyecto se pone en otro", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "Foto");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const s = D.newShapeLayer({ x: 900, y: 900, shape: "rect" });
    st.commit("Forma", (d: any) => D.addLayer(d, { ...s, width: 120, height: 80, name: "Logo" }, null));
    st.setActive(s.id);
  }, DOC);
  await page.getByTestId("layers-library").click();
  await page.getByTestId("library-save").click();
  await expect(page.getByTestId("library-item")).toHaveCount(1);
  await page.getByTestId("photo-dialog-ok").click();

  // otro proyecto, más pequeño: la copia se centra
  await page.evaluate(() =>
    (window as any).__studio.useApp.getState().newProject({ name: "Otro", width: 400, height: 300, background: null }, "foto"),
  );
  await page.getByTestId("layers-library").click();
  await page.getByTestId("library-insert").click();
  const layers = await page.evaluate(() =>
    (window as any).__studio.useApp.getState().doc.layers.map((l: any) => ({ name: l.name, x: l.x, y: l.y })),
  );
  expect(layers).toEqual([{ name: "Logo", x: 140, y: 110 }]);

  await page.getByTestId("layers-library").click();
  await page.getByTestId("library-remove").click();
  await page.getByTestId("library-remove").click();
  await expect(page.getByTestId("library-item")).toHaveCount(0);
  expect(errors).toEqual([]);
});
