import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

/** Tres cuadrados de 100 px en fila: negro, gris y blanco. Devuelve sus ids. */
async function three(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const made = [
      [100, "#000000"],
      [300, "#777777"],
      [600, "#ffffff"],
    ].map(([x, fill]) => D.newShapeFromDrag("rect", x, 200, (x as number) + 100, 300, { fill }));
    for (const l of made) st.commit("Forma", (d: any) => D.addLayer(d, l, null));
    return made.map((l: any) => l.id as string);
  }, DOC);
  await page.keyboard.press("v");
  return { errors, ids };
}
const lefts = (page: Page, ids: string[]) =>
  page.evaluate(
    ([ids]) => {
      const d = (window as any).__studio.useApp.getState().doc;
      return (ids as string[]).map((id) => Math.round(d.layers.find((l: any) => l.id === id).x));
    },
    [ids],
  );
/** Selecciona todo con el teclado. */
const all = (page: Page) => page.keyboard.press("ControlOrMeta+a");

test("objeto clave y espacio exacto: el clave no se mueve", async ({ page }) => {
  const { errors, ids } = await three(page);
  await all(page);
  await page.locator(".seg button", { hasText: "Clave" }).click();
  await expect(page.getByTestId("key-object")).toBeVisible();
  await page.getByTestId("space-gap").fill("20");
  await page.getByTestId("space-gap").press("Enter");
  await page.getByTestId("space-h").click();
  // El clave por omisión es el último elegido (el blanco, en 600).
  expect(await lefts(page, ids)).toEqual([360, 480, 600]);
  await page.locator('[data-align="left"]').click();
  expect(await lefts(page, ids)).toEqual([600, 600, 600]);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await lefts(page, ids)).toEqual([360, 480, 600]);
  expect(errors).toEqual([]);
});

test("mezclar dos formas crea los pasos intermedios y se deshace", async ({ page }) => {
  const { errors, ids } = await three(page);
  const count = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length as number);
  const before = await count();
  await page.evaluate(([a, c]) => (window as any).__studio.useVector.getState().setSel([a, c]), [ids[0], ids[2]]);
  await page.getByTestId("blend-steps").fill("4");
  await page.getByTestId("blend-steps").press("Enter");
  await page.getByTestId("blend-apply").click();
  expect(await count()).toBe(before + 4);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await count()).toBe(before);
  expect(errors).toEqual([]);
});
