import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

/** Posiciones (x, y) de los hijos del primer frame de la página, tal como las calcula el layout. */
const kids = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { uiActions, useUi } = (window as any).__studio;
    const ui = uiActions.getUi();
    const pageId = useUi.getState().pageId ?? ui.pages[0].id;
    const root = uiActions.layoutPage(ui, pageId).find((r: any) => r.id === id);
    return root.children.map((c: any) => [Math.round(c.x), Math.round(c.y)]) as number[][];
  }, id);

test("UI: el auto layout se ajusta a otra línea y se puede apagar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const frameId = await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, {
      x: 0,
      y: 0,
      w: 350,
      h: 200,
      sizeH: "hug",
      layout: { dir: "row", gap: 10, padT: 0, padR: 0, padB: 0, padL: 0, primary: "start", counter: "start" },
    });
    for (let i = 0; i < 5; i++) uiActions.createNode("rect", f, { w: 100, h: 40 });
    useUi.getState().setSel([f]);
    return f;
  });
  // Sin ajuste: una sola fila (se sale del frame).
  expect((await kids(page, frameId)).length).toBe(5);
  expect((await kids(page, frameId)).every(([, y]) => y === 0)).toBe(true);

  await page.getByTestId("al-wrap").check();
  await expect.poll(async () => (await kids(page, frameId)).map(([, y]) => y)).toEqual([0, 0, 0, 50, 50]);
  expect((await kids(page, frameId))[3][0]).toBe(0); // la segunda línea vuelve al inicio

  await page.getByTestId("al-cgap").fill("30");
  await expect.poll(async () => (await kids(page, frameId))[3][1]).toBe(70);

  // Se guarda en el documento y deshacer lo quita.
  expect(await page.evaluate((id) => (window as any).__studio.uiActions.getUi().nodes[id].layout.wrap, frameId)).toBe(true);
  await page.evaluate((id) => {
    const { useApp, uiActions } = (window as any).__studio;
    for (let i = 0; i < 6 && uiActions.getUi().nodes[id].layout.wrap; i++) useApp.getState().undo();
  }, frameId);
  await expect.poll(async () => (await kids(page, frameId)).every(([, y]) => y === 0)).toBe(true);
  expect(errors).toEqual([]);
});
