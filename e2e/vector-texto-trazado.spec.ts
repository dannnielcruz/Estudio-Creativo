import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Texto a trazados: se ve igual, queda editable por nodos, el original se oculta y se puede deshacer. */
const addText = (page: Page, extra: Record<string, unknown>) =>
  page.evaluate(
    async ([DOC, extra]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const st = (window as any).__studio;
      const layer = D.newTextLayer({
        x: 100,
        y: 150,
        text: "Año Ágil\nsegunda línea",
        fontSize: 90,
        color: "#101010",
        // La Inter que viaja con la app: la comparación no depende de las fuentes instaladas en la máquina.
        fontFamily: "Inter Variable",
        ...(extra as object),
      });
      st.useApp.getState().commit("Texto", (d: any) => D.addLayer(d, layer, null));
      st.useVector.getState().setSel([layer.id]);
    },
    [DOC, extra] as const,
  );
/** Alfa de cada píxel de las capas visibles. */
const ink = (page: Page) =>
  page.evaluate(async () => {
    const R: any = await import(/* @vite-ignore */ "/src/render.ts");
    const doc = (window as any).__studio.useApp.getState().doc;
    await document.fonts.ready;
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    R.renderLayers(c.getContext("2d")!, doc);
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const out: number[] = [];
    for (let i = 3; i < d.length; i += 4) out.push(d[i]);
    return out;
  });
/** Fracción de la tinta que cambia entre dos dibujos. */
const difference = (a: number[], b: number[]) => {
  let diff = 0,
    total = 0;
  for (let i = 0; i < a.length; i++) {
    diff += Math.abs(a[i] - b[i]);
    total += a[i];
  }
  return diff / total;
};

for (const [name, url] of [
  ["escritorio", "/"],
  ["tablet", "/?tablet=1"],
] as const) {
  test(`Texto a trazados en Vector (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: 1480, height: 924 });
    const errors = await boot(page);
    await page.goto(url);
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Vector");
    // La app solo registra la redonda de «Inter Variable»; sin la cursiva el lienzo la inclinaría a mano.
    await page.evaluate(async () => {
      const face = new FontFace("Inter Variable", "url(/node_modules/@fontsource/inter/files/inter-latin-400-italic.woff)", {
        style: "italic",
      });
      document.fonts.add(await face.load());
    });
    for (const [i, extra] of [
      {},
      { bold: true, align: "center", letterSpacing: 6, rotation: 12 },
      { italic: true, underline: true, align: "right" },
    ].entries()) {
      await page.evaluate(() => {
        const st = (window as any).__studio.useApp.getState();
        st.commit("Limpiar", (d: any) => ({ ...d, layers: [] }));
      });
      await addText(page, extra);
      await page.evaluate(() => document.fonts.ready);
      const before = await ink(page);
      await page.getByRole("button", { name: "Trazado", exact: true }).click();
      await page.getByRole("menuitem", { name: "Convertir texto en trazado" }).click();
      await expect
        .poll(() => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => [l.kind, l.visible])))
        .toEqual([
          ["text", false],
          ["path", true],
        ]);
      const after = await ink(page);
      expect(difference(before, after), `caso ${i}`).toBeLessThan(0.15);
    }
    if (process.env.CAPTURAS) {
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => (window as any).__studio.useApp.getState().setTheme(t), theme);
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${process.env.CAPTURAS}/texto-${name}-${theme}.png` });
      }
    }
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => [l.kind, l.visible]))).toEqual([
      ["text", true],
    ]);
    await page.evaluate(() => (window as any).__studio.useApp.getState().redo());

    const back = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = (window as any).__studio.useApp.getState().doc;
      const { bytes } = await D.writeProjectPackage(doc);
      const re = (await D.readProjectPackage(bytes)).doc;
      return { nodes: re.layers.at(-1).subpaths.length, svg: (D.exportSvg(re) as string).includes("<path") };
    }, DOC);
    expect(back.nodes).toBeGreaterThan(10);
    expect(back.svg).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("Texto a trazados avisa si el equipo no tiene Inter y el lienzo mostraba otra letra", async ({ page }) => {
  await boot(page);
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await addText(page, { fontFamily: "Inter, system-ui, sans-serif" });
  const installed = await page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const width = (font: string) => ((ctx.font = `100px ${font}`), ctx.measureText("Hamburgefonstiv 0123").width);
    return width("Inter, monospace") !== width("monospace");
  });
  await page.getByRole("button", { name: "Trazado", exact: true }).click();
  await page.getByRole("menuitem", { name: "Convertir texto en trazado" }).click();
  await expect(page.getByText(installed ? "Texto convertido en trazado." : "Texto convertido con la letra Inter.")).toBeVisible();
});
