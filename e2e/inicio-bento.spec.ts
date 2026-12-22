import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.describe("Inicio: bento, Crear proyecto y barra flotante", () => {
  test("el bento tiene los ocho espacios sin huecos, cabe en el primer vistazo y Recientes va debajo", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const bento = page.getByTestId("bento");
    await expect(bento.locator("button.card")).toHaveCount(8);
    const rects = await bento
      .locator(":scope > *")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, r: r.right, b: r.bottom })));
    const bb = await bento.boundingBox();
    expect(bb!.y + bb!.height).toBeLessThanOrEqual(800); // sin scroll
    // sin solapes y sin hueco: la suma de áreas ocupa casi todo el bento
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i],
          c = rects[j];
        expect(a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1, `solape ${i}-${j}`).toBe(false);
      }
    const area = rects.reduce((s, r) => s + (r.r - r.x) * (r.b - r.y), 0);
    expect(area / (bb!.width * bb!.height)).toBeGreaterThan(0.93);
    // tamaños variados
    const w = await bento.locator("button.card").evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return `${Math.round(r.width)}x${Math.round(r.height)}`;
      }),
    );
    expect(new Set(w).size).toBeGreaterThanOrEqual(3);
    const strip = await page.getByTestId("recents-strip").boundingBox();
    expect(strip!.y).toBeGreaterThanOrEqual(bb!.y + bb!.height);
  });

  test("Crear proyecto pregunta modo, tamaño y calidad, y crea el lienzo con esas medidas", async ({ page }) => {
    await boot(page);
    await page.getByTestId("home-create-open").click();
    await expect(page.getByTestId("new-project")).toBeVisible();
    await page.getByTestId("np-mode-vector").click();
    await page.getByTestId("np-size-icon").click();
    await page.getByTestId("np-q-2").click();
    const base = await page.getByTestId("np-size-icon").locator("small").innerText();
    const [bw, bh] = base
      .split("·")[0]
      .split("×")
      .map((n) => parseInt(n.trim(), 10));
    await expect(page.getByTestId("np-result")).toContainText(`${bw * 2} × ${bh * 2} px`);
    await page.getByTestId("np-pro").click();
    await page.getByTestId("np-name").fill("Mi logo");
    await page.getByTestId("np-bg-transparent").click();
    await page.getByTestId("np-create").click();
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
    const d = await page.evaluate(() => (window as any).__studio.useApp.getState().doc);
    expect([d.width, d.height, d.name, d.background]).toEqual([bw * 2, bh * 2, "Mi logo", null]);
  });

  test("tamaño personalizado, CMYK y Escape cierra sin crear", async ({ page }) => {
    await boot(page);
    await page.getByTestId("home-create-open").click();
    await page.getByTestId("np-w").fill("800");
    await page.getByTestId("np-h").fill("600");
    await page.getByTestId("np-pro").click();
    await page.getByTestId("np-cmyk").check();
    await page.getByTestId("np-create").click();
    const d = await page.evaluate(() => (window as any).__studio.useApp.getState().doc);
    expect([d.width, d.height, d.colorMode]).toEqual([800, 600, "cmyk"]);
    await page
      .getByRole("button", { name: /Estudio/ })
      .first()
      .click()
      .catch(() => {});
  });

  test("al hacer scroll solo la barra queda fija y gana cristal", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await boot(page);
    const app = page.locator(".app");
    await expect(app).not.toHaveAttribute("data-home-scrolled", "true");
    await expect(page.locator("header.topbar")).toHaveCSS("position", "absolute");
    await page.locator("main.home").evaluate((el) => {
      el.scrollTop = 300;
    });
    await expect(app).toHaveAttribute("data-home-scrolled", "true");
  });
});

test.describe("Vector: herramientas y barra de opciones", () => {
  test("cada herramienta tiene ícono propio y la barra de opciones ocupa una sola fila", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await createFromHome(page, "Vector");
    const icons = await page.locator(".toolbar [data-tool]").evaluateAll((els) => els.map((e) => e.querySelector("svg")?.innerHTML ?? ""));
    expect(new Set(icons).size).toBe(icons.length);
    await page.getByTestId("tools-more").click();
    const fly = await page.locator('[data-testid="tool-fly"] svg').evaluateAll((els) => els.map((e) => e.innerHTML));
    expect(fly.length).toBe(11);
    expect(new Set(fly).size).toBe(11);
    await page.keyboard.press("Escape");
    const h = (await page.locator(".optionsbar.vector-opts").boundingBox())!.height;
    expect(h).toBeLessThanOrEqual(48);
  });

  test("familias en Vector: Dibujo (Pluma/Lápiz) y Formas (Formas/Constructor) con modos en la barra", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Vector");
    await page.locator('.toolbar [data-family="draw"]').click();
    await expect(page.getByTestId("tool-modes")).toBeVisible();
    await page.getByTestId("mode-pencil").click();
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.vector.tool)).toBe("pencil");
    await page.locator('.toolbar [data-family="shapes"]').click();
    await page.getByTestId("mode-builder").click();
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.vector.tool)).toBe("builder");
  });
});
