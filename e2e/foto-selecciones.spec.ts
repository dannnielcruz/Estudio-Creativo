import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const api = <T>(page: Page, fn: (s: any) => T) => page.evaluate(`(${fn.toString()})((window).__studio.useApp.getState())`) as Promise<T>;
const setTool = (page: Page, tool: string) => page.evaluate((t) => (window as any).__studio.useApp.getState().setTool(t), tool);
const rectOf = () => {
  const b = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

/** Cobertura 0..255 de la selección en un punto del documento (fracciones 0..1). */
const cover = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const s = (window as any).__studio.useApp.getState();
      const X = Math.floor(s.doc.width * fx),
        Y = Math.floor(s.doc.height * fy);
      if (s.selMask) {
        const m = s.selMask;
        const x = X - m.x,
          y = Y - m.y;
        return x < 0 || y < 0 || x >= m.width || y >= m.height ? 0 : m.data[y * m.width + x];
      }
      const r = s.selection;
      return r && X >= r.x && X < r.x + r.width && Y >= r.y && Y < r.y + r.height ? 255 : 0;
    },
    [fx, fy],
  );
const px = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      return bmp
        ? (Array.from(bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data) as number[])
        : [-1, -1, -1, -1];
    },
    [fx, fy],
  );

async function drag(page: Page, pts: [number, number][], mods: string[] = []) {
  const r = await page.evaluate(rectOf);
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.move(r.x + r.w * pts[0][0], r.y + r.h * pts[0][1]);
  await page.mouse.down();
  for (const [x, y] of pts.slice(1)) await page.mouse.move(r.x + r.w * x, r.y + r.h * y, { steps: 3 });
  await page.mouse.up();
  for (const m of mods) await page.keyboard.up(m);
}
async function click(page: Page, fx: number, fy: number, mods: string[] = []) {
  const r = await page.evaluate(rectOf);
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.click(r.x + r.w * fx, r.y + r.h * fy);
  for (const m of mods) await page.keyboard.up(m);
}
const start = async (page: Page) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  return errors;
};
const fillAll = async (page: Page, color: string) => {
  await page.evaluate((c) => {
    const s = (window as any).__studio.useApp.getState();
    s.setColors({ fg: c });
    s.setTool("bucket");
  }, color);
  await click(page, 0.5, 0.5);
};

