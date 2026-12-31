import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";

// Carpetas, etiquetas y búsqueda por cliente (ADR 0121). Organizar no toca archivos: es un índice del equipo.
async function project(page: Page, name: string, client: string, folder: string, tags: string) {
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await createFromHome(page);
  await page.evaluate((n) => (window as any).__studio.useApp.getState().rename(n), name);
  await addRectLayer(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().flush());
  if (!client) return;
  await page.keyboard.press("Control+k");
  await page.getByTestId("palette").getByRole("combobox").fill("cliente carpeta y etiquetas");
  await page.keyboard.press("Enter");
  await page.getByTestId("info-client").fill(client);
  await page.getByTestId("info-folder").fill(folder);
  await page.getByTestId("info-tags").fill(tags);
  await page.getByTestId("photo-dialog-ok").click();
  await page.evaluate(() => (window as any).__studio.useApp.getState().flush());
}
const names = (page: Page) => page.getByTestId("project-card").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.name).sort());

test("organizar por cliente, carpeta y etiqueta; buscar, abrir y conservar al quitar de Recientes", async ({ page }) => {
  const errors = await boot(page);
  await project(page, "Menú de verano", "Café Luna", "Campaña 2027", "menú, impreso");
  await project(page, "Lonas", "Café Luna", "Fachada", "impreso");
  await project(page, "Reel", "Gimnasio Norte", "", "video");
  await project(page, "Sin organizar", "", "", "");
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await page.getByTestId("home-projects").click();
  await expect(page.getByTestId("project-card")).toHaveCount(4);

  await page.getByTestId("client-chip").filter({ hasText: "Café Luna" }).click();
  expect(await names(page)).toEqual(["Lonas", "Menú de verano"]);
  await page.getByTestId("folder-chip").filter({ hasText: "Fachada" }).click();
  expect(await names(page)).toEqual(["Lonas"]);
  await page.getByTestId("client-all").click();
  await page.getByTestId("tag-chip").filter({ hasText: "impreso" }).click();
  expect(await names(page)).toEqual(["Lonas", "Menú de verano"]);
  await page.getByTestId("tag-chip").filter({ hasText: "impreso" }).click();
  await page.getByTestId("client-none").click();
  expect(await names(page)).toEqual(["Sin organizar"]);
  await page.getByTestId("client-all").click();
  await page.getByTestId("projects-search").fill("cafe menu");
  expect(await names(page)).toEqual(["Menú de verano"]);

  // Organizar uno que no está abierto queda también dentro del proyecto.
  await page.getByTestId("projects-search").fill("sin organizar");
  await page.getByTestId("project-organize").click();
  await page.getByTestId("info-client").fill("Florería Sol");
  await page.getByRole("button", { name: "Guardar", exact: true }).last().click();
  await expect(page.getByTestId("project-card")).toContainText("Florería Sol");
  await page.getByTestId("project-open").click();
  // Abrir lee del disco: esperar a estar en el editor antes de seguir.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = (window as any).__studio.useApp.getState();
        return [s.screen, s.doc?.info?.client];
      }),
    )
    .toEqual(["editor", "Florería Sol"]);

  // Ctrl/⌘ K encuentra por cliente.
  await page.keyboard.press("Control+k");
  await page.getByTestId("palette").getByRole("combobox").fill("gimnasio norte");
  await expect(page.getByTestId("palette")).toContainText("Abrir «Reel»");
  await page.keyboard.press("Escape");

  // Quitar de Recientes un proyecto organizado no lo saca de Proyectos; uno sin organizar se borra como antes.
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await page.locator(".recent", { hasText: "Lonas" }).getByRole("button", { name: "Quitar de recientes" }).click();
  await expect(page.locator(".recent", { hasText: "Lonas" })).toHaveCount(0);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.getByTestId("home-projects").click();
  await expect(page.getByTestId("project-card").filter({ hasText: "Lonas" })).toHaveCount(1);
  const card = page.getByTestId("project-card").filter({ hasText: "Reel" });
  await card.getByTestId("project-delete").click();
  await card.getByTestId("project-delete").click();
  await expect(page.getByTestId("project-card")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test.describe("tablet en vertical", () => {
  test.use({ viewport: { width: 1048, height: 1678 }, hasTouch: true });
  test("organizar desde el menú táctil y ver Proyectos, en claro e interfaz grande", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("estudio.prefs.v1", JSON.stringify({ uiScale: 1.3 })));
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page);
    await page.getByTestId("menu-open").click();
    await page.getByTestId("sheet-info").click();
    await page.getByTestId("info-client").fill("Café Luna");
    await page.getByTestId("photo-dialog-ok").tap();
    await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
    await page.getByTestId("home-projects").tap();
    await expect(page.getByTestId("project-card").locator("img")).toHaveCount(1);
    await expect(page.getByTestId("client-chip")).toHaveText("Café Luna");
    await expect(page.getByTestId("photo-dialog-ok")).toBeInViewport();
    await page.screenshot({ path: "test-results/proyectos-tablet.png", animations: "disabled" });
    expect(errors).toEqual([]);
  });
});
