import { expect, test } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";

const st = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { name: s.doc?.name, layers: s.doc?.layers.length ?? 0 };
  });

test("Pestañas: varios proyectos abiertos conservan sus capas e historial", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await expect(page.getByTestId("doc-tabs")).toBeHidden();
  await addRectLayer(page);
  const first = (await st(page)).name;

  // Un segundo proyecto: el primero queda en su pestaña.
  await page.evaluate(() =>
    (window as any).__studio.useApp.getState().newProject({ name: "Segundo", width: 800, height: 600, background: "#ffffff" }, "foto"),
  );
  await expect(page.getByTestId("doc-tab")).toHaveCount(2);
  expect(await st(page)).toMatchObject({ name: "Segundo", layers: 0 });
  await addRectLayer(page);
  await addRectLayer(page);

  // Volver al primero: sus capas siguen y el deshacer es el suyo.
  await page.getByTestId("doc-tab").first().locator(".doc-tab-name").click();
  await expect.poll(() => st(page)).toMatchObject({ name: first, layers: 1 });
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(() => st(page).then((s) => s.layers)).toBe(0);
  await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
  await expect.poll(() => st(page).then((s) => s.layers)).toBe(1);

  // El segundo conserva sus dos capas.
  await page.getByTestId("doc-tab").nth(1).locator(".doc-tab-name").click();
  await expect.poll(() => st(page)).toMatchObject({ name: "Segundo", layers: 2 });

  // Cerrar la actual pasa a la otra; con una sola pestaña la barra desaparece.
  await page.getByTestId("doc-tab-close").nth(1).click();
  await expect.poll(() => st(page).then((s) => s.name)).toBe(first);
  await expect(page.getByTestId("doc-tabs")).toBeHidden();
  expect(errors).toEqual([]);
});

test("Acciones: grabar comandos del buscador y repetirlos", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const run = async (q: string) => {
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill(q);
    await expect(page.locator(".palette-item").first()).toBeVisible();
    await page.keyboard.press("Enter");
  };
  const tool = () => page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.tool);

  await run("grabar una accion");
  await expect(page.getByTestId("rec-pill")).toBeVisible();
  await run("pincel");
  await expect.poll(tool).toBe("brush");
  await page.getByTestId("rec-stop").click();
  await expect(page.getByTestId("rec-pill")).toBeHidden();

  // Cambia de herramienta y repite la acción.
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  await expect.poll(tool).toBe("move");
  await run("accion 1");
  await expect.poll(tool).toBe("brush");

  // Persisten y se pueden eliminar.
  const n = await page.evaluate(() => JSON.parse(localStorage.getItem("estudio.macros.v1") ?? "[]").length);
  expect(n).toBe(1);
  await run("eliminar accion 1");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("estudio.macros.v1") ?? "[]").length)).toBe(0);
  expect(errors).toEqual([]);
});
