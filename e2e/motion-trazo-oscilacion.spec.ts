import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

/** Píxeles opacos de la capa dibujada en el instante t. */
const opaque = (page: Page, t: number) =>
  page.evaluate(async (t) => {
    const R: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts");
    const doc = (window as any).__studio.useApp.getState().doc;
    const comp = doc.timeline.comps.find((c: any) => c.id === doc.timeline.activeComp) ?? doc.timeline.comps[0];
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    const ctx = c.getContext("2d")!;
    R.renderMotionFrame(ctx, doc, comp, t, { transparent: true });
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0,
      sx = 0;
    for (let i = 0; i < d.length; i += 4)
      if (d[i + 3] > 128) {
        n++;
        sx += (i / 4) % c.width;
      }
    return { n, cx: n ? sx / n : 0 };
  }, t);

test.describe("Motion: recortar trazo y oscilación", () => {
  test("recortar trazo anima el trazo de 0 a 100 %", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Motion");
    const id = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const s = (window as any).__studio.useApp.getState();
      const l = D.newPathLayer({
        x: 100,
        y: 300,
        subpaths: [{ closed: false, nodes: [D.anchor(0, 0), D.anchor(600, 0)] }],
        fill: null,
        stroke: "#ff0000",
        strokeWidth: 30,
      });
      s.commit("Línea", (d: any) => D.addLayer(d, l, null));
      s.commit("Trazo", (d: any) => {
        let x = D.toggleAnimated(d, null, l.id, "trimEnd", 0);
        x = D.setPropValue(x, null, l.id, "trimEnd", 0, 0);
        return D.setPropValue(D.toggleKeyframe(x, null, l.id, "trimEnd", 2), null, l.id, "trimEnd", 100, 2);
      });
      return l.id as string;
    }, DOC);
    const none = await opaque(page, 0);
    const half = await opaque(page, 1);
    const full = await opaque(page, 2);
    expect(none.n).toBeLessThan(50);
    expect(half.n).toBeGreaterThan(full.n * 0.4);
    expect(half.n).toBeLessThan(full.n * 0.6);
    expect(full.n).toBeGreaterThan(15000);
    void id;
    expect(errors).toEqual([]);
  });

  test("la oscilación mueve la capa de forma determinista", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Motion");
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const s = (window as any).__studio.useApp.getState();
      const r = D.newShapeLayer({ x: 300, y: 300, width: 100, height: 100, fill: "#00aa00", name: "Caja" });
      // La semilla del ruido sale del id de la capa: con un id aleatorio, ~2 % de las veces los dos instantes caen casi juntos.
      r.id = "caja-oscilacion";
      s.commit("Capa", (d: any) => D.addLayer(d, r, null));
      s.commit("Oscilar", (d: any) => D.setPropValue(D.setPropValue(d, null, r.id, "wiggleX", 200, 0), null, r.id, "wiggleSpeed", 1, 0));
    }, DOC);
    const a = await opaque(page, 0.4),
      b = await opaque(page, 1.3),
      a2 = await opaque(page, 0.4);
    expect(a.cx).toBe(a2.cx);
    expect(Math.abs(a.cx - b.cx)).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });
});
