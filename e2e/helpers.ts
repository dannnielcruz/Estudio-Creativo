import { expect, type Locator, type Page } from "@playwright/test";

export const DOC = "/@fs" + new URL("../packages/document/src/index.ts", import.meta.url).pathname;

/** Abre la app y recoge errores de consola/página para comprobarlos al final. */
export async function boot(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  return errors;
}

export const app = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { screen: s.screen, workspace: s.workspace, layers: s.doc?.layers.length ?? 0, name: s.doc?.name, dirty: s.dirty };
  });

/** Crea un proyecto desde la pantalla de inicio, como lo haría una persona. */
export async function createFromHome(page: Page, space = "Foto") {
  await page
    .locator("button.card", { hasText: new RegExp(`^\\s*${space}`) })
    .first()
    .click();
  // Sin preguntar no se crea nada: la tarjeta abre la configuración con el modo ya elegido.
  await page.getByTestId("np-create").click();
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText(space);
}

export const switchTo = (page: Page, label: string) => page.locator("nav.switcher button.ws-tab", { hasText: label }).click();

export const addRectLayer = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const layer = D.newShapeLayer({ x: 100, y: 100, shape: "rect" });
    st.commit("Forma", (d: any) => D.addLayer(d, layer, null));
  }, DOC);

/** Elige un color en el selector propio, como lo haría una persona: abrir, escribir el HEX y cerrar. */
export async function pickColor(page: Page, trigger: Locator, hex: string) {
  await trigger.click();
  const field = page.getByTestId("color-window").getByTestId("color-hex");
  await field.fill(hex);
  await field.press("Enter");
  await page.getByTestId("color-close").click();
  await expect(page.getByTestId("color-window")).toHaveCount(0);
}
