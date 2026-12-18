import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const rendered = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { uiActions, useUi } = (window as any).__studio;
    const ui = uiActions.getUi();
    const pageId = useUi.getState().pageId ?? ui.pages[0].id;
    const root = uiActions.layoutPage(ui, pageId).find((r: any) => r.id === id);
    const out: { type: string; text: string }[] = [];
    const walk = (n: any) => {
      out.push({ type: n.node.type, text: n.node.text });
      n.children.forEach(walk);
    };
    walk(root);
    return out;
  }, id);

test("UI: propiedades de componente (texto y visibilidad) se editan por instancia", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, {
      x: 0,
      y: 0,
      w: 200,
      h: 60,
      sizeW: "hug",
      sizeH: "hug",
      layout: { dir: "row", gap: 8, padT: 0, padR: 0, padB: 0, padL: 0, primary: "start", counter: "start" },
    });
    const label = uiActions.createNode("text", f, { text: "Aceptar" });
    const icon = uiActions.createNode("rect", f, { w: 16, h: 16 });
    useUi.getState().setSel([f]);
    uiActions.createComponentFromSelection();
    const compId = Object.keys(uiActions.getUi().components)[0];
    let inst = "";
    uiActions.commitUi("Instancia", (u: any) => {
      const r = D.instantiate(u, compId, null, { x: 300, y: 0 });
      inst = r.id;
      return r.ui;
    });
    return { f, label, icon, inst };
  }, DOC);

  // Exponer desde el componente principal.
  await page.evaluate((id) => (window as any).__studio.useUi.getState().setSel([id]), ids.label);
  await page.locator('[data-act="prop-text"]').click();
  await page.evaluate((id) => (window as any).__studio.useUi.getState().setSel([id]), ids.icon);
  await page.locator('[data-act="prop-bool"]').click();

  // Editar en la instancia.
  await page.evaluate((id) => (window as any).__studio.useUi.getState().setSel([id]), ids.inst);
  await page.getByTestId("prop-text").fill("Enviar");
  await page.getByTestId("prop-text").press("Enter");
  await expect.poll(async () => (await rendered(page, ids.inst)).filter((n) => n.type === "text").map((n) => n.text)).toEqual(["Enviar"]);
  await page.getByTestId("prop-bool").uncheck();
  await expect.poll(async () => (await rendered(page, ids.inst)).filter((n) => n.type === "rect").length).toBe(0);
  // El componente principal no cambia.
  expect((await rendered(page, ids.f)).filter((n) => n.type === "text").map((n) => n.text)).toEqual(["Aceptar"]);
  expect((await rendered(page, ids.f)).filter((n) => n.type === "rect").length).toBe(1);

  // Sobrevive a guardar y reabrir (serializar).
  const kept = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { useApp } = (window as any).__studio;
    const back = D.parseDocument(D.serializeDocument(useApp.getState().doc));
    return Object.values(back.ui.nodes).some((n: any) => n.propValues && Object.keys(n.propValues).length === 2);
  }, DOC);
  expect(kept).toBe(true);
  expect(errors).toEqual([]);
});
