import { expect, test, type Page } from "@playwright/test";
import { boot, DOC, createFromHome, switchTo } from "./helpers";

// Estados interactivos (ADR 0095): una instancia cambia de variante al hacer clic o al pasar el cursor.
async function setup(page: Page) {
  await createFromHome(page);
  await switchTo(page, "UI / Web");
  await page.locator('[data-mode="prototype"]').click();
  return page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const app = (window as any).__studio.useApp.getState();
    let ids: any = {};
    app.commit("Prueba", (doc: any) => {
      let ui = D.createUiData();
      const screen = D.newUiNode("frame", { name: "Inicio", w: 400, h: 300, fill: "#ffffff" });
      ui = D.addNode(ui, screen, null);
      const btn = D.newUiNode("frame", { name: "Interruptor", x: 600, w: 120, h: 60, fill: "#111111" });
      ui = D.addNode(ui, btn, null);
      const made = D.makeComponent(ui, btn.id, "Interruptor");
      const on = D.addVariant(made.ui, made.id, { Estado: "Activo" });
      ui = on.ui;
      ui = D.updateNode(ui, ui.components[on.id].rootId, { fill: "#00ff00" });
      const inst = D.instantiate(ui, made.id, screen.id, { x: 40, y: 40 });
      ui = D.setFlowStart(inst.ui, screen.id);
      ids = { inst: inst.id, normal: made.id, on: on.id, page: ui.pages[0].id };
      return { ...doc, ui };
    });
    return ids;
  }, DOC);
}

test("Estados: clic alterna, se define en el componente y se guarda", async ({ page }) => {
  const errors = await boot(page);
  const ids = await setup(page);
  const select = (id: string) =>
    page.evaluate(async (id) => (await import(/* @vite-ignore */ "/src/uiStore.ts")).useUi.getState().setSel([id]), id);
  const rootOfComp = (c: string) => page.evaluate((c) => (window as any).__studio.useApp.getState().doc.ui.components[c].rootId, c);

  // En cada variante del componente: al hacer clic, pasar a la otra.
  for (const [from, label] of [
    [ids.normal, "Cambiar a estado Activo"],
    [ids.on, "Cambiar a estado Predeterminado"],
  ]) {
    await select(await rootOfComp(from));
    await page.locator('[data-act="add-interaction"]').click();
    await page.getByTestId("inter-target").selectOption({ label });
  }
  await page.locator('[data-act="play"]').click();
  const player = page.getByTestId("ui-player");
  const color = (c: string) => expect.poll(() => player.locator(".player-scale .layer").last().innerHTML()).toContain(c);
  await color("#111111");
  await player.locator(`[data-hotspot="${ids.inst}"]`).click();
  await color("#00ff00");
  await player.locator(`[data-hotspot="${ids.inst}"]`).click();
  await color("#111111");
  await page.locator('[data-act="close-player"]').click();

  // La instancia propia: al pasar el cursor, activo; al salir vuelve.
  await select(ids.inst);
  await page.locator('[data-act="add-interaction"]').click();
  await page.getByTestId("inter-trigger").selectOption("hover");
  await page.getByTestId("inter-target").selectOption({ label: "Cambiar a estado Activo" });
  await page.locator('[data-act="play"]').click();
  await player.locator(`[data-hotspot="${ids.inst}"]`).hover();
  await color("#00ff00");
  await player.locator(".player-bar").hover();
  await color("#111111");

  const saved = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const back = D.validateDocument(JSON.parse(JSON.stringify(d)), D.FILE_VERSION);
    return Object.values(back.ui.nodes).flatMap((n: any) =>
      n.interactions.map((i: any) => `${i.trigger}:${i.action}:${i.variant?.Estado}`),
    );
  }, DOC);
  expect(saved.sort()).toEqual(["click:variant:Activo", "click:variant:Predeterminado", "hover:variant:Activo"]);
  expect(errors).toEqual([]);
});
