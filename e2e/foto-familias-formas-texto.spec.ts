import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const st = <T>(page: Page, f: (s: any) => T) =>
  page.evaluate((src) => new Function("s", `return (${src})(s)`)((window as any).__studio.useApp.getState()), f.toString()) as Promise<T>;

test.describe("Foto: familias de herramientas, formas y texto editables", () => {
  test("Mover y los colores quedan fijos; Borrador es una sola herramienta con tres modos", async ({ page }) => {
    const errors = await boot(page);
    await page.setViewportSize({ width: 1280, height: 520 }); // bajo: la barra de herramientas hace scroll
    await createFromHome(page, "Foto");
    const tb = page.locator("aside.toolbar");
    const geo = () =>
      page.evaluate(() => {
        const t = document.querySelector("aside.toolbar")!.getBoundingClientRect();
        const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        return {
          top: t.top,
          bottom: t.bottom,
          move: r('.toolbar [data-tool="move"]'),
          colors: r(".toolbar .colors"),
          scroll: r(".toolbar .tool-scroll"),
        };
      });
    const g = await geo();
    expect(g.move.top).toBeGreaterThanOrEqual(g.top);
    expect(g.colors.bottom).toBeLessThanOrEqual(g.bottom + 1);
    expect(g.scroll.top).toBeGreaterThanOrEqual(g.move.bottom - 1); // el scroll queda entre Mover y los colores
    expect(g.scroll.bottom).toBeLessThanOrEqual(g.colors.top + 1);
    // Un solo botón de borrador; sus modos se eligen en la barra de opciones.
    await expect(tb.locator('[data-family="erase"]')).toHaveCount(1);
    await expect(tb.locator('[data-tool="bgEraser"],[data-tool="magicEraser"]')).toHaveCount(0);
    await tb.locator('[data-family="erase"]').click();
    expect(await st(page, (s) => s.wsUi.foto.tool)).toBe("eraser");
    await page.getByTestId("mode-bgEraser").click();
    expect(await st(page, (s) => s.wsUi.foto.tool)).toBe("bgEraser");
    await expect(tb.locator('[data-family="erase"]')).toHaveAttribute("data-tool", "bgEraser"); // el botón recuerda el último modo
    await page.getByTestId("mode-magicEraser").click();
    expect(await st(page, (s) => s.wsUi.foto.tool)).toBe("magicEraser");
    // «⋯» lista todas las herramientas con su atajo.
    await page.getByTestId("tools-more").click();
    await expect(page.getByTestId("fly-magicEraser")).toBeVisible();
    await page.getByTestId("fly-wand").click();
    expect(await st(page, (s) => s.wsUi.foto.tool)).toBe("wand");
    // Los atajos siguen igual.
    await page.keyboard.press("e");
    expect(await st(page, (s) => s.wsUi.foto.tool)).toBe("eraser");
    expect(errors).toEqual([]);
  });

  test("la barra de opciones no tapa la mesa ni las reglas", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => (window as any).__studio.useApp.setState({ showRulers: true }));
    await page.keyboard.press("b");
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const bar = document.querySelector(".optionsbar")!.getBoundingClientRect();
      const vp = document.querySelector(".viewport")!.getBoundingClientRect();
      const ruler = document.querySelector(".ruler-h")?.getBoundingClientRect();
      return { barBottom: bar.bottom, vpTop: vp.top, rulerTop: ruler?.top ?? null };
    });
    expect(r.barBottom, "la barra termina antes de que empiece el lienzo").toBeLessThanOrEqual(r.vpTop + 0.5);
    expect(r.rulerTop).not.toBeNull();
    expect(r.rulerTop!).toBeGreaterThanOrEqual(r.barBottom);
  });

  test("las esquinas de una forma ya creada se editan con la barra de opciones (y se deshace)", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async (doc) => {
      const D = await import(/* @vite-ignore */ doc);
      const s = (window as any).__studio.useApp.getState();
      const l = D.newShapeLayer({ x: 100, y: 100, shape: "rect", radius: 0, width: 200, height: 120 });
      s.commit("Forma", (d: any) => D.addLayer(d, l, null));
      s.setTool("shape");
      s.setActive(l.id);
    }, DOC);
    const radius = () => st(page, (s) => s.doc.layers.find((l: any) => l.id === s.activeLayerId).radius);
    expect(await radius()).toBe(0);
    const slider = page.locator(".optionsbar label.opt", { hasText: "Esquinas" }).locator("input[type=range]");
    await slider.fill("40");
    await slider.dispatchEvent("keyup"); // termina el gesto, como al soltar el control
    expect(await radius()).toBe(40);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await radius()).toBe(0);
  });

  test("la caja de texto se transforma desde las esquinas y el borde de arriba, con el punto opuesto fijo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async (doc) => {
      const D = await import(/* @vite-ignore */ doc);
      const s = (window as any).__studio.useApp.getState();
      const l = D.newTextLayer({ x: 200, y: 200, text: "Hola mundo", fontSize: 40 });
      s.commit("Texto", (d: any) => D.addLayer(d, l, null));
      s.setTool("move");
      s.setActive(l.id);
    }, DOC);
    const t = () =>
      st(page, (s) => {
        const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
        return { x: l.x, y: l.y, size: l.fontSize };
      });
    const before = await t();
    const h = page.getByTestId("text-scale-1,1");
    await expect(h).toBeVisible();
    const b = (await h.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 30, { steps: 6 });
    await page.mouse.up();
    const after = await t();
    expect(after.size, "el tamaño de letra crece").toBeGreaterThan(before.size);
    expect(after.x, "el vértice superior izquierdo queda fijo").toBe(before.x);
    expect(after.y).toBe(before.y);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await t()).size).toBe(before.size);
    await expect(page.getByTestId("text-scale-0,-1")).toBeVisible();
    expect(errors).toEqual([]);
  });
});