test.describe("Foto: selecciones", () => {
  test("elipse: el bote y el borrado respetan la forma", async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ marqueeShape: "ellipse" }));
    await setTool(page, "marquee");
    await drag(page, [
      [0.2, 0.2],
      [0.8, 0.8],
    ]);
    expect(await cover(page, 0.5, 0.5)).toBe(255);
    expect(await cover(page, 0.21, 0.21)).toBe(0); // esquina de la caja, fuera de la elipse
    await fillAll(page, "#ff0000");
    expect(await px(page, 0.5, 0.5)).toEqual([255, 0, 0, 255]);
    expect((await px(page, 0.21, 0.21))[3]).toBe(0);
    expect((await px(page, 0.05, 0.05))[3]).toBe(0);
    // Supr borra solo la elipse
    await page.keyboard.press("Delete");
    expect((await px(page, 0.5, 0.5))[3]).toBe(0);
    expect(errors).toEqual([]);
  });

  test("lazo: selección a mano alzada y pincel recortado por la máscara", async ({ page }) => {
    const errors = await start(page);
    await setTool(page, "lasso");
    await drag(page, [
      [0.2, 0.2],
      [0.8, 0.2],
      [0.2, 0.8],
      [0.2, 0.2],
    ]);
    expect(await cover(page, 0.3, 0.3)).toBe(255);
    expect(await cover(page, 0.75, 0.75)).toBe(0);
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setColors({ fg: "#0000ff" });
      s.setOptions({ brushSize: 120, brushOpacity: 100, brushHardness: 100 });
      s.setTool("brush");
    });
    await drag(page, [
      [0.1, 0.5],
      [0.9, 0.5],
    ]); // cruza la hipotenusa: solo pinta dentro del triángulo
    expect((await px(page, 0.25, 0.5))[3]).toBeGreaterThan(200);
    expect((await px(page, 0.85, 0.5))[3]).toBe(0);
    expect(errors).toEqual([]);
  });

  test("varita: región contigua, sumar con Mayús y restar con Alt", async ({ page }) => {
    const errors = await start(page);
    // Mitad izquierda roja, mitad derecha azul.
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setSelection({ x: 0, y: 0, width: s.doc.width / 2, height: s.doc.height });
    });
    await fillAll(page, "#ff0000");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setSelection({ x: s.doc.width / 2, y: 0, width: s.doc.width / 2, height: s.doc.height });
    });
    await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#0000ff" }));
    await setTool(page, "bucket");
    await click(page, 0.75, 0.5);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));

    await setTool(page, "wand");
    await click(page, 0.25, 0.5);
    expect(await cover(page, 0.1, 0.1)).toBe(255);
    expect(await cover(page, 0.9, 0.9)).toBe(0);
    await click(page, 0.75, 0.5, ["Shift"]);
    expect(await cover(page, 0.9, 0.9)).toBe(255);
    expect(await cover(page, 0.1, 0.1)).toBe(255);
    await click(page, 0.25, 0.5, ["Alt"]);
    expect(await cover(page, 0.1, 0.1)).toBe(0);
    expect(await cover(page, 0.9, 0.9)).toBe(255);
    expect(errors).toEqual([]);
  });

  test("invertir, ampliar, contraer y suavizar desde el menú Seleccionar", async ({ page }) => {
    const errors = await start(page);
    await setTool(page, "marquee");
    await drag(page, [
      [0.3, 0.3],
      [0.6, 0.6],
    ]);
    const bbox0 = await api(page, (s) => ({ ...s.selection }));
    const menu = async (id: string) => {
      await page.getByTestId("select-menu").click();
      await page.getByTestId(id).click();
    };
    const dialog = async (n: number) => {
      await page.getByTestId("sel-px").fill(String(n));
      await page.getByTestId("photo-dialog-ok").click();
    };

    await menu("sel-grow");
    await dialog(10);
    const grown = await api(page, (s) => ({ ...s.selection }));
    expect(Math.abs(grown.x - (bbox0.x - 10))).toBeLessThanOrEqual(1);
    expect(Math.abs(grown.width - (bbox0.width + 20))).toBeLessThanOrEqual(2);
    await menu("sel-shrink");
    await dialog(10);
    const back = await api(page, (s) => ({ ...s.selection }));
    expect(Math.abs(back.width - bbox0.width)).toBeLessThanOrEqual(2);

    await menu("sel-feather");
    await dialog(8);
    const edge = await cover(page, 0.3, 0.45);
    expect(edge).toBeGreaterThan(20);
    expect(edge).toBeLessThan(235);
    expect(await cover(page, 0.45, 0.45)).toBe(255);

    await menu("sel-invert");
    expect(await cover(page, 0.45, 0.45)).toBe(0);
    expect(await cover(page, 0.05, 0.05)).toBe(255);
    await menu("sel-none");
    expect(await api(page, (s) => s.selMask === null && s.selection === null)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("una selección con forma se queda sin deshacer y no rompe el cambio de espacio", async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ marqueeShape: "ellipse" }));
    await setTool(page, "marquee");
    await drag(page, [
      [0.2, 0.2],
      [0.8, 0.8],
    ]);
    await page.locator("nav.switcher button.ws-tab", { hasText: "Vector" }).click();
    await page.locator("nav.switcher button.ws-tab", { hasText: "Foto" }).click();
    await expect(page.getByTestId("sel-mask")).toBeVisible();
    expect(errors).toEqual([]);
  });
});
