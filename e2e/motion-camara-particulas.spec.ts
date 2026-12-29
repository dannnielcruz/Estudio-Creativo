import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

/** Píxeles opacos y caja que ocupan en el fotograma `t`. */
const frame = (page: Page, t: number) =>
  page.evaluate(async (t) => {
    const R: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts");
    const doc = (window as any).__studio.useApp.getState().doc;
    const comp = doc.timeline.comps.find((c: any) => c.id === doc.timeline.activeComp);
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    const ctx = c.getContext("2d")!;
    R.renderMotionFrame(ctx, doc, comp, t, { transparent: true });
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0,
      x0 = c.width,
      x1 = 0;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] < 128) continue;
      n++;
      const x = ((i - 3) / 4) % c.width;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
    }
    return { n, width: x1 - x0 };
  }, t);

test("Motion: la cámara 2.5D acerca la capa y las partículas emiten copias", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const r = D.newShapeLayer({ x: s.doc.width / 2 - 50, y: s.doc.height / 2 - 50, width: 100, height: 100 });
    s.commit("Capa", (d: any) => D.addLayer(d, r, null));
    (window as any).__studio.useApp.setState({ activeLayerId: r.id });
  }, DOC);
  const plain = await frame(page, 0);

  await page.getByRole("button", { name: "Cámara 2.5D" }).click();
  await page.getByTestId("camera-on").check();
  await expect(page.getByTestId("camera-row")).toBeVisible();
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    s.commit("Cámara", (d: any) => D.setPropValue(d, null, D.CAMERA_ID, "z", Math.max(d.width, d.height) * 0.6, 0));
  }, DOC);
  const near = await frame(page, 0);
  expect(near.width).toBeGreaterThan(plain.width * 1.8);

  await page.getByTestId("camera-on").uncheck();
  await page.getByRole("button", { name: "Partículas" }).click();
  await page.getByTestId("particles-preset").selectOption("confeti");
  const burst = await frame(page, 1.5);
  expect(burst.width).toBeGreaterThan(plain.width * 3);
  expect(await frame(page, 1.5)).toEqual(burst);
  expect(errors).toEqual([]);
});
