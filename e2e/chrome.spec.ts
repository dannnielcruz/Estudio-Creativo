import { expect, test } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

// "Tinta y luz": comportamiento del chrome (menús, paneles, enfoque, tooltips, switcher, Home).
test.describe("chrome Tinta y luz", () => {
  test("Inicio: recientes primero, espacios y tamaños plegados", async ({ page }) => {
    const errors = await boot(page);
    const order = await page.locator("main.home h2").allTextContents();
    expect(order.slice(0, 3)).toEqual(["Crear proyecto", "Recientes", "Tamaños rápidos"]);
    await expect(page.locator(".presets button.preset").first()).toBeHidden();
    await page.getByRole("button", { name: /Tamaños rápidos/ }).click();
    await expect(page.locator(".presets button.preset").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("menús por clic: Esc cierra y las flechas navegan", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    const trigger = page.getByRole("button", { name: "Exportar" });
    const pop = page.locator(".menu", { has: trigger }).locator(".menu-pop[role=menu]");
    await expect(pop).toBeHidden();
    await trigger.hover(); // el hover NO abre
    await expect(pop).toBeHidden();
    await trigger.click();
    const items = pop.getByRole("menuitem");
    await expect(items).toHaveCount(6);
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("panel derecho colapsable, modo enfoque y memoria de secciones", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    const panel = page.locator(".sidepanel").first();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Control+.");
    await expect(panel).toBeHidden();
    await page.keyboard.press("Control+.");
    await expect(panel).toBeVisible();
    // Sección plegada: se recuerda al cambiar de espacio y volver
    const hist = page.locator(".side-section", { hasText: "Historial" });
    await expect(hist).toHaveAttribute("data-open", "true");
    await hist.getByRole("button", { name: /Historial/ }).click();
    await expect(hist).toHaveAttribute("data-open", "false");
    await switchTo(page, "Vector");
    await switchTo(page, "Foto");
    await expect(page.locator(".side-section", { hasText: "Historial" })).toHaveAttribute("data-open", "false");
    // Enfoque: oculta el chrome y Esc lo devuelve
    await page.keyboard.press("Control+\\");
    await expect(page.locator("header.topbar")).toBeHidden();
    await expect(page.locator(".toolbar")).toBeHidden();
    await expect(page.locator(".viewport canvas, .viewport .stage").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("header.topbar")).toBeVisible();
    await expect(page.locator(".toolbar")).toBeVisible();
  });

  test("tooltip propio con el atajo en pastilla", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    await page.getByRole("button", { name: "Deshacer" }).hover();
    const tip = page.locator(".tip.show");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Deshacer");
    await expect(tip.locator("kbd")).toHaveCount(3); // Ctrl, ⌘, Z
    // El título nativo ya no compite con el tooltip
    await expect(page.getByRole("button", { name: "Deshacer" })).not.toHaveAttribute("title", /.+/);
  });

  test("la píldora del switcher sigue al espacio activo sin recargar el proyecto", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    await page.evaluate(() => (window as any).__studio.useApp.setState({ __marker: 42 }));
    for (const sp of ["Vector", "Revelado", "Foto"]) {
      await switchTo(page, sp);
      await page.waitForTimeout(350);
      const [tab, pill] = await Promise.all([
        page.locator("nav.switcher .ws-tab.active").boundingBox(),
        page.locator("nav.switcher .ws-pill").boundingBox(),
      ]);
      expect(Math.abs(tab!.x - pill!.x)).toBeLessThan(2);
      expect(Math.abs(tab!.width - pill!.width)).toBeLessThan(2);
    }
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().__marker)).toBe(42);
  });

  test("el slider muestra el valor flotante mientras se arrastra", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    await page.keyboard.press("b");
    const range = page.locator(".optionsbar input[type=range]").first();
    const box = (await range.boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await expect(page.locator(".range-bubble.show")).toBeVisible();
    await page.mouse.up();
    await expect(page.locator(".range-bubble.show")).toHaveCount(0);
  });

  test("«+ Imagen» desliza con el panel y conserva sus transiciones de botón", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    const fab = page.locator(".fab");
    const props = await fab.evaluate((el) => getComputedStyle(el).transitionProperty);
    for (const p of ["right", "background-color", "scale", "box-shadow"]) expect(props).toContain(p);
    const right = () => fab.evaluate((el) => parseFloat(getComputedStyle(el).right));
    const open = await right();
    // El valor intermedio se toma deteniendo la propia transición: esperar unos milisegundos fallaba en máquinas lentas.
    await fab.evaluate((el) =>
      el.addEventListener("transitionrun", function sample(e) {
        if ((e as TransitionEvent).propertyName !== "right") return;
        el.removeEventListener("transitionrun", sample);
        const a = el.getAnimations().find((x) => (x as CSSTransition).transitionProperty === "right")!;
        a.pause();
        a.currentTime = Number(a.effect!.getComputedTiming().duration) / 4;
        (el as HTMLElement).dataset.mid = getComputedStyle(el).right;
        a.play();
      }),
    );
    await page.keyboard.press("Control+.");
    await expect(fab).toHaveAttribute("data-mid", /px/);
    const mid = parseFloat((await fab.getAttribute("data-mid"))!);
    await page.waitForTimeout(500);
    const closed = await right();
    expect(closed).toBeLessThan(open - 100);
    expect(mid).toBeLessThan(open);
    expect(mid).toBeGreaterThan(closed);
    // También en enfoque se queda dentro de la isla del lienzo
    await page.keyboard.press("Control+.");
    await page.keyboard.press("Control+\\");
    await page.waitForTimeout(600);
    const vp = (await page.locator(".viewport").boundingBox())!;
    const f = (await fab.boundingBox())!;
    expect(f.x + f.width).toBeLessThanOrEqual(vp.x + vp.width + 1);
  });
});
