import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Buscador inteligente (Ctrl/⌘ K): encuentra con paráfrasis y errores, ejecuta y cambia de espacio.
test.describe("buscador inteligente", () => {
  test("Ctrl+K abre, Esc cierra y devuelve el foco", async ({ page }) => {
    const errors = await boot(page);
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("palette")).toBeVisible();
    await expect(page.getByTestId("palette-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("palette")).toBeHidden();
    await page.getByTestId("search-open").click();
    await expect(page.getByTestId("palette")).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("palette")).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("paráfrasis y errores de escritura llegan a la función", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    const find = async (q: string) => {
      await page.keyboard.press("Control+k");
      await page.getByTestId("palette-input").fill(q);
      const first = page.locator(".palette-item").first();
      await expect(first).toBeVisible();
      const ids = await page.locator(".palette-item").evaluateAll((els) => els.slice(0, 3).map((e) => (e as HTMLElement).dataset.id));
      await page.keyboard.press("Escape");
      return ids;
    };
    expect(await find("hacer transparente el fondo")).toContain("ia.quitar-fondo");
    expect(await find("desenfocar")).toContain("filtro.blur");
    expect(await find("pinzel")).toContain("herramienta.foto.brush");
    expect(await find("figma")).toContain("espacio.ui");
  });

  test("Enter ejecuta: herramienta y cambio de espacio", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("lazo");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("palette")).toBeHidden();
    await expect(page.locator('.toolbar [data-tool="lasso"]')).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("pluma bezier");
    await page.keyboard.press("Enter");
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.vector.tool)).toBe("pen");

    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("modo oscuro");
    await page.locator(".palette-item").first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("sin proyecto: los comandos de edición avisan y los de espacio crean uno", async ({ page }) => {
    await boot(page);
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("blur");
    await expect(page.locator(".palette-item.off").first()).toBeVisible();
    // La paleta crece desde el botón: se pulsa cuando la lista ya está a la vista.
    await page.waitForFunction(() => !document.querySelector(".palette")!.getAnimations().length);
    await page.locator(".palette-item.off").first().click({ force: true });
    await expect(page.locator(".toast")).toContainText("proyecto");
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("premiere");
    await page.keyboard.press("Enter");
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Video");
  });

  test("consulta sin sentido muestra mensaje y las flechas navegan", async ({ page }) => {
    await boot(page);
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("xqzvwk jjjj");
    await expect(page.getByTestId("palette-empty")).toBeVisible();
    await page.getByTestId("palette-input").fill("guardar");
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(".palette-item").nth(1)).toHaveAttribute("aria-selected", "true");
  });
});
