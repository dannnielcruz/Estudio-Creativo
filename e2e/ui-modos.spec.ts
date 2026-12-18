import { expect, test } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

test("UI: modos de color, un frame con su propio modo y variables CSS", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const a = uiActions.createNode("frame", null, { x: 0, y: 0, w: 300, h: 200 });
    const b = uiActions.createNode("frame", null, { x: 400, y: 0, w: 300, h: 200 });
    const ra = uiActions.createNode("rect", a, { w: 100, h: 100 });
    const rb = uiActions.createNode("rect", b, { w: 100, h: 100 });
    let style = "";
    uiActions.commitUi("Estilo", (u: any) => {
      const r = D.addColorStyle(u, "Fondo", "#ffffff");
      style = r.id;
      return D.applyStyle(D.applyStyle(r.ui, ra, "fill", r.id), rb, "fill", r.id);
    });
    useUi.getState().setSel([b]);
    return { a, b, ra, rb, style };
  }, DOC);
  const fill = (rid: string) =>
    page.evaluate(
      async ([DOC, rid]) => {
        const D: any = await import(/* @vite-ignore */ DOC as string);
        return D.resolveNode((window as any).__studio.uiActions.getUi(), (window as any).__studio.uiActions.getUi().nodes[rid].parentId)!
          .children[0].node.fill;
      },
      [DOC, rid],
    );

  await page.getByTestId("tab-assets").click();
  await expect(page.getByTestId("mode-chip")).toHaveCount(1);
  await page.locator('[data-act="add-mode"]').click();
  await expect(page.getByTestId("mode-chip")).toHaveCount(2);
  await expect(page.getByTestId("mode-chip").nth(1)).toHaveAttribute("aria-pressed", "true");

  // Estilo "Fondo" en el modo Oscuro: se edita el color del modo activo.
  await page.evaluate(
    async ([DOC, style]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const { uiActions } = (window as any).__studio;
      uiActions.commitUi("Valor oscuro", (u: any) => D.setColorInMode(u, style, u.styles.activeMode, "#111111"));
    },
    [DOC, ids.style],
  );
  expect(await fill(ids.ra)).toBe("#111111");
  expect(await fill(ids.rb)).toBe("#111111");

  // El frame B fija el modo Claro: se queda claro aunque el diseño esté en oscuro.
  await page.getByTestId("frame-mode").selectOption({ label: "Claro" });
  expect(await fill(ids.ra)).toBe("#111111");
  expect(await fill(ids.rb)).toBe("#ffffff");

  // Volver al modo Claro del diseño: todo claro.
  await page.getByTestId("mode-chip").nth(0).click();
  expect(await fill(ids.ra)).toBe("#ffffff");

  // Variables CSS con los dos modos.
  const css = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    return D.tokensCss((window as any).__studio.uiActions.getUi());
  }, DOC);
  expect(css).toContain(":root {\n  --fondo: #ffffff;");
  expect(css).toContain('[data-modo="oscuro"] {\n  --fondo: #111111;');

  // Guardar y abrir conserva modos y valores; quitar el modo borra sus valores.
  const kept = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { bytes } = await D.writeProjectPackage((window as any).__studio.useApp.getState().doc, {});
    const back = await D.openProject(bytes);
    return { modes: back.doc.ui.styles.modes.length, vals: Object.values(back.doc.ui.styles.colors).map((c: any) => c.modes) };
  }, DOC);
  expect(kept.modes).toBe(2);
  expect(Object.keys(kept.vals[0] as object)).toHaveLength(1);
  await page.getByRole("button", { name: "Quitar modo" }).click();
  await expect(page.getByTestId("mode-chip")).toHaveCount(1);
  expect(await fill(ids.rb)).toBe("#ffffff");
  expect(errors).toEqual([]);
});
