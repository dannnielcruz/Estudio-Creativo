import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Ningún menú desplegado queda por debajo de otra barra, en ningún espacio; el listado de herramientas se puede desplazar.
const SPACES = ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca y paletas"];

/** Opciones del menú abierto cuyo centro está tapado por algo ajeno al menú. */
const covered = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    for (const pop of document.querySelectorAll<HTMLElement>(".menu-pop:not([hidden]):not([data-ghost]),.appearance-pop")) {
      if (!pop.getClientRects().length) continue;
      for (const b of pop.querySelectorAll<HTMLElement>("button")) {
        b.scrollIntoView({ block: "nearest" });
        const r = b.getBoundingClientRect();
        if (!r.width) continue;
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (hit && !pop.contains(hit)) bad.push(`${b.textContent?.trim()} ← ${(hit as HTMLElement).className}`);
      }
    }
    return bad;
  });

for (const [w, h] of [
  [1280, 800],
  [1024, 720],
] as const)
  for (const space of SPACES) {
    test(`menús ${w}×${h}: nada tapa los de ${space}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await boot(page);
      await createFromHome(page, space);
      const triggers = page.locator('[aria-haspopup="menu"]:visible:not(.tool)');
      const found: string[] = [];
      for (let i = 0; i < (await triggers.count()); i++) {
        const t = triggers.nth(i);
        if (!(await t.isEnabled())) continue;
        await t.click();
        await page.waitForTimeout(200);
        found.push(...(await covered(page)));
        await page.keyboard.press("Escape");
        await page.mouse.click(2, h - 2);
      }
      expect(found).toEqual([]);
    });
  }

for (const [space, tablet] of [
  ["Foto", false],
  ["Vector", false],
  ["Foto", true],
  ["Vector", true],
] as const) {
  test(`el listado de herramientas de ${space}${tablet ? " (tablet)" : ""} conserva el scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 360 });
    await boot(page);
    if (tablet) await page.goto("/?tablet=1");
    await createFromHome(page, space);
    await page.getByTestId("tools-more").click();
    const fly = page.getByTestId("tool-fly");
    expect(await fly.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(40);
    await fly.hover();
    await page.mouse.wheel(0, 250);
    await page.waitForTimeout(500);
    expect(await fly.evaluate((e) => e.scrollTop)).toBeGreaterThan(40);
  });
}

test("un listado que no cabe ya tiene scroll al abrirse, sin esperar al siguiente cuadro", async ({ page }) => {
  // Con los cuadros retrasados, lo que dependa de requestAnimationFrame para caber en la ventana se nota siempre, no a veces.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => window.setTimeout(() => raf(f), 2000);
  });
  await page.setViewportSize({ width: 1280, height: 360 });
  await boot(page);
  await createFromHome(page, "Vector");
  await page.getByTestId("tools-more").click();
  expect(await page.getByTestId("tool-fly").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(40);
});
