import { expect, test } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

test("Motion: mate de pista recorta la capa y oculta la fuente", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const red = D.newShapeLayer({ x: 100, y: 100, width: 200, height: 200, fill: "#ff0000", name: "Rojo" });
    const src = D.newShapeLayer({ x: 100, y: 100, width: 100, height: 100, fill: "#00ff00", name: "Fuente" });
    s.commit("Capas", (d: any) => D.addLayer(D.addLayer(d, red, null), src, null));
    (window as any).__studio.useApp.setState({ activeLayerId: red.id });
    return { red: red.id, src: src.id };
  }, DOC);

  const count = () =>
    page.evaluate(async () => {
      const R: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts");
      const s = (window as any).__studio.useApp.getState();
      const doc = s.doc;
      const comp = doc.timeline.comps.find((c: any) => c.id === doc.timeline.activeComp) ?? doc.timeline.comps[0];
      const c = document.createElement("canvas");
      c.width = doc.width;
      c.height = doc.height;
      const ctx = c.getContext("2d")!;
      R.renderMotionFrame(ctx, doc, comp, 0, { transparent: true });
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let red = 0,
        green = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 250) continue;
        if (d[i] > 215 && d[i + 1] < 40) red++;
        if (d[i + 1] > 215 && d[i] < 40) green++;
      }
      return { red, green };
    });

  const before = await count();
  expect(before.red).toBeGreaterThan(25000);
  expect(before.green).toBeGreaterThan(5000);

  await page.getByLabel("Mate de pista").selectOption(ids.src);
  const after = await count();
  expect(after.green).toBe(0); // la fuente deja de verse
  expect(after.red).toBeGreaterThan(8000);
  expect(after.red).toBeLessThan(12000); // solo el cuarto cubierto por la fuente

  await page.getByLabel("Modo del mate").selectOption("alphaInv");
  const inv = await count();
  expect(inv.green).toBe(0);
  expect(inv.red).toBeGreaterThan(28000);
  expect(Math.abs(inv.red + after.red - 40000)).toBeLessThan(800);

  await page.getByLabel("Mate de pista").selectOption("");
  const none = await count();
  expect(none.red).toBe(before.red);
  expect(none.green).toBe(before.green);
  expect(errors).toEqual([]);
});
