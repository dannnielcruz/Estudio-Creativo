import { expect, test } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

test("Motion: desenfoque y sombra animables se ven en el fotograma", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  const id = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const r = D.newShapeLayer({ x: 200, y: 200, width: 200, height: 200, fill: "#ff0000", name: "Caja" });
    s.commit("Capa", (d: any) => D.addLayer(d, r, null));
    (window as any).__studio.useApp.setState({ activeLayerId: r.id });
    s.commit("Desenfoque", (d: any) => {
      let x = D.toggleAnimated(d, null, r.id, "blur", 0);
      x = D.setPropValue(x, null, r.id, "blur", 0, 0);
      x = D.setPropValue(D.toggleKeyframe(x, null, r.id, "blur", 2), null, r.id, "blur", 24, 2);
      return x;
    });
    return r.id as string;
  }, DOC);

  const stats = (t: number) =>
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
      let solid = 0,
        soft = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 250) solid++;
        else if (d[i + 3] > 8) soft++;
      }
      return { solid, soft };
    }, t);

  const sharp = await stats(0);
  expect(sharp.solid).toBeGreaterThan(39000);
  expect(sharp.soft).toBeLessThan(50);
  const blurred = await stats(2);
  expect(blurred.soft).toBeGreaterThan(2000);
  expect(blurred.solid).toBeLessThan(sharp.solid * 0.9);

  // Sombra animada: opacidad 100 % y desplazamiento, fuera de la caja aparecen píxeles.
  await page.evaluate(
    async ([DOC, id]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      (window as any).__studio.useApp.getState().commit("Sombra", (d: any) => {
        let x = D.setPropValue(d, null, id, "blur", 0, 0);
        x = D.toggleAnimated(x, null, id, "blur", 0); // quita la animación del desenfoque
        x = D.setPropValue(x, null, id, "shadowOpacity", 100, 0);
        x = D.setPropValue(x, null, id, "shadowX", 60, 0);
        return x;
      });
    },
    [DOC, id],
  );
  const shadow = await stats(0);
  expect(shadow.solid).toBeGreaterThan(sharp.solid + 8000);

  // El respaldo por CPU también suaviza los bordes.
  const cpu = await page.evaluate(async () => {
    const R: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts");
    const c = document.createElement("canvas");
    c.width = 120;
    c.height = 120;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ff0000";
    x.fillRect(40, 40, 40, 40);
    R.cpuBlur(c, 10);
    const d = x.getImageData(0, 0, 120, 120).data;
    let soft = 0,
      sumA = 0;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] > 8 && d[i] < 247) soft++;
      sumA += d[i];
    }
    return { soft, sumA };
  });
  expect(cpu.soft).toBeGreaterThan(500);
  expect(Math.abs(cpu.sumA - 40 * 40 * 255)).toBeLessThan(40 * 40 * 255 * 0.03);
  expect(errors).toEqual([]);
});

test("Motion: brillo, tinte, ruido y ondas cambian el fotograma", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const R: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts");
    const s = (window as any).__studio.useApp.getState();
    const r = D.newShapeLayer({ x: 200, y: 200, width: 200, height: 200, fill: "#ff0000", name: "Caja" });
    s.commit("Capa", (d: any) => D.addLayer(d, r, null));
    const frame = (values: Record<string, number>) => {
      let doc = (window as any).__studio.useApp.getState().doc;
      for (const [prop, v] of Object.entries(values)) doc = D.setPropValue(doc, null, r.id, prop, v, 0);
      const comp = doc.timeline.comps.find((c: any) => c.id === doc.timeline.activeComp) ?? doc.timeline.comps[0];
      const c = document.createElement("canvas");
      c.width = doc.width;
      c.height = doc.height;
      const ctx = c.getContext("2d")!;
      R.renderMotionFrame(ctx, doc, comp, 0, { transparent: true });
      const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data) as number[];
      return { centre: at(300, 300), outside: at(190, 300), shifted: at(185, 230) };
    };
    return {
      plain: frame({}),
      glow: frame({ glow: 30 }),
      tint: frame({ tint: 100, tintHue: 240 }),
      noise: frame({ noise: 60 }),
      grad: frame({ waveAmp: 0, noise: 0, tint: 0, glow: 0, gradAmount: 100, gradHue: 240, gradHue2: 240 }),
      wave: frame({ waveAmp: 40, waveLength: 120 }),
    };
  }, DOC);
  expect(out.plain.outside[3]).toBe(0);
  expect(out.glow.outside[3]).toBeGreaterThan(10);
  expect(out.tint.centre[2]).toBeGreaterThan(out.tint.centre[0]);
  expect(out.noise.centre).not.toEqual(out.plain.centre);
  expect(out.grad.centre[2]).toBeGreaterThan(200);
  expect(out.wave.shifted[3]).toBeGreaterThan(200);
  expect(errors).toEqual([]);
});
