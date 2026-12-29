import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC, pickColor } from "./helpers";

/** Estilo solo en la selección: color y negrita, con deshacer, escritura posterior, guardado y exportación. */
const layer = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text"));
const select = (page: Page, start: number, end: number) =>
  page.getByTestId("text-canvas-input").evaluate(
    (el, [a, b]) => {
      (el as HTMLElement).focus();
      if (el instanceof HTMLTextAreaElement) return el.setSelectionRange(a, b);
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const point = (at: number): [Node, number] => {
        walk.currentNode = el;
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (at <= n.textContent!.length) return [n, at];
          at -= n.textContent!.length;
        }
        return [el, 0];
      };
      const r = document.createRange();
      r.setStart(...point(a));
      r.setEnd(...point(b));
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(r);
    },
    [start, end],
  );

for (const [mode, url] of [
  ["Foto", "/"],
  ["Vector", "/?tablet=1"],
] as const) {
  test(`Estilos por tramo en ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 1480, height: 924 });
    const errors = await boot(page);
    await page.goto(url);
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, mode);
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio;
      const l = D.newTextLayer({ x: 150, y: 200, text: "Hola mundo", fontSize: 120, color: "#111111" });
      st.useApp.getState().commit("Texto", (d: any) => D.addLayer(d, l, null));
      const T: any = await import(/* @vite-ignore */ "/src/textOps.ts");
      T.editText(l.id);
    }, DOC);
    await expect(page.getByTestId("text-canvas-input")).toBeVisible();
    await select(page, 5, 10);
    const bar = page.getByTestId("text-style-bar");
    await bar.getByRole("button", { name: "Negrita en la selección" }).click();
    await expect.poll(async () => (await layer(page)).runs).toEqual([{ start: 5, end: 10, bold: true }]);
    // El editor cambia a tramos y conserva foco y selección.
    await expect(page.getByTestId("text-canvas-input")).toBeFocused();
    await bar.getByRole("button", { name: "Cursiva en la selección" }).click();
    await expect.poll(async () => (await layer(page)).runs).toEqual([{ start: 5, end: 10, bold: true, italic: true }]);
    await bar.getByLabel("Tamaño de la selección").fill("160");
    await bar.getByLabel("Tamaño de la selección").press("Enter");
    await expect.poll(async () => (await layer(page)).runs?.[0].fontSize).toBe(160);
    expect((await layer(page)).bold).toBe(false);

    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await layer(page)).runs).toEqual([{ start: 5, end: 10, bold: true, italic: true }]);
    await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
    expect((await layer(page)).runs[0].fontSize).toBe(160);

    // Escribir antes del tramo lo empuja sin cambiarlo.
    await select(page, 0, 0);
    await page.keyboard.type("¡");
    await expect.poll(async () => (await layer(page)).text).toBe("¡Hola mundo");
    expect((await layer(page)).runs).toEqual([{ start: 6, end: 11, bold: true, italic: true, fontSize: 160 }]);

    // Color desde el selector: la escritura sigue abierta y solo cambia la selección.
    await select(page, 0, 5);
    await pickColor(page, bar.getByRole("button", { name: "Color de la selección" }), "#ff0000");
    await expect.poll(async () => (await layer(page)).runs[0]).toEqual({ start: 0, end: 5, color: "#ff0000" });
    expect((await layer(page)).color).toBe("#111111");
    await expect(page.getByTestId("text-canvas-input")).toHaveCount(1);

    if (process.env.CAPTURAS) {
      await select(page, 6, 11);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => (window as any).__studio.useApp.getState().setTheme(t), theme);
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${process.env.CAPTURAS}/tramos-${mode}-${theme}.png` });
      }
    }
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("text-canvas-input")).toHaveCount(0);

    const out = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = (window as any).__studio.useApp.getState().doc;
      const re = (await D.readProjectPackage((await D.writeProjectPackage(doc)).bytes)).doc;
      return { runs: re.layers.find((l: any) => l.kind === "text").runs, svg: D.exportSvg(re) as string };
    }, DOC);
    expect(out.runs).toEqual([
      { start: 0, end: 5, color: "#ff0000" },
      { start: 6, end: 11, bold: true, italic: true, fontSize: 160 },
    ]);
    expect(out.svg).toContain('font-size="160"');
    expect(errors).toEqual([]);
  });
}
