import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

// Guías automáticas con imán: al mover, los objetos se alinean entre sí, con el lienzo y se iguala su separación.

/** Tres puntos (como viñetas): dos ya alineados y uno suelto, que queda elegido. */
async function dots(page: Page, space: "Foto" | "Vector") {
  await createFromHome(page, space);
  await page.evaluate(
    async ({ DOC, space }) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      for (const [x, y] of [
        [300, 120],
        [300, 240],
        [600, 640],
      ]) {
        const l =
          space === "Foto"
            ? D.newShapeLayer({ x, y, shape: "rect", width: 60, height: 60 })
            : D.newShapeFromDrag("ellipse", x, y, x + 60, y + 60, { fill: "#345" });
        st.commit("Forma", (d: any) => D.addLayer(d, l, null));
        st.setActive(l.id);
      }
      st.setTool("move");
    },
    { DOC, space },
  );
  await page.waitForTimeout(500);
}

const last = (page: Page) =>
  page.evaluate(() => {
    const l = (window as any).__studio.useApp.getState().doc.layers.at(-1);
    return { x: l.x, y: l.y };
  });

/** Coordenadas de pantalla de un punto del documento. */
async function screenOf(page: Page) {
  const box = (await page.locator(".viewport").first().boundingBox())!;
  const v = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.wsUi[s.workspace].view;
  });
  return { at: (x: number, y: number) => ({ x: box.x + v.panX + x * v.zoom, y: box.y + v.panY + y * v.zoom }), zoom: v.zoom as number };
}

for (const space of ["Foto", "Vector"] as const) {
  test(`${space}: se alinea con los otros puntos e iguala la separación`, async ({ page }) => {
    const errors = await boot(page);
    await dots(page, space);
    const { at, zoom } = await screenOf(page);
    const from = at(630, 670);
    // Se suelta a 4 px de pantalla de la columna y de la misma separación vertical (y = 360).
    const to = at(330 + 4 / zoom, 390 + 4 / zoom);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect(page.locator(".snap-overlay [data-guide]").first()).toBeAttached();
    expect(await page.getByTestId("snap-gap").count()).toBeGreaterThan(1);
    await page.mouse.up();
    await expect(page.locator(".snap-overlay [data-guide]")).toHaveCount(0);
    const p = await last(page);
    expect(Math.abs(p.x - 300)).toBeLessThan(0.01);
    expect(Math.abs(p.y - 360)).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  });

  test(`${space}: apagadas no atraen`, async ({ page }) => {
    await boot(page);
    await dots(page, space);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setSnapEdges(false));
    const { at, zoom } = await screenOf(page);
    const from = at(630, 670);
    const to = at(330 + 4 / zoom, 670);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    expect(Math.abs((await last(page)).x - 300)).toBeGreaterThan(1);
  });
}

test.describe("tablet", () => {
  test.use({ viewport: { width: 1480, height: 924 }, hasTouch: true });

  for (const kind of ["pen", "touch"] as const) {
    test(`Foto: con ${kind === "pen" ? "S Pen" : "dedo"} se pega al borde y aguanta el temblor al soltar`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("estudio.touch.v1", JSON.stringify({ fingerMode: "tool" })));
      await page.goto("/?tablet=1");
      await page.waitForFunction(() => !!(window as any).__studio);
      await dots(page, "Foto");
      const { at, zoom } = await screenOf(page);
      const cdp = await page.context().newCDPSession(page);
      const from = at(630, 670);
      const reach = kind === "pen" ? 11 : 14; // px de pantalla que un ratón ya no alcanzaría
      const near = at(30 + reach / zoom, 670);
      const jitter = { x: near.x + 4, y: near.y };
      const path = [1, 2, 3, 4, 5, 6].map((k) => ({ x: from.x + ((near.x - from.x) * k) / 6, y: from.y }));
      if (kind === "touch") {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
        for (const p of [...path, jitter]) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [p] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        const send = (type: any, p: { x: number; y: number }, buttons: number) =>
          cdp.send("Input.dispatchMouseEvent", {
            type,
            x: p.x,
            y: p.y,
            button: "left",
            buttons,
            pointerType: "pen",
            clickCount: 1,
            force: 0.5,
          });
        await send("mousePressed", from, 1);
        for (const p of [...path, jitter]) await send("mouseMoved", p, 1);
        await send("mouseReleased", jitter, 0);
      }
      await expect.poll(async () => Math.abs((await last(page)).x)).toBeLessThan(0.01);
    });
  }
});
