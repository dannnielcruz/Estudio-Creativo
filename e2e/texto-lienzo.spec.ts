import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const st = <T>(page: Page, f: (s: any) => T) =>
  page.evaluate((src) => new Function("s", `return (${src})(s)`)((window as any).__studio.useApp.getState()), f.toString()) as Promise<T>;
const canvasRect = (page: Page) =>
  page.evaluate(() => {
    const b = document.querySelector(".viewport canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
const activeText = (page: Page) =>
  st(page, (s) => {
    const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
    return l
      ? { kind: l.kind, text: l.text, boxWidth: l.boxWidth, font: l.fontFamily, size: l.fontSize, x: l.x, y: l.y, opacity: l.opacity }
      : null;
  });

test.describe("Texto en el lienzo (Foto)", () => {
  test("clic = texto libre que se escribe en el lienzo, con un solo paso de historial", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    const n0 = await st(page, (s) => s.doc.layers.length);
    await page.keyboard.press("t");
    const r = await canvasRect(page);
    await page.mouse.click(r.x + r.w * 0.3, r.y + r.h * 0.3);
    const input = page.getByTestId("text-canvas-input");
    await expect(input).toBeFocused();
    await page.keyboard.type("Hola mundo");
    const t = await activeText(page);
    expect(t).toMatchObject({ kind: "text", text: "Hola mundo" });
    expect(t!.boxWidth).toBeUndefined();
    await page.keyboard.press("Escape");
    await expect(input).toHaveCount(0);
    expect(await st(page, (s) => s.doc.layers.length)).toBe(n0 + 1);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await st(page, (s) => s.doc.layers.length)).toBe(n0);
    expect(errors).toEqual([]);
  });

  test("arrastrar crea un cuadro de texto que ajusta líneas y se redimensiona", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.keyboard.press("t");
    const r = await canvasRect(page);
    await page.mouse.move(r.x + r.w * 0.2, r.y + r.h * 0.2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.w * 0.35, r.y + r.h * 0.25, { steps: 4 });
    await page.mouse.move(r.x + r.w * 0.5, r.y + r.h * 0.3, { steps: 4 });
    await expect(page.getByTestId("text-draft")).toBeVisible();
    await page.mouse.up();
    await expect(page.getByTestId("text-canvas-input")).toBeFocused();
    await page.keyboard.type("una frase bastante larga que debe partirse en varias líneas");
    const w0 = (await activeText(page))!.boxWidth!;
    expect(w0).toBeGreaterThan(100);
    const lines = await page.evaluate(async () => {
      const el = document.querySelector<HTMLTextAreaElement>("[data-testid=text-canvas-input]")!;
      return Math.round(el.scrollHeight / parseFloat(getComputedStyle(el).lineHeight));
    });
    expect(lines).toBeGreaterThan(1);
    await page.keyboard.press("Escape");
    // tirador derecho: más ancho
    await page.keyboard.press("v");
    const handle = page.getByTestId("text-handle-r");
    await expect(handle).toBeVisible();
    const b = (await handle.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 120, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    expect((await activeText(page))!.boxWidth!).toBeGreaterThan(w0 + 40);
    expect(errors).toEqual([]);
  });

  test("cambiar la tipografía de un texto ya puesto y lista de fuentes del equipo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.keyboard.press("t");
    const r = await canvasRect(page);
    await page.mouse.click(r.x + 200, r.y + 200);
    await page.keyboard.type("Fuente");
    await page.keyboard.press("Escape");
    const sel = page.getByTestId("text-font");
    await expect(sel).toBeVisible();
    await sel.click();
    expect(await page.locator('.font-pop [role="option"]').count()).toBeGreaterThan(5);
    // Cada nombre se ve en su propia tipografía (no todos en la seleccionada).
    const fams = await page
      .locator('.font-pop [role="option"]')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e.querySelector("span")!).fontFamily));
    expect(new Set(fams).size, "tipografías distintas en la lista").toBeGreaterThan(3);
    await page.locator('.font-pop [data-font="Georgia"]').click();
    expect((await activeText(page))!.font).toBe("Georgia, serif");
    expect(errors).toEqual([]);
  });

  test("Transformación libre en una capa de texto cambia su tamaño; ⌘Z deshace el paso", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.keyboard.press("t");
    const r = await canvasRect(page);
    await page.mouse.click(r.x + 200, r.y + 200);
    await page.keyboard.type("Escala");
    await page.keyboard.press("Escape");
    await page.keyboard.press("v");
    const size0 = (await activeText(page))!.size;
    await page.keyboard.press("Control+t");
    await expect(page.getByTestId("free-transform")).toBeVisible();
    const h = (await page.locator('[data-handle="1,1"]').boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + 80, h.y + 80, { steps: 5 });
    await page.mouse.up();
    const bigW = Number(await page.getByTestId("tf-w").inputValue());
    // ⌘Z deshace el arrastre dentro de la transformación
    await page.keyboard.press("Control+z");
    const w1 = Number(await page.getByTestId("tf-w").inputValue());
    expect(w1).toBeLessThan(bigW);
    await page.keyboard.press("Control+Shift+z");
    expect(Number(await page.getByTestId("tf-w").inputValue())).toBe(bigW);
    await page.keyboard.press("Enter");
    expect((await activeText(page))!.size).toBeGreaterThan(size0);
    expect(errors).toEqual([]);
  });
});

