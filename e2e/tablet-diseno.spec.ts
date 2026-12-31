import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC, switchTo } from "./helpers";

/** Tablet (Galaxy Tab S9 Ultra): los ocho modos a la vista, cajones opacos, 48 px, S Pen y DeX a 44 px. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
test.use({ viewport: { width: 1480, height: 924 } });

const tablet = async (page: Page, space: string) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};

test("Tablet en horizontal: los ocho modos se ven completos", async ({ page }) => {
  await tablet(page, "Foto");
  const tabs = page.locator("nav.switcher .ws-tab");
  await expect(tabs).toHaveCount(9);
  for (const t of await tabs.all()) {
    await expect(t.locator("span")).toBeVisible();
    const r = (await t.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(1480);
    expect(r.height).toBeGreaterThanOrEqual(48);
  }
});

test("Tablet en vertical: los modos van en una fila que se desliza y avisa que hay más", async ({ page }) => {
  await page.setViewportSize({ width: 924, height: 1480 });
  await tablet(page, "Foto");
  const nav = page.locator("nav.switcher");
  await expect(nav).toHaveAttribute("data-more", "right");
  const last = nav.locator(".ws-tab").last();
  await last.click();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(last).toHaveClass(/active/);
  expect((await last.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(nav).toHaveAttribute("data-more", "left");
});

test("Tablet en Contenido: los dos paneles están a la vista y son opacos", async ({ page }) => {
  await tablet(page, "Contenido");
  for (const side of ["ct-left", "ct-right"]) {
    const panel = page.locator(`.ws .sidepanel.${side}`);
    await expect(panel).toBeInViewport();
    const bg = await panel
      .locator(".side-section")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toMatch(/rgba\([^)]*,\s*0(\.\d+)?\)|\/\s*0(\.\d+)?\)|transparent/);
  }
});

/**
 * Pinta un trazo horizontal con el lápiz (evento real del navegador, con presión e inclinación) en una capa nueva
 * y devuelve cuántos píxeles quedaron pintados.
 */
async function penStroke(page: Page, o: { pressure: number; tiltX?: number; tiltShading?: boolean }) {
  await page.evaluate(
    async ({ DOC, tiltShading }) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const touch: any = await import(/* @vite-ignore */ "/src/touch/touchStore.ts");
      const S = (window as any).__studio.useApp;
      await S.getState().openDocument(D.createDocument({ width: 800, height: 600, name: "Lápiz" }), "foto");
      S.getState().addPaintLayer();
      S.getState().setTool("brush");
      S.getState().setOptions({ brushSize: 40, brushPressure: true });
      touch.useTouch.getState().setTiltShading(!!tiltShading);
    },
    { DOC, tiltShading: o.tiltShading },
  );
  await page.waitForTimeout(400);
  const r = (await page.locator(".viewport").boundingBox())!;
  const cx = r.x + r.width / 2,
    cy = r.y + r.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const fire = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      x,
      y: cy,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      pointerType: "pen",
      force: o.pressure,
      tiltX: o.tiltX ?? 0,
    });
  await fire("mousePressed", cx - 80);
  for (let x = cx - 70; x <= cx + 80; x += 10) await fire("mouseMoved", x);
  await fire("mouseReleased", cx + 80);
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const studio = (window as any).__studio;
    const st = studio.useApp.getState();
    const bmp = studio.getBitmap(st.doc.layers.find((l: any) => l.id === st.activeLayerId).assetId);
    if (!bmp) return 0;
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 128) n++;
    return n;
  });
}

test("Tablet: la presión del S Pen cambia el grosor del trazo", async ({ page }) => {
  await tablet(page, "Foto");
  const soft = await penStroke(page, { pressure: 0.2 });
  const hard = await penStroke(page, { pressure: 1 });
  expect(soft).toBeGreaterThan(0);
  expect(hard).toBeGreaterThan(soft * 1.5);
});

test("Tablet: la inclinación del S Pen ensancha el trazo si está activada", async ({ page }) => {
  await tablet(page, "Foto");
  const upright = await penStroke(page, { pressure: 0.7, tiltShading: true });
  const tilted = await penStroke(page, { pressure: 0.7, tiltX: 70, tiltShading: true });
  const off = await penStroke(page, { pressure: 0.7, tiltX: 70 });
  expect(tilted).toBeGreaterThan(upright * 1.3);
  expect(off).toBeLessThan(upright * 1.15);
});

