import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Contención: ningún menú, popover ni globo se sale de la ventana ni queda cortado, en ningún tamaño.
const SIZES = [
  [1024, 700],
  [1280, 800],
  [1440, 520], // altura baja
  [1720, 900],
] as const;

const inside = (r: { left: number; right: number; top: number; bottom: number }, vw: number, vh: number) =>
  r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5;

for (const [w, h] of SIZES) {
  test(`${w}×${h}: menús, Apariencia, selector de modos y globos caben en la ventana`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await boot(page);
    await createFromHome(page, "Foto");
    const visible = () =>
      page.evaluate(() => {
        const out: { name: string; left: number; right: number; top: number; bottom: number }[] = [];
        document.querySelectorAll<HTMLElement>(".menu-pop:not([hidden]),.appearance-pop,.ws-picker,.tip.show").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 0) out.push({ name: el.className, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
        });
        return { out, vw: document.documentElement.clientWidth, vh: window.innerHeight };
      });
    const check = async (label: string) => {
      await page.waitForTimeout(450);
      const { out, vw, vh } = await visible();
      expect(out.length, `${label}: hay una superficie abierta`).toBeGreaterThan(0);
      for (const r of out) expect(inside(r, vw, vh), `${label}: ${r.name} dentro de ${vw}×${vh} (${JSON.stringify(r)})`).toBe(true);
    };
    // Menús de la barra de Foto (el último queda pegado al borde derecho).
    for (const name of ["Capa", "Filtro", "Seleccionar", "Editar", "Imagen", "Vista"]) {
      await page.locator(".photo-menus .menu > .btn", { hasText: name }).first().click();
      await check(`menú ${name}`);
      await page.keyboard.press("Escape");
    }
    await page.getByTestId("appearance-open").click();
    await check("Apariencia");
    await page.keyboard.press("Escape");
    await page.getByTestId("window-menu").click();
    await check("Ventanas");
    await page.keyboard.press("Escape");
    await page.locator("header.topbar .ws-tab.active").click();
    await check("selector de modos");
    await page.keyboard.press("Escape");
    // Globo de una herramienta del borde (y del borde derecho).
    await page.getByTestId("appearance-open").hover();
    await page.waitForTimeout(900);
    await check("globo del borde derecho");
  });
}
