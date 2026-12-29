import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Auditoría de interfaz: en pantallas chicas el selector de modos no se recorta, la barra superior
// no desborda y ningún panel lateral ni barra de opciones queda cortada por la derecha.
const SPACES = ["Foto", "Dibujo", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"];

for (const [w, h] of [
  [1100, 700],
  [1280, 800],
] as const) {
  for (const space of SPACES) {
    test(`pantalla ${w}×${h} · ${space}: selector de modos y barra superior completos`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await boot(page);
      await createFromHome(page, space);
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const top = document.querySelector("header.topbar") as HTMLElement;
        const tabs = Array.from(top.querySelectorAll<HTMLElement>(".ws-tab:not(.ws-more)")).map((t) => {
          const b = t.getBoundingClientRect();
          return { w: b.width, left: b.left, right: b.right };
        });
        const sw = document.querySelector("nav.switcher") as HTMLElement;
        const swr = sw.getBoundingClientRect();
        return {
          tabs,
          swScroll: sw.scrollWidth - sw.clientWidth,
          swRight: swr.right,
          topScroll: top.scrollWidth - top.clientWidth,
          vw: window.innerWidth,
          doc: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      // Los nueve modos siguen al alcance: los que no caben pasan al menú «Más», nunca se recortan.
      const more = page.getByTestId("ws-more");
      if (r.tabs.length < 9) {
        await expect(more).toBeVisible();
        await more.click();
        await expect(page.locator('[data-testid^="ws-more-"]')).toHaveCount(9 - r.tabs.length);
        await page.keyboard.press("Escape");
      } else await expect(more).toHaveCount(0);
      for (const t of r.tabs) {
        expect(t.w).toBeGreaterThanOrEqual(28);
        expect(t.right).toBeLessThanOrEqual(r.swRight + 1);
      }
      expect(r.swScroll, "el selector no debe recortar pestañas").toBeLessThanOrEqual(1);
      expect(r.topScroll, "la barra superior no desborda").toBeLessThanOrEqual(1);
      expect(r.doc, "sin scroll horizontal de página").toBeLessThanOrEqual(0);
    });
  }
}

test("Marca: la paleta se muestra como fila de muestras y no hereda el estilo del buscador", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page);
  await createFromHome(page, "Marca");
  const sw = page.locator(".swatches .chipcolor");
  await expect(sw.first()).toBeVisible();
  const ys = await sw.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(ys).size, "las muestras comparten fila").toBe(1);
});

test("Video: la barra de la línea de tiempo llega entera a todos los anchos de 1280 a 1920", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Video");
  for (let width = 1280; width <= 1920; width += 40) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const cut = await page.locator(".tl-toolbar").evaluate((bar) => {
      const b = bar.getBoundingClientRect();
      return [...bar.querySelectorAll("button, input")].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width) return [];
        const inside = r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return inside && (el.contains(hit) || (el as HTMLButtonElement).disabled) ? [] : [el.getAttribute("aria-label") || el.textContent];
      });
    });
    expect(cut, `${width} px`).toEqual([]);
  }
});
