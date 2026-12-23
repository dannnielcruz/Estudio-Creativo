import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

test("biblioteca de pinceles: familias, favoritos y puntas que pintan sin frenar el trazo", async ({ page }) => {
  await boot(page);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  await page.getByTestId("draw-enter").click();
  await page.getByTestId("draw-first-ok").click();
  await page.getByTestId("draw-settings").click();
  await page.getByTestId("draw-group-Pintura").click();
  await page.getByTestId("draw-fav-oleo").click();
  await page.getByTestId("draw-group-Favoritos").click();
  await page.getByTestId("draw-preset-oleo").click();
  await expect(page.getByTestId("draw-preset-oleo")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("draw-settings").click();

  // Se pinta con cada familia de punta y textura; cada trazo deja color y los puntos se sellan rápido.
  const result = await page.evaluate(async () => {
    Element.prototype.setPointerCapture = () => {};
    const app = (window as any).__studio.useApp;
    const stage = document.querySelector(".viewport .stage")!;
    const canvas = stage.querySelector("canvas")!;
    const out: Record<string, { ink: number; ms: number }> = {};
    const cases: [string, object][] = [
      ["redondo", { brushTip: "round", brushTexture: "none", brushScatter: 0 }],
      ["cerdas", { brushTip: "bristle", brushTexture: "canvas", brushScatter: 0 }],
      ["grano", { brushTip: "grain", brushTexture: "chalk", brushScatter: 20 }],
      ["plana", { brushTip: "flat", brushTexture: "paper", brushScatter: 0, brushAngle: -40 }],
    ];
    let row = 0;
    for (const [name, opts] of cases) {
      app.getState().setOptions({ brushSize: 40, brushSpacing: 6, brushHardness: 80, brushPressure: false, ...opts });
      const r = canvas.getBoundingClientRect();
      const cy = r.top + r.height * (0.2 + 0.18 * row);
      const send = (type: string, x: number) =>
        stage.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerType: "pen",
            pointerId: 9,
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: x,
            clientY: cy,
            pressure: 0.7,
          }),
        );
      send("pointerdown", r.left + r.width * 0.1);
      const times: number[] = [];
      for (let i = 1; i <= 30; i++) {
        await new Promise((res) => requestAnimationFrame(res));
        const t = performance.now();
        send("pointermove", r.left + r.width * (0.1 + i * 0.026));
        times.push(performance.now() - t);
      }
      send("pointerup", r.left + r.width * 0.88);
      await new Promise((res) => setTimeout(res, 250));
      const c = document.createElement("canvas");
      c.width = canvas.width;
      c.height = canvas.height;
      const g = c.getContext("2d")!;
      g.drawImage(canvas, 0, 0);
      const data = g.getImageData(
        Math.round(c.width * 0.2),
        Math.round(c.height * (0.2 + 0.18 * row)) - 20,
        Math.round(c.width * 0.5),
        40,
      ).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 200) ink++;
      times.sort((a, b) => a - b);
      out[name] = { ink, ms: times[15] };
      row++;
    }
    return out;
  });
  console.log(JSON.stringify(result));
  for (const [name, v] of Object.entries(result)) {
    expect(v.ink, name).toBeGreaterThan(500);
    // Holgado a propósito: solo atrapa una punta que se volviera varias veces más cara que un fotograma.
    expect(v.ms, name).toBeLessThan(50);
  }
  await page.getByTestId("draw-settings").click();
  await page.screenshot({ path: "/mnt/project-files/dibujo/capturas/b4-pinceles.png" });
});