test("Tablet: el dedo mueve y la pluma dibuja; el dedo puede pasar a herramienta", async ({ page }) => {
  await tablet(page, "Foto");
  await penStroke(page, { pressure: 0.5 });
  const cdp = await page.context().newCDPSession(page);
  const run = async () => {
    await page.waitForTimeout(900); // pasa la ventana de rechazo de palma
    const read = () =>
      page.evaluate(() => {
        const s = (window as any).__studio.useApp.getState();
        return { pan: s.wsUi.foto.view.panX, hist: s.histIndex };
      });
    const before = await read();
    const r = (await page.locator(".viewport").boundingBox())!;
    const x = r.x + r.width / 2 - 100,
      y = r.y + r.height / 2;
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", px: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: px, y }] });
    await touch("touchStart", x);
    await touch("touchMove", x + 60);
    await touch("touchEnd", x + 60);
    await page.waitForTimeout(400);
    const after = await read();
    return { moved: after.pan - before.pan, painted: after.hist - before.hist };
  };
  const pan = await run();
  expect(Math.round(pan.moved)).toBe(60);
  expect(pan.painted).toBe(0);
  await page.getByTestId("finger-mode").click();
  const tool = await run();
  expect(Math.round(tool.moved)).toBe(0);
  expect(tool.painted).toBe(1);
});

test("Tablet: mantener presionado muestra el nombre y no ejecuta la acción", async ({ page }) => {
  await tablet(page, "Foto");
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const before = await theme();
  const btn = page.getByRole("button", { name: "Cambiar tema" });
  await btn.dispatchEvent("pointerdown", { pointerType: "touch", pointerId: 7, bubbles: true });
  await expect(page.getByRole("tooltip", { includeHidden: true })).toHaveClass(/show/);
  await btn.dispatchEvent("pointerup", { pointerType: "touch", pointerId: 7, bubbles: true });
  await btn.dispatchEvent("click");
  expect(await theme()).toBe(before);
  await btn.click();
  expect(await theme()).not.toBe(before);
});

test.describe("DeX", () => {
  test.use({ userAgent: ANDROID });
  test("con ratón los objetivos miden 44 px y el proyecto y la selección se conservan", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    const state = () =>
      page.evaluate(() => {
        const s = (window as any).__studio.useApp.getState();
        return [s.doc.id, s.activeLayerId, s.doc.layers.length];
      });
    const before = await state();
    await page.mouse.move(300, 300);
    await page.mouse.move(340, 320);
    await expect(page.locator(".app")).toHaveAttribute("data-dex", "true");
    expect(await state()).toEqual(before);
    for (const b of await page.locator("header.topbar button:visible, .toolbar .tool:visible").all()) {
      const r = (await b.boundingBox())!;
      expect.soft(Math.min(r.width, r.height), await b.evaluate((el) => el.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(43.5);
    }
    await switchTo(page, "Vector");
    await expect(page.locator(".app")).toHaveAttribute("data-workspace", "vector");
  });
});

test("Escritorio (Mac/Windows): sin data-dex", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await expect(page.locator(".app")).not.toHaveAttribute("data-dex", "true");
});

/** El centro y los cuatro lados de un control deben recibir el toque el propio control. */
const reachable = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) =>
    els.flatMap((el) => {
      const r = el.getBoundingClientRect();
      return [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + 4, r.top + r.height / 2],
        [r.right - 4, r.top + r.height / 2],
      ]
        .filter(([x, y]) => !el.contains(document.elementFromPoint(x, y)))
        .map(() => el.getAttribute("aria-label") ?? el.className);
    }),
  );

test("Tablet en Foto: «Más herramientas» a la vista y el intercambio de colores separado", async ({ page }) => {
  await tablet(page, "Foto");
  await page.waitForTimeout(700); // entrada del espacio: medir a mitad de la animación falla por décimas de píxel
  const more = page.getByTestId("tools-more");
  await expect(more).toBeInViewport({ ratio: 1 });
  expect(await reachable(page, '[data-testid="tools-more"]')).toEqual([]);
  const swap = (await page.locator(".colors .tiny").boundingBox())!;
  for (const s of await page.locator(".colors .swatch").all()) {
    const r = (await s.boundingBox())!;
    expect(swap.y).toBeGreaterThanOrEqual(r.y + r.height - 0.5);
  }
  expect(Math.min(swap.width, swap.height)).toBeGreaterThanOrEqual(47.5);
});

test("Tablet en UI/Web vertical: los paneles no tapan las herramientas", async ({ page }) => {
  await page.setViewportSize({ width: 924, height: 1480 });
  await tablet(page, "UI / Web");
  await expect(page.locator(".ws-ui .ui-left")).toBeInViewport();
  await page.waitForTimeout(500); // entrada del espacio
  expect(await reachable(page, ".ws-ui .toolbar .tool")).toEqual([]);
});

test("Tablet: el menú ofrece las mismas exportaciones que el escritorio", async ({ page }) => {
  await tablet(page, "Foto");
  await page.getByTestId("menu-open").click();
  const sheet = page.locator(".menu-sheet");
  for (const id of ["sheet-export-png", "export-web", "export-tiff", "export-pdf", "export-pdf-print"])
    await expect(sheet.getByTestId(id)).toBeAttached();
  await expect(sheet.getByText("Exportar · JPG (más ligero)")).toBeAttached();
});