test.describe("Menús, opacidad, imán y borradores (Foto)", () => {
  test("la barra de herramientas se desplaza y la de Transformación libre cabe en 1100 px", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 640 });
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    const tb = page.locator("aside.toolbar");
    const m = await tb.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY }));
    expect(m.oy).toBe("auto");
    expect(m.sh).toBeGreaterThanOrEqual(m.ch);
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setTool("bucket");
    });
    const r = await canvasRect(page);
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
    await page.keyboard.press("v");
    await page.keyboard.press("Control+t");
    const bar = page.getByTestId("transform-bar");
    await expect(bar).toBeVisible();
    // ningún control se sale de la barra ni se encima con otro
    const ok = await bar.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const kids = Array.from(el.children)
        .map((c) => c.getBoundingClientRect())
        .filter((q) => q.width > 0);
      const inside = kids.every((q) => q.left >= b.left - 1 && q.right <= b.right + 1);
      const overlap = kids.some((q, i) =>
        kids.some((p, j) => j > i && q.left < p.right - 1 && p.left < q.right - 1 && q.top < p.bottom - 1 && p.top < q.bottom - 1),
      );
      return { inside, overlap };
    });
    expect(ok).toEqual({ inside: true, overlap: false });
    expect(errors).toEqual([]);
  });

  test("opacidad de la capa en la barra y con cifras", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async () => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setTool("bucket");
    });
    const r = await canvasRect(page);
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
    await page.keyboard.press("v");
    await page.keyboard.press("5");
    expect((await activeText(page))!.opacity).toBe(0.5);
    await page.keyboard.press("0");
    expect((await activeText(page))!.opacity).toBe(1);
    await expect(page.locator(".optionsbar").getByText("Opacidad de la capa")).toBeVisible();
  });

  test("imán al borde del lienzo: se pega cerca y se suelta tirando más; se puede desactivar", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async (DOC) => {
      const mod: any = await import(/* @vite-ignore */ DOC);
      const s = (window as any).__studio.useApp.getState();
      const l = mod.newShapeLayer({ x: 400, y: 300, shape: "rect", width: 100, height: 100, fill: "#f00" });
      s.commit("Forma", (d: any) => mod.addLayer(d, l, null));
      (window as any).__studio.useApp.setState({ activeLayerId: l.id });
      s.setTool("move");
    }, DOC);
    const r = await canvasRect(page);
    const z = await st(page, (s) => s.wsUi.foto.view.zoom);
    const x = () => st(page, (s) => s.doc.layers[0].x);
    /** Arrastra la forma (agarrándola por su centro) `dx` px de documento. */
    const drag = async (dx: number) => {
      const x0 = await x();
      const sx = r.x + (x0 + 50) * z;
      const sy = r.y + 350 * z;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(sx + dx * z, sy, { steps: 8 });
      await page.mouse.up();
    };
    await drag(-395); // queda a 5 px del borde: se pega
    expect(await x()).toBe(0);
    await drag(-30); // tirando más allá del imán, sale del borde
    expect(await x()).toBeLessThan(-5);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setSnapEdges(false));
    const x1 = await x();
    await drag(33); // acerca la forma a 3 px del borde sin imán
    expect(await x()).toBe(x1 + 33);
    expect(errors).toEqual([]);
  });

  test("borrador mágico borra el color parecido y borrador de fondo quita solo ese color", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setColors({ fg: "#ff0000" });
      s.setTool("bucket");
    });
    const r = await canvasRect(page);
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
    const alphaAt = (fx: number, fy: number) =>
      page.evaluate(
        ([x, y]) => {
          const s = (window as any).__studio.useApp.getState();
          const l = s.doc.layers.find((q: any) => q.id === s.activeLayerId);
          const bmp = (window as any).__studio.getBitmap?.(l.assetId);
          return bmp ? bmp.getContext("2d").getImageData(Math.floor(bmp.width * x), Math.floor(bmp.height * y), 1, 1).data[3] : -1;
        },
        [fx, fy],
      );
    const hasHelper = await page.evaluate(() => !!(window as any).__studio.getBitmap);
    if (hasHelper) expect(await alphaAt(0.5, 0.5)).toBe(255);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("magicEraser"));
    await expect(page.locator(".optionsbar").getByText("Solo contiguos")).toBeVisible();
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
    if (hasHelper) expect(await alphaAt(0.5, 0.5)).toBe(0);
    expect(await st(page, (s) => s.histLabels[s.histIndex])).toBe("Borrador mágico");
    // el borrador de fondo se activa con Mayús+E y deja un paso de historial por trazo
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("eraser"));
    await page.keyboard.press("Shift+E");
    expect(await st(page, (s) => s.wsUi.foto.tool)).toBe("bgEraser");
    await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.w / 2 + 40, r.y + r.h / 2, { steps: 4 });
    await page.mouse.up();
    expect(await st(page, (s) => s.histLabels[s.histIndex])).toBe("Borrador de fondo");
    expect(errors).toEqual([]);
  });
});

