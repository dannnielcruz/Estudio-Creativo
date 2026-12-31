import { expect, test } from "@playwright/test";
import { boot, DOC, createFromHome, switchTo } from "./helpers";

test("Texto deformado: se ve curvado, sigue siendo texto y se puede quitar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "Foto");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const t = D.newTextLayer({ x: 100, y: 300, text: "DEFORMADO", fontSize: 120, color: "#000000" });
    st.commit("Texto", (d: any) => D.addLayer(d, t, null));
    st.setActive(t.id);
  }, DOC);
  const height = () =>
    page.evaluate(() => {
      const { useApp, layerBounds } = (window as any).__studio;
      return layerBounds(useApp.getState().doc.layers.find((l: any) => l.kind === "text")).height;
    });
  const flat = await height();
  await page.getByTestId("text-warp").selectOption("arc");
  expect(await height()).toBeGreaterThan(flat * 1.5);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/texto-deformado.png" });
  const layer = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text"));
  expect(layer).toMatchObject({ text: "DEFORMADO", warp: { preset: "arc", bend: 0.5 } });
  await page.getByTestId("text-warp").selectOption("");
  expect(await height()).toBe(flat);
  expect(errors).toEqual([]);
});

test("Malla libre sobre texto: se arrastra un punto, sigue siendo texto y se conserva al guardar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "Foto");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const t = D.newTextLayer({ x: 100, y: 300, text: "MALLA", fontSize: 120, color: "#000000" });
    st.commit("Texto", (d: any) => D.addLayer(d, t, null));
    st.setActive(t.id);
  }, DOC);
  const layer = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text"));
  const height = () =>
    page.evaluate(() => {
      const { useApp, layerBounds } = (window as any).__studio;
      return layerBounds(useApp.getState().doc.layers.find((l: any) => l.kind === "text")).height;
    });
  const flat = await height();
  await page.getByTestId("text-warp").selectOption("mesh");
  await expect(page.getByTestId("mesh-preview")).toBeVisible();
  // Un punto interior de la fila de abajo de las letras se baja con el teclado.
  const last = page.getByTestId("mesh-point-10");
  await last.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("Shift+ArrowDown");
  await page.getByTestId("photo-dialog-ok").click();
  expect(await height()).toBeGreaterThan(flat * 1.2);
  expect(await layer()).toMatchObject({ text: "MALLA", warp: { mesh: { cols: 3, rows: 3 } } });
  await expect(page.getByTestId("text-warp")).toHaveValue("mesh");
  await page.waitForTimeout(600);
  await page.screenshot({ path: "test-results/texto-malla.png" });
  // Ida y vuelta por el validador del formato.
  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    return D.validateDocument(JSON.parse(JSON.stringify(d)), D.FILE_VERSION).layers.find((l: any) => l.kind === "text").warp;
  }, DOC);
  expect(back.mesh.points).toHaveLength(16);
  await page.getByTestId("text-warp").selectOption("");
  expect(await height()).toBe(flat);
  expect(errors).toEqual([]);
});
