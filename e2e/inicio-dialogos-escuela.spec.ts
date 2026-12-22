import { expect, test } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

test.describe("Inicio: diálogos, nube y Escuela", () => {
  test("el velo de Crear proyecto cubre toda la ventana (también los costados)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await page.getByTestId("home-create-open").click();
    const scrim = page.locator(".modal-scrim");
    const b = (await scrim.boundingBox())!;
    expect([b.x, b.y, b.width, b.height]).toEqual([0, 0, 1280, 800]);
    // Ningún control de la barra queda al descubierto: en los costados responde el velo.
    for (const x of [8, 30, 1272]) {
      const covered = await page.evaluate((px) => !!document.elementFromPoint(px, 38)?.closest(".modal-scrim"), x);
      expect(covered, `x=${x}`).toBe(true);
    }
  });

  test("«Abrir desde la nube» apagado explica por qué al pasar el cursor", async ({ page }) => {
    await boot(page);
    const btn = page.getByTestId("home-cloud");
    await expect(btn).toHaveAttribute("aria-disabled", "true");
    await btn.hover();
    const tip = page.locator(".tip.show");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("app de escritorio");
    await btn.focus();
    await expect(tip).toContainText("app de escritorio");
  });

  test("las tarjetas grandes del bento llevan una muestra visual", async ({ page }) => {
    await boot(page);
    for (const ws of ["foto", "vector", "revelado", "video"])
      await expect(page.locator(`.card[data-ws="${ws}"] svg.card-art`)).toBeVisible();
    await expect(page.locator(`.card[data-ws="motion"] svg.card-art`)).toHaveCount(0);
  });

  test("Escuela: isla redondeada bajo la barra, sin cortarla, con su fondo propio", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await page.getByTestId("home-school").click();
    const school = page.getByTestId("school");
    await expect(school).toBeVisible();
    const s = (await school.boundingBox())!;
    const t = (await page.locator("header.topbar").boundingBox())!;
    expect(s.y).toBeGreaterThanOrEqual(t.y + t.height);
    expect(s.x).toBeGreaterThan(0);
    expect(s.x + s.width).toBeLessThan(1280);
    expect(s.y + s.height).toBeLessThan(800);
    const css = await school.evaluate((el) => {
      const c = getComputedStyle(el);
      return { r: parseFloat(c.borderTopLeftRadius), bg: c.backgroundImage };
    });
    expect(css.r).toBeGreaterThanOrEqual(20);
    expect(css.bg).toContain("radial-gradient");
    // La barra principal sigue completa y activa.
    const hit = await page.evaluate(() => !!document.elementFromPoint(200, 38)?.closest("header.topbar"));
    expect(hit).toBe(true);
    // Las tarjetas de curso son mates (sin cristal).
    const blur = await page
      .locator(".school-course")
      .first()
      .evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(blur === "none" || blur === "").toBe(true);
  });
});

test.describe("Vector y Foto: ajustes posteriores", () => {
  test("«Desagrupar» solo aparece cuando la selección tiene un grupo", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Vector");
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const s = (window as any).__studio.useApp.getState();
      const a = D.newShapeLayer({ x: 10, y: 10, shape: "rect" });
      const b = D.newShapeLayer({ x: 200, y: 10, shape: "rect" });
      s.commit("Formas", (d: any) => D.addLayer(D.addLayer(d, a, null), b, null));
      (window as any).__studio.useVector.getState().setSel([a.id]);
    }, DOC);
    const bar = page.locator(".optionsbar.vector-opts");
    await expect(bar.getByRole("button", { name: /Desagrupar/ })).toHaveCount(0);
    await page.evaluate(() => {
      const st = (window as any).__studio;
      const ids = st.useApp.getState().doc.layers.map((l: any) => l.id);
      st.useVector.getState().setSel(ids);
    });
    await bar
      .getByRole("button", { name: /Agrupar/ })
      .first()
      .click();
    await expect(bar.getByRole("button", { name: /Desagrupar/ })).toBeVisible();
  });

  test("el fondo del lienzo se puede cambiar después de crear (y deshacer)", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    const bg = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.background);
    expect(await bg()).toBe("#ffffff");
    await page.getByTestId("image-menu").click();
    await page.getByTestId("img-bg-clear").click();
    expect(await bg()).toBeNull();
    await page.keyboard.press("Control+z");
    expect(await bg()).toBe("#ffffff");
  });
});
