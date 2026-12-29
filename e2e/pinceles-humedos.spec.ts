import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

/** Traza en horizontal con el lápiz, en fracciones del lienzo. */
const stroke = (page: Page, y: number, x0: number, x1: number, color: string) =>
  page.evaluate(
    async ([y, x0, x1, color]) => {
      Element.prototype.setPointerCapture = () => {};
      (window as any).__studio.useApp.setState({ fg: color });
      const stage = document.querySelector(".viewport .stage")!;
      const r = stage.querySelector("canvas")!.getBoundingClientRect();
      const send = (type: string, t: number) =>
        stage.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerType: "pen",
            pointerId: 9,
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: r.left + r.width * ((x0 as number) + ((x1 as number) - (x0 as number)) * t),
            clientY: r.top + r.height * (y as number),
            pressure: 0.7,
          }),
        );
      const frame = () => new Promise((res) => requestAnimationFrame(res));
      send("pointerdown", 0);
      for (let i = 1; i <= 20; i++) {
        await frame();
        send("pointermove", i / 20);
      }
      send("pointerup", 1);
      await frame();
      await frame();
    },
    [y, x0, x1, color] as const,
  );

/** Color que se ve en un punto del lienzo (fracciones). */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas")!;
      const copy = document.createElement("canvas");
      copy.width = c.width;
      copy.height = c.height;
      const g = copy.getContext("2d")!;
      g.drawImage(c, 0, 0);
      return [...g.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data];
    },
    [x, y] as const,
  );

test("óleo y acuarela desde Dibujo: el óleo arrastra color, la acuarela pinta y todo se deshace", async ({ page }) => {
  const errors = await boot(page);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await page.getByTestId("draw-enter").click();
  await page.getByTestId("draw-first-ok").click();
  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Básicos").click();
  await page.getByTestId("draw-preset-duro").click();
  await page.getByTestId("draw-settings").click();
  await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ brushSize: 90 }));
  await stroke(page, 0.5, 0.15, 0.4, "#d00000");

  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Pintura").click();
  await page.getByTestId("draw-preset-oleo-vivo").click();
  await expect(page.getByTestId("draw-preset-oleo-vivo")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("brush-wet")).toHaveValue("oil");
  await page.getByTestId("draw-settings").click();

  // Azul que cruza la mancha roja: justo al salir de ella todavía arrastra rojo.
  await stroke(page, 0.5, 0.25, 0.8, "#0000d0");
  const dragged = await pixel(page, 0.47, 0.5);
  const far = await pixel(page, 0.77, 0.5);
  expect(dragged[0]).toBeGreaterThan(far[0] + 25);
  expect(far[2]).toBeGreaterThan(120);

  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-preset-acuarela-viva").click();
  await expect(page.getByTestId("brush-wet")).toHaveValue("water");
  await page.getByTestId("draw-settings").click();
  await stroke(page, 0.75, 0.2, 0.8, "#108030");
  const green = await pixel(page, 0.5, 0.75);
  expect(green[1]).toBeGreaterThan(green[0] + 20);

  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await pixel(page, 0.5, 0.75))[0]).toBeGreaterThan(240);
  await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
  await expect.poll(async () => (await pixel(page, 0.5, 0.75))[0]).toBeLessThan(230);
  expect(errors).toEqual([]);
});

test("en el escritorio los pinceles húmedos respetan la selección", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  for (const [wet, y] of [
    ["water", 0.3],
    ["oil", 0.7],
  ] as const) {
    await page.evaluate((wet) => {
      const s = (window as any).__studio.useApp.getState();
      s.setTool("brush");
      s.setOptions({ brushWet: wet, brushSize: 90, brushPressure: false });
      // Selecciona solo la mitad izquierda.
      s.setSelection({ x: 0, y: 0, width: s.doc.width / 2, height: s.doc.height });
    }, wet);
    await expect(page.getByTestId("brush-wet")).toHaveValue(wet);
    await stroke(page, y, 0.2, 0.8, "#202060");
    expect((await pixel(page, 0.35, y))[0]).toBeLessThan(230);
    expect((await pixel(page, 0.65, y))[0]).toBeGreaterThan(240);
  }
  expect(errors).toEqual([]);
});
