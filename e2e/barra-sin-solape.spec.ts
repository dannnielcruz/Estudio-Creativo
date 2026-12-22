import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// El riel de espacios nunca se monta sobre las acciones del proyecto, en ningún espacio ni al cambiar entre ellos.
const overlap = () => {
  const h = document.querySelector("header.topbar")!;
  const nav = h.querySelector(".switcher")!.getBoundingClientRect();
  const first = [...h.querySelector(".topbar-right")!.children].find((c) => c.getBoundingClientRect().width > 0)!;
  return Math.round(nav.right - first.getBoundingClientRect().left);
};

for (const space of ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca y paletas"]) {
  test(`barra 1280: ${space} abre sin solape`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await createFromHome(page, space);
    await page.waitForTimeout(250); // sin esperar a un re-renderizado posterior (autoguardado)
    expect(await page.evaluate(overlap)).toBeLessThanOrEqual(1);
  });
}

test("barra: al pasar de un espacio a otro tampoco se solapa", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page);
  await createFromHome(page, "Foto");
  for (const id of ["video", "motion", "vector", "marca", "revelado"]) {
    await page.evaluate((w) => (window as any).__studio.useApp.getState().switchWorkspace(w), id);
    await page.waitForTimeout(250); // sin esperar a un re-renderizado posterior (autoguardado)
    expect(await page.evaluate(overlap)).toBeLessThanOrEqual(1);
  }
});
