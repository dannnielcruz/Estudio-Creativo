import { expect, test } from "@playwright/test";
import { createFromHome, switchTo } from "./helpers";

test.use({ viewport: { width: 1480, height: 924 } });

async function bootTablet(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  return errors;
}
const panelX = (page: import("@playwright/test").Page, sel: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((el) => el.getBoundingClientRect().left);

test("Tablet: los paneles son cajones que se abren con la pestaña, el borde y se cierran al tocar el lienzo", async ({ page }) => {
  const errors = await bootTablet(page);
  await expect(page.locator(".app")).toHaveAttribute("data-input", "touch");
  await createFromHome(page, "Foto");
  const vw = 1480;
  expect(await panelX(page, ".ws-photo .sidepanel")).toBeGreaterThan(vw - 5); // cerrado: fuera de pantalla
  const canvas = await page.locator(".viewport").boundingBox();
  expect(canvas!.width).toBeGreaterThan(vw - 120); // el lienzo ocupa casi todo el ancho
  await page.getByTestId("handle-right").click();
  await expect(page.locator(".app")).toHaveAttribute("data-drawer", "right");
  await page.waitForTimeout(400);
  expect(await panelX(page, ".ws-photo .sidepanel")).toBeLessThan(vw - 300);
  await page.mouse.click(400, 500); // tocar el lienzo cierra
  await expect(page.locator(".app")).toHaveAttribute("data-drawer", "none");
  // Cambiar de espacio también cierra y los paneles izquierdos usan la pestaña izquierda.
  await switchTo(page, "UI");
  await expect(page.getByTestId("handle-left")).toBeVisible();
  await page.getByTestId("handle-left").click();
  await page.waitForTimeout(400);
  expect(await panelX(page, ".ws-ui .sidepanel.ui-left")).toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("Tablet: las herramientas miden al menos 48 px y en escritorio no hay pestañas", async ({ page }) => {
  await bootTablet(page);
  await createFromHome(page, "Foto");
  const box = await page.locator(".toolbar .tool").first().boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(48);
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await page.goto("/?");
  await page.evaluate(() => localStorage.setItem("estudio.touch.v1", JSON.stringify({ tabletMode: "off" })));
  await page.goto("/");
  await expect(page.locator(".app")).toHaveAttribute("data-input", "pointer");
  await expect(page.getByTestId("handle-right")).toHaveCount(0);
});

test.describe("DeX: ratón conectado", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36" });
  test("la interfaz pasa a escritorio al usar el ratón y se puede fijar a mano", async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => !!(window as any).__studio);
    await expect(page.locator(".app")).toHaveAttribute("data-input", "touch"); // Android sin ratón = tablet
    await page.mouse.move(300, 300);
    await page.mouse.move(340, 320);
    await expect(page.locator(".app")).toHaveAttribute("data-input", "pointer");
    // Fijarla a «Tablet» con el selector de Apariencia.
    await page.getByTestId("appearance-open").click();
    await page.getByTestId("layout-on").click();
    await expect(page.locator(".app")).toHaveAttribute("data-input", "touch");
    await page.getByTestId("layout-auto").click();
    await expect(page.locator(".app")).toHaveAttribute("data-input", "pointer"); // ratón aún activo
  });
});