test.describe("Texto en el lienzo (Vector)", () => {
  test("clic escribe en el lienzo, doble clic lo edita y el cuadro se redimensiona", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    await page.keyboard.press("t");
    const r = await page.evaluate(() => {
      const b = document.querySelector(".vector-view")!.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    });
    await page.mouse.click(r.x + r.w * 0.4, r.y + r.h * 0.4);
    await expect(page.getByTestId("text-canvas-input")).toBeFocused();
    await page.keyboard.type("Vector texto");
    await page.keyboard.press("Escape");
    const n = await st(page, (s) => s.doc.layers.filter((l: any) => l.kind === "text").length);
    expect(n).toBe(1);
    expect(await st(page, (s) => s.doc.layers.find((l: any) => l.kind === "text").text)).toBe("Vector texto");
    // doble clic en el texto (con Mover) = editar; con la herramienta Texto basta un clic
    const c = await page.evaluate(() => {
      // el panel lateral cambia el ajuste de la vista: se calcula dónde quedó el texto
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((q: any) => q.kind === "text");
      const b = (window as any).__studio.layerBounds(l);
      const vb = document.querySelector(".vector-view")!.getBoundingClientRect();
      const v = s.wsUi.vector.view;
      return { x: vb.x + v.panX + (b.x + b.width / 2) * v.zoom, y: vb.y + v.panY + (b.y + b.height / 2) * v.zoom };
    });
    await page.mouse.dblclick(c.x, c.y);
    await expect(page.getByTestId("text-canvas-input")).toBeFocused();
    await page.keyboard.type("!");
    await page.keyboard.press("Escape");
    expect(await st(page, (s) => s.doc.layers.find((l: any) => l.kind === "text").text)).toContain("!");
    expect(errors).toEqual([]);
  });
});

