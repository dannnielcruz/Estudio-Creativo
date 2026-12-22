import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// Una guía que se suelta cerca del centro o del borde del lienzo cae exactamente en él.
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { w: s.doc.width, h: s.doc.height, guides: (s.doc.guides ?? []).map((g: any) => ({ axis: g.axis, pos: g.pos })) };
  });

for (const space of ["Foto", "Vector", "Motion", "UI / Web"]) {
  test(`guías con imán en ${space}`, async ({ page }) => {
    await boot(page);
    await createFromHome(page, space);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setShowRulers(true));
    const ruler = page.getByTestId("ruler-v").first(); // la regla izquierda saca guías verticales
    await expect(ruler).toBeVisible();
    await page.waitForTimeout(300);
    const r = (await ruler.boundingBox())!;
    // Centro del lienzo, o de la primera pantalla en UI, en coordenadas del documento.
    const center = await page.evaluate((ws) => {
      const d = (window as any).__studio.useApp.getState().doc;
      if (ws !== "UI / Web") return d.width / 2;
      const screen: any = Object.values(d.ui.nodes).find((n: any) => n.device);
      return screen.x + screen.w / 2;
    }, space);
    const scale = await page.evaluate(() => {
      const marks = [...document.querySelectorAll<HTMLElement>('[data-testid="ruler-h"] span')];
      const [a, b] = [marks[0], marks[marks.length - 1]];
      return {
        x0: a.getBoundingClientRect().x,
        v0: Number(a.textContent),
        k: (b.getBoundingClientRect().x - a.getBoundingClientRect().x) / (Number(b.textContent) - Number(a.textContent)),
      };
    });
    const target = scale.x0 + (center - scale.v0) * scale.k;
    await page.mouse.move(r.x + r.width / 2, r.y + 200);
    await page.mouse.down();
    await page.mouse.move(target + 3, r.y + 220, { steps: 6 });
    await page.mouse.up();
    const s = await state(page);
    expect(s.guides).toHaveLength(1);
    expect(s.guides[0].axis).toBe("x");
    expect(s.guides[0].pos).toBe(Math.round(center));
  });
}
