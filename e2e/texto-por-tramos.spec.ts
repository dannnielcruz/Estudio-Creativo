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

const RUN = [{ start: 0, end: 4, color: "#ff0000" }];

/** Selecciona las primeras letras de un cuadro y les pone color rojo desde la barra. */
async function paintFirst(page: Page, field: import("@playwright/test").Locator, scope: import("@playwright/test").Locator, n = 4) {
  await field.evaluate((el, b) => {
    (el as HTMLTextAreaElement).focus();
    (el as HTMLTextAreaElement).setSelectionRange(0, b);
    document.dispatchEvent(new Event("selectionchange"));
  }, n);
  await pickColor(page, scope.getByRole("button", { name: "Color de la selección" }), "#ff0000");
}

async function open(page: Page, mode: string, tablet = false) {
  await page.setViewportSize({ width: 1480, height: 924 });
  const errors = await boot(page);
  await page.goto(tablet ? "/?tablet=1" : "/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, mode);
  return errors;
}
const shot = async (page: Page, name: string) => {
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${name}.png` });
};

test("Panel de propiedades: texto sobre trazado y texto normal", async ({ page }) => {
  const errors = await open(page, "Foto");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const l = D.newTextLayer({ x: 150, y: 200, text: "Hola mundo", fontSize: 90, color: "#111111" });
    st.commit("Texto", (d: any) => D.addLayer(d, l, null));
    (window as any).__studio.useApp.setState({ activeLayerId: l.id });
  }, DOC);
  await paintFirst(page, page.getByRole("textbox", { name: "Texto", exact: true }), page.locator(".styled-textarea"));
  await expect.poll(async () => (await layer(page)).runs).toEqual(RUN);
  expect((await layer(page)).color).toBe("#111111");
  await shot(page, "tramos-panel");
  expect(errors).toEqual([]);
});

test("UI/Web: estilo en parte de un texto, con código y SVG", async ({ page }) => {
  const errors = await open(page, "UI / Web");
  const id = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
    const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
    let made = "";
    let frame = "";
    A.commitUi("Texto", (ui: any) => {
      const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 400, h: 300, name: "Pantalla" });
      frame = s.id;
      const n = D.newUiNode("text", {
        text: "Hola mundo",
        x: 40,
        y: 40,
        w: 300,
        fontSize: 40,
        sizeW: "hug",
        sizeH: "hug",
        fill: "#111111",
      });
      made = n.id;
      return D.addNode(s.ui, n, frame);
    });
    U.useUi.getState().setSel([made]);
    U.useUi.getState().fit();
    U.useUi.getState().setEditing(made);
    return { made, frame };
  }, DOC);
  const editor = page.getByRole("textbox", { name: "Escribir sobre el lienzo" });
  await paintFirst(page, editor, page.locator(".viewport").getByTestId("text-style-bar"));
  await shot(page, "tramos-ui-editando");
  // El selector no mete su Intro en el texto, y al cerrarlo el cursor vuelve a la escritura.
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText("Hola mundo");
  await page.keyboard.press("Control+Enter");
  await expect(editor).toHaveCount(0);
  const node = () => page.evaluate((i) => (window as any).__studio.useApp.getState().doc.ui.nodes[i], id.made);
  await expect.poll(async () => (await node()).runs).toEqual(RUN);
  await expect(page.locator('[data-testid="ui-canvas"] tspan[fill="#ff0000"]')).toHaveText("Hola");
  const out = await page.evaluate(
    async ([DOC, frame]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
      const doc = (window as any).__studio.useApp.getState().doc;
      const re = (await D.readProjectPackage((await D.writeProjectPackage(doc)).bytes)).doc;
      const root = D.layoutRoot(re.ui, frame, A.measurer);
      return {
        code: D.frameToCode(root).html as string,
        page: D.screenToHtml(re.ui, frame) as string,
        svg: D.renderFrameSvg(re.ui, frame) as string,
      };
    },
    [DOC, id.frame],
  );
  for (const html of [out.code, out.page]) expect(html).toContain('<span style="color: #ff0000">Hola</span> mundo');
  expect(JSON.stringify(out.svg)).toContain("#ff0000");
  await shot(page, "tramos-ui");
  expect(errors).toEqual([]);
});

test("Video: estilo en parte de un título, en el fotograma y en el archivo", async ({ page }) => {
  const errors = await open(page, "Video");
  await page.click('[data-testid="tab-titles"]');
  await page.locator('[data-testid="title-preset"]').first().click();
  const field = page.getByTestId("title-text");
  await field.fill("HOLA MUNDO");
  await paintFirst(page, field, page.locator(".styled-textarea"));
  const clip = () =>
    page.evaluate(() =>
      (window as any).__studio.useApp
        .getState()
        .doc.timeline.tracks.flatMap((t: any) => t.clips)
        .find((c: any) => c.kind === "title"),
    );
  await expect.poll(async () => (await clip()).title.runs).toEqual(RUN);
  // El fotograma tiene píxeles rojos (lo seleccionado) y blancos (el resto); es el mismo dibujo que se exporta.
  const colors = () =>
    page.evaluate(() => {
      const c = document.querySelector('[data-testid="video-canvas"]') as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let red = 0;
      let white = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60) red++;
        if (d[i] > 230 && d[i + 1] > 230 && d[i + 2] > 230) white++;
      }
      return { red: red > 50, white: white > 50 };
    });
  await page.evaluate(async () => {
    const V: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    V.transport.goto(1.5);
  });
  await expect.poll(colors).toEqual({ red: true, white: true });
  await shot(page, "tramos-video");
  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const re = (await D.readProjectPackage((await D.writeProjectPackage(doc)).bytes)).doc;
    return re.timeline.tracks.flatMap((t: any) => t.clips).find((c: any) => c.kind === "title").title.runs;
  }, DOC);
  expect(out).toEqual(RUN);
  expect(errors).toEqual([]);
});

test("Contenido: estilo en parte del texto de una publicación", async ({ page }) => {
  const errors = await open(page, "Foto");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    st.commit("Publicación", (d: any) => D.addTemplateArtboard(d, { formatId: D.SOCIAL_FORMATS[0].id, templateId: "anuncio" }).doc);
    (window as any).__studio.useApp.getState().switchWorkspace("contenido");
  }, DOC);
  const field = page.getByTestId("text-field").first();
  await paintFirst(page, field, page.locator(".styled-textarea").first());
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).__studio.useApp
          .getState()
          .doc.layers.filter((l: any) => l.runs)
          .map((l: any) => l.runs),
      ),
    )
    .toEqual([RUN]);
  await shot(page, "tramos-contenido");
  expect(errors).toEqual([]);
});

test("Motion: Lottie conserva los tramos como imagen", async ({ page }) => {
  const errors = await open(page, "Foto");
  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/motion/motionExport.ts");
    const st = (window as any).__studio.useApp.getState();
    const l = D.newTextLayer({
      x: 150,
      y: 200,
      text: "Hola mundo",
      fontSize: 90,
      color: "#111111",
      runs: [{ start: 0, end: 4, color: "#ff0000" }],
    });
    st.commit("Texto", (d: any) => D.addLayer(d, l, null));
    const doc = D.addComposition((window as any).__studio.useApp.getState().doc);
    const d2 = doc.doc;
    const comp = doc.comp;
    const r = await M.exportMotion("lottie", d2, comp, { scale: 1, onProgress: () => {} });
    const json = JSON.parse(await r.blob.text());
    return { types: json.layers.map((x: any) => x.ty), image: json.assets[0]?.p?.slice(0, 22), warnings: r.warnings as string[] };
  }, DOC);
  expect(out.types).toContain(2);
  expect(out.image).toBe("data:image/png;base64,");
  expect(out.warnings.join(" ")).toContain("como imagen");
  expect(errors).toEqual([]);
});