/** Centro en pantalla de la única capa de texto (se calcula con la vista actual). */
const textCenter = (page: Page, ws: "foto" | "vector") =>
  page.evaluate((ws) => {
    const w = window as any;
    const s = w.__studio.useApp.getState();
    const b = w.__studio.layerBounds(s.doc.layers.find((q: any) => q.kind === "text"));
    const v = s.wsUi[ws].view;
    const host = ws === "vector" ? ".vector-view" : ".viewport .stage";
    const r = document.querySelector(host)!.getBoundingClientRect();
    const ox = ws === "vector" ? r.x + v.panX : r.x;
    const oy = ws === "vector" ? r.y + v.panY : r.y;
    return { x: ox + (b.x + b.width / 2) * v.zoom, y: oy + (b.y + b.height / 2) * v.zoom };
  }, ws);
const tool = (page: Page, ws: string) => page.evaluate((ws) => (window as any).__studio.useApp.getState().wsUi[ws].tool as string, ws);
const textCount = (page: Page) => st(page, (s) => s.doc.layers.filter((l: any) => l.kind === "text").length);

test.describe("Doble clic en un texto elige la herramienta Texto", () => {
  for (const [ws, label] of [
    ["foto", "Foto"],
    ["vector", "Vector"],
  ] as const) {
    test(`${label}: se edita con Texto elegida y un clic fuera solo termina`, async ({ page }) => {
      const errors = await boot(page);
      await createFromHome(page, label);
      await page.keyboard.press("t");
      const r = (await page.locator(".viewport").first().boundingBox())!;
      await page.mouse.click(r.x + r.width * 0.4, r.y + r.height * 0.4);
      await page.keyboard.type("Titulo");
      await page.keyboard.press("Escape");
      await page.keyboard.press("v");
      expect(await tool(page, ws)).toBe("move");
      const c = await textCenter(page, ws);
      await page.mouse.dblclick(c.x, c.y);
      const input = page.getByTestId("text-canvas-input");
      await expect(input).toBeFocused();
      expect(await tool(page, ws)).toBe("text");
      // clic en el hueco: termina, no crea otro texto y vuelve Mover
      await page.mouse.click(r.x + r.width * 0.75, r.y + r.height * 0.75);
      await expect(input).toHaveCount(0);
      expect(await tool(page, ws)).toBe("move");
      expect(await textCount(page)).toBe(1);
      expect(errors).toEqual([]);
    });
  }

  test("UI / Web: se edita con Texto elegida y al terminar vuelve Mover", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "UI / Web");
    const uiTool = () => page.evaluate(() => (window as any).__studio.useUi.getState().tool as string);
    await page.keyboard.press("f");
    const r = (await page.locator(".viewport").first().boundingBox())!;
    const x = r.x + r.width * 0.3;
    const y = r.y + r.height * 0.3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 300, y + 250, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press("t");
    await page.mouse.click(x + 60, y + 60);
    const input = page.locator(".ui-text-editor");
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(input).toHaveCount(0);
    expect(await uiTool()).toBe("move");
    await page.mouse.dblclick(x + 70, y + 65);
    await expect(input).toBeFocused();
    expect(await uiTool()).toBe("text");
    await page.keyboard.press("Escape");
    expect(await uiTool()).toBe("move");
    expect(errors).toEqual([]);
  });
});
