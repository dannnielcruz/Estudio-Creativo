import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { createFromHome, DOC } from "./helpers";

/** Girar la vista con dos dedos (solo Foto y Vector): cambia la pantalla, nunca el documento. */
test.use({ viewport: { width: 1480, height: 924 } });

async function tablet(page: Page, space: "Foto" | "Vector") {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
  await page.waitForTimeout(500);
  return page.context().newCDPSession(page);
}
const view = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.wsUi[s.workspace].view as { zoom: number; panX: number; panY: number; rot?: number };
  });
const center = async (page: Page) => {
  const r = (await page.locator(".viewport").boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
/** Dos dedos sobre el centro que giran `deg` grados y separan los dedos de `from` a `to` px. */
async function twoFingers(page: Page, cdp: CDPSession, deg: number, from = 240, to = from) {
  const c = await center(page);
  const points = (t: number) => {
    const a = (deg * t * Math.PI) / 180,
      r = (from + (to - from) * t) / 2;
    return [-1, 1].map((s, id) => ({ id, x: c.x + s * r * Math.cos(a), y: c.y + s * r * Math.sin(a) }));
  };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(0) });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(i / 10) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(900); // pasa la ventana de toques
}
const pen = async (page: Page, cdp: CDPSession, path: { x: number; y: number }[]) => {
  const fire = (type: "mousePressed" | "mouseMoved" | "mouseReleased", p: { x: number; y: number }) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      ...p,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      pointerType: "pen",
      force: 0.8,
    });
  await fire("mousePressed", path[0]);
  for (const p of path.slice(1)) await fire("mouseMoved", p);
  await fire("mouseReleased", path[path.length - 1]);
  await page.waitForTimeout(500);
};

test("Tablet: girar con dos dedos, enderezar con el botón y no girar al pellizcar", async ({ page }) => {
  const cdp = await tablet(page, "Foto");
  const docBefore = await page.evaluate(() => JSON.stringify((window as any).__studio.useApp.getState().doc));
  await twoFingers(page, cdp, 7, 240, 360);
  expect((await view(page)).rot ?? 0).toBe(0);
  await expect(page.getByTestId("view-rotation")).toHaveCount(0);
  await twoFingers(page, cdp, 55);
  expect((await view(page)).rot).toBeGreaterThan(35);
  await expect(page.getByTestId("view-rotation")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify((window as any).__studio.useApp.getState().doc))).toBe(docBefore);
  await page.getByTestId("view-rotation").click();
  expect((await view(page)).rot).toBe(0);
});

test("Tablet en Foto girado: se pinta donde toca el lápiz y la capa sigue al dedo", async ({ page }) => {
  const cdp = await tablet(page, "Foto");
  await page.evaluate(
    async ({ DOC }) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const S = (window as any).__studio.useApp;
      await S.getState().openDocument(D.createDocument({ width: 800, height: 600, name: "Giro" }), "foto");
      S.getState().addPaintLayer();
      S.getState().setTool("brush");
      S.getState().setOptions({ brushSize: 16 });
    },
    { DOC },
  );
  await page.waitForTimeout(500);
  await twoFingers(page, cdp, 100);
  expect((await view(page)).rot).toBeGreaterThan(75);
  const c = await center(page);
  const at = { x: c.x + 110, y: c.y - 70 };
  await pen(page, cdp, [at, { x: at.x + 1, y: at.y }]);
  // Se comprueba con la geometría del navegador: una sonda en el centro de lo pintado cae bajo la punta del lápiz.
  const landed = await page.evaluate(() => {
    const studio = (window as any).__studio;
    const st = studio.useApp.getState();
    const layer = st.doc.layers.find((l: any) => l.id === st.activeLayerId);
    const bmp = studio.getBitmap(layer.assetId);
    const k = document.createElement("canvas");
    k.width = bmp.width;
    k.height = bmp.height;
    const g = k.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, k.width, k.height).data;
    let n = 0,
      sx = 0,
      sy = 0;
    for (let i = 3; i < px.length; i += 4)
      if (px[i] > 128) {
        n++;
        sx += (i >> 2) % k.width;
        sy += Math.floor((i >> 2) / k.width);
      }
    const probe = document.createElement("div");
    probe.style.cssText = `position:absolute;left:${layer.x + sx / n}px;top:${layer.y + sy / n}px;width:0;height:0`;
    document.querySelector(".stage")!.appendChild(probe);
    const r = probe.getBoundingClientRect();
    probe.remove();
    return { x: r.left, y: r.top };
  });
  expect(Math.abs(landed.x - at.x)).toBeLessThan(4);
  expect(Math.abs(landed.y - at.y)).toBeLessThan(4);

  // Mover: arrastrar hacia abajo en pantalla mueve la capa hacia abajo en pantalla (en el documento, según el giro).
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  const pos = () =>
    page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      return { x: l.x as number, y: l.y as number };
    });
  const before = await pos();
  await pen(page, cdp, [at, { x: at.x, y: at.y + 40 }, { x: at.x, y: at.y + 80 }]);
  const after = await pos();
  const v = await view(page);
  const a = (v.rot! * Math.PI) / 180;
  expect(after.x - before.x).toBeCloseTo((80 * Math.sin(a)) / v.zoom, -1);
  expect(after.y - before.y).toBeCloseTo((80 * Math.cos(a)) / v.zoom, -1);
});

test("Tablet en Vector girado: la forma se dibuja donde se arrastra", async ({ page }) => {
  const cdp = await tablet(page, "Vector");
  await twoFingers(page, cdp, -45);
  expect((await view(page)).rot).toBeLessThan(-25);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("shape"));
  const c = await center(page);
  await pen(page, cdp, [
    { x: c.x - 60, y: c.y - 40 },
    { x: c.x, y: c.y },
    { x: c.x + 60, y: c.y + 40 },
  ]);
  // El lienzo dibujado tiene color en los dos extremos del arrastre y no fuera de él.
  const alpha = (dx: number, dy: number) =>
    page.locator(".vcanvas").evaluate(
      (el, [dx, dy]) => {
        const k = el as HTMLCanvasElement;
        const d = window.devicePixelRatio || 1;
        const p = k.getContext("2d")!.getImageData((k.clientWidth / 2 + dx) * d, (k.clientHeight / 2 + dy) * d, 1, 1).data;
        return [p[0], p[1], p[2]].join();
      },
      [dx, dy],
    );
  const fill = await alpha(0, 0);
  expect(await alpha(-55, -36)).toBe(fill);
  expect(await alpha(55, 36)).toBe(fill);
  expect(await alpha(90, 60)).not.toBe(fill);
});
