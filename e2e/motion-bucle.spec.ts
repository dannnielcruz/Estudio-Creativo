import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Motion: repetir la animación de una capa en bucle desde el panel", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const app = (window as any).__studio.useApp;
    await app.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "motion");
    app.getState().commit("Capa", (d: any) => ({
      ...d,
      layers: [
        {
          id: "L1",
          kind: "shape",
          shape: "rect",
          name: "Caja",
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: "normal",
          x: 0,
          y: 0,
          width: 50,
          height: 50,
          fill: "#ff0000",
          stroke: null,
          strokeWidth: 0,
          radius: 0,
        },
      ],
    }));
    app.getState().commit("Animar", (d: any) => {
      let n = D.toggleAnimated(d, null, "L1", "x", 0);
      n = D.toggleKeyframe(n, null, "L1", "x", 1);
      return D.setPropValue(n, null, "L1", "x", 200, 1);
    });
    app.getState().setActive("L1");
  }, DOC);
  const x = (t: number) =>
    page.evaluate(
      async ([DOC, t]) => {
        const D: any = await import(/* @vite-ignore */ DOC as string);
        const d = (window as any).__studio.useApp.getState().doc;
        return D.valueAt(D.activeComp(D.getMotion(d)).anims.L1, "x", t as number);
      },
      [DOC, t] as const,
    );
  const end = await x(1);
  expect(await x(1.5)).toBe(end);
  await page.getByTestId("mo-loop").selectOption("pingpong");
  await expect.poll(() => x(2)).toBe(await x(0));
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect(await x(1.5)).toBe(end);
  expect(errors).toEqual([]);
});
