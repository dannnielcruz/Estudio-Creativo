import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome, switchTo } from "./helpers";

const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const samples = async (page: Page, n: number) => {
  await frames(page);
  await page.waitForTimeout(80);
  return page.evaluate((n) => {
    const c = document.querySelector("canvas")!;
    const ctx = c.getContext("2d")!;
    const out: number[][] = [];
    for (let i = 0; i < n; i++)
      out.push(Array.from(ctx.getImageData(Math.floor(c.width * (0.3 + 0.01 * i)), Math.floor(c.height * 0.5), 1, 1).data));
    return out;
  }, n);
};
/** Capa de pintura gris medio con los ajustes dados aplicados. */
async function grayLayer(page: Page, adj: Record<string, number>) {
  await page.evaluate(
    async ([DOC, adj]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setTool("bucket");
      s.setColors({ fg: "#808080" });
      s.setSelection({ x: 0, y: 0, width: s.doc.width, height: s.doc.height });
    },
    [DOC, adj] as const,
  );
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + r.w * 0.5, r.y + r.h * 0.5);
  await page.evaluate(
    async ([DOC, adj]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const s = (window as any).__studio.useApp.getState();
      s.setSelection(null);
      const id = s.activeLayerId;
      s.commit("Ajustes", (d: any) => D.setLayerAdjustments(d, id, { ...D.defaultAdjustments(), ...adj }));
    },
    [DOC, adj] as const,
  );
}

test.describe("Revelado: neblina, grano, ruido y graduación", () => {
  test("el grano rompe el gris plano", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await grayLayer(page, { grain: 80 });
    const s = await samples(page, 12);
    const vals = new Set(s.map((p) => p[0]));
    expect(vals.size).toBeGreaterThan(3);
    expect(errors).toEqual([]);
  });

  test("graduación de color tiñe de rojo las luces", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await grayLayer(page, { toneHighHue: 0, toneHighSat: 100 });
    const [p] = await samples(page, 1);
    expect(p[0] - p[2]).toBeGreaterThan(15); // ya no es gris neutro: virado a rojo
    expect(errors).toEqual([]);
  });

  test("el panel muestra los controles nuevos", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await grayLayer(page, {});
    await switchTo(page, "Revelado");
    for (const t of ["Quitar neblina", "Textura", "Reducir ruido", "Grano", "Sombras: tono", "Luces: intensidad"])
      await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
