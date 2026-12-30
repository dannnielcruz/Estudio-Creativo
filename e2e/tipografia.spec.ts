import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Ajustes de Carácter y Párrafo (ADR 0085) en Foto, Vector (tablet), UI/Web y Video. */
const layer = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text"));
const shot = async (page: Page, name: string) => {
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${name}.png` });
};

async function open(page: Page, mode: string, tablet = false) {
  await page.setViewportSize({ width: 1480, height: 924 });
  const errors = await boot(page);
  await page.goto(tablet ? "/?tablet=1" : "/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, mode);
  return errors;
}

const addText = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const l = D.newTextLayer({
      x: 120,
      y: 160,
      text: "Un párrafo extraordinariamente largo para comprobar la composición del texto en cuadro 1/2 fi",
      fontSize: 48,
      color: "#111111",
    });
    st.commit("Texto", (d: any) => D.addLayer(d, { ...l, boxWidth: 520 }, null));
    (window as any).__studio.useApp.setState({ activeLayerId: l.id });
  }, DOC);

/** Huella del lienzo que dibuja la app, para saber que un ajuste cambia lo que se ve. */
const painted = (page: Page) =>
  page.evaluate(async () => {
    const R: any = await import(/* @vite-ignore */ "/src/render.ts");
    const doc = (window as any).__studio.useApp.getState().doc;
    const c = R.createCanvas(doc.width, doc.height);
    R.renderDocument(c.getContext("2d"), doc);
    return c.toDataURL();
  });

async function changes(page: Page, act: () => Promise<unknown>) {
  const before = await painted(page);
  await act();
  await expect.poll(() => painted(page)).not.toBe(before);
}

for (const [mode, tablet] of [
  ["Foto", false],
  ["Vector", true],
] as const) {
  test(`Carácter y Párrafo en ${mode}${tablet ? " (tablet)" : ""}`, async ({ page }) => {
    const errors = await open(page, mode, tablet);
    await addText(page);
    if (mode === "Vector")
      await page.evaluate(async () => {
        const V: any = await import(/* @vite-ignore */ "/src/vectorStore.ts");
        V.useVector.setState({ sel: [(window as any).__studio.useApp.getState().activeLayerId] });
      });
    const panel = page.locator(".typo");
    await panel.getByText("Carácter", { exact: true }).click();
    await changes(page, () => panel.getByTestId("typo-upper").click());
    await changes(page, () => panel.getByTestId("typo-strike").click());
    await changes(page, () => panel.getByTestId("typo-weight").selectOption("200"));
    await changes(page, () => panel.getByTestId("typo-sx").fill("140"));
    await changes(page, () => panel.getByTestId("typo-baseline").fill("12"));
    await changes(page, () => panel.getByTestId("typo-ot-frac").click());
    await changes(page, () => panel.getByTestId("typo-aa").selectOption("none"));
    await panel.getByText("Párrafo", { exact: true }).click();
    await changes(page, () => panel.getByTestId("typo-align-6").click());
    await changes(page, () => panel.getByTestId("typo-indent-first").fill("60"));
    await changes(page, () => panel.getByTestId("typo-hyphenate").check());
    await panel.getByTestId("typo-before").fill("10");
    await panel.getByTestId("typo-before").press("Enter");
    expect(await layer(page)).toMatchObject({
      caps: "upper",
      strike: true,
      weight: 200,
      scaleX: 140,
      baseline: 12,
      features: "frac",
      antialias: "none",
      justify: "all",
      indentFirst: 60,
      hyphenate: true,
      spaceBefore: 10,
    });
    await shot(page, `tipografia-${mode}`);

    // Deshacer, guardar, reabrir y exportar.
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await layer(page)).spaceBefore ?? 0).toBe(0);
    const out = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = (window as any).__studio.useApp.getState().doc;
      const re = (await D.readProjectPackage((await D.writeProjectPackage(doc)).bytes)).doc;
      return { layer: re.layers.find((l: any) => l.kind === "text"), svg: D.exportSvg(re) as string };
    }, DOC);
    expect(out.layer).toMatchObject({ caps: "upper", justify: "all", hyphenate: true, antialias: "none" });
    expect(out.svg).toContain("line-through");
    expect(out.svg).toContain("EXTRA");
    expect(errors).toEqual([]);
  });
}

test("Solo la selección, y escribir sobre el lienzo con ajustes", async ({ page }) => {
  const errors = await open(page, "Foto");
  await addText(page);
  await page.evaluate(async () => {
    const T: any = await import(/* @vite-ignore */ "/src/textOps.ts");
    T.editText((window as any).__studio.useApp.getState().activeLayerId);
  });
  const input = page.getByTestId("text-canvas-input");
  await input.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(0, 2);
    document.dispatchEvent(new Event("selectionchange"));
  });
  const panel = page.locator(".typo");
  await panel.getByText("Carácter (selección)", { exact: true }).click();
  await panel.getByTestId("typo-super").click();
  await expect.poll(async () => (await layer(page)).runs).toEqual([{ start: 0, end: 2, script: "super" }]);
  // La escritura sigue abierta y se puede continuar.
  await expect(input).toHaveCount(1);
  await input.click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expect.poll(async () => (await layer(page)).text).toContain("!");
  await shot(page, "tipografia-seleccion");
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("UI/Web: párrafo y carácter llegan al lienzo y al código", async ({ page }) => {
  const errors = await open(page, "UI / Web");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
    const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
    let made = "";
    let frame = "";
    A.commitUi("Texto", (ui: any) => {
      const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 500, h: 400, name: "Pantalla" });
      frame = s.id;
      const n = D.newUiNode("text", {
        text: "Un párrafo para comprobar la composición del texto",
        x: 40,
        y: 40,
        w: 300,
        fontSize: 30,
        sizeW: "fixed",
        sizeH: "hug",
        fill: "#111111",
      });
      made = n.id;
      return D.addNode(s.ui, n, frame);
    });
    U.useUi.getState().setSel([made]);
    U.useUi.getState().fit();
    return { made, frame };
  }, DOC);
  const panel = page.locator(".typo");
  await panel.getByText("Carácter", { exact: true }).click();
  await panel.getByTestId("typo-small").click();
  await panel.getByTestId("typo-underline").click();
  await panel.getByText("Párrafo", { exact: true }).click();
  await panel.getByTestId("typo-align-3").click();
  await panel.getByTestId("typo-indent-left").fill("20");
  await panel.getByTestId("typo-indent-left").press("Enter");
  const node = () => page.evaluate((i) => (window as any).__studio.useApp.getState().doc.ui.nodes[i], ids.made);
  await expect.poll(node).toMatchObject({ caps: "small", underline: true, justify: "lines", indentLeft: 20 });
  await expect(page.locator('[data-testid="ui-canvas"] text[text-decoration="underline"]').first()).toBeVisible();
  const css = await page.evaluate(
    async ([DOC, frame]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = (window as any).__studio.useApp.getState().doc;
      return D.screenToHtml(doc.ui, frame) as string;
    },
    [DOC, ids.frame],
  );
  for (const line of ["font-variant-caps: small-caps", "text-align: justify", "padding-left: 20px", "underline"])
    expect(css).toContain(line);
  await shot(page, "tipografia-ui");
  expect(errors).toEqual([]);
});

test("Video: los títulos tienen los mismos ajustes", async ({ page }) => {
  const errors = await open(page, "Video");
  await page.evaluate(async () => {
    const V: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    V.addTitle({}, {}, "Hola mundo\nsegunda línea");
  });
  const panel = page.locator(".typo");
  await panel.getByText("Carácter", { exact: true }).click();
  await panel.getByTestId("typo-upper").click();
  await panel.getByTestId("typo-ls").fill("8");
  await panel.getByTestId("typo-ls").press("Enter");
  await panel.getByTestId("typo-underline").click();
  await panel.getByText("Párrafo", { exact: true }).click();
  await expect(panel.getByTestId("typo-align-3")).toBeDisabled();
  await panel.getByTestId("typo-after").fill("30");
  await panel.getByTestId("typo-after").press("Enter");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).__studio.useApp
            .getState()
            .doc.timeline.tracks.flatMap((t: any) => t.clips)
            .find((c: any) => c.title).title,
      ),
    )
    .toMatchObject({ caps: "upper", letterSpacing: 8, underline: true, spaceAfter: 30 });
  await page.evaluate(async () => {
    const V: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    V.transport.goto(2);
  });
  await page.waitForTimeout(800);
  await shot(page, "tipografia-video");
  expect(errors).toEqual([]);
});

/** Párrafo por párrafo: con cursor o selección cambia solo lo tocado; con la capa, todo. */
const THREE = "Primer párrafo\nSegundo párrafo\nTercer párrafo";
const caret = (page: Page, field: import("@playwright/test").Locator, at: number, end = at) =>
  field.evaluate(
    (el, [a, b]) => {
      const t = el as HTMLTextAreaElement;
      t.focus();
      t.setSelectionRange(a, b);
      t.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "ArrowRight" }));
      document.dispatchEvent(new Event("selectionchange"));
    },
    [at, end],
  );

for (const where of ["cuadro del panel", "lienzo"] as const) {
  test(`Párrafo por párrafo desde el ${where} (Foto)`, async ({ page }) => {
    const errors = await open(page, "Foto");
    await page.evaluate(
      async ([DOC, text]) => {
        const D: any = await import(/* @vite-ignore */ DOC);
        const st = (window as any).__studio.useApp.getState();
        const l = D.newTextLayer({ x: 120, y: 160, text, fontSize: 48, color: "#111111" });
        st.commit("Texto", (d: any) => D.addLayer(d, { ...l, boxWidth: 700 }, null));
        (window as any).__studio.useApp.setState({ activeLayerId: l.id });
        if (document.body) return l.id;
      },
      [DOC, THREE],
    );
    const panel = page.locator(".typo");
    await panel.getByText("Párrafo", { exact: true }).click();
    if (where === "lienzo")
      await page.evaluate(async () => {
        const T: any = await import(/* @vite-ignore */ "/src/textOps.ts");
        T.editText((window as any).__studio.useApp.getState().activeLayerId);
      });
    const field = where === "lienzo" ? page.getByTestId("text-canvas-input") : page.getByRole("textbox", { name: "Texto", exact: true });
    await caret(page, field, 18);
    await expect(panel.getByText("Párrafo (selección)")).toBeVisible();
    await panel.getByTestId("typo-align-2").click();
    await panel.getByTestId("typo-indent-left").fill("30");
    await panel.getByTestId("typo-indent-left").press("Enter");
    const second = { start: 15, end: 31, align: "right", indentLeft: 30 };
    await expect.poll(async () => (await layer(page)).runs).toMatchObject([second]);
    expect((await layer(page)).align).toBe("left");
    expect((await layer(page)).indentLeft).toBeUndefined();
    await shot(page, `tipografia-parrafo-${where}`);

    // Sin cursor en el texto (la capa seleccionada), el cambio va a todo.
    if (where === "lienzo")
      await page.evaluate(async () => (await import(/* @vite-ignore */ "/src/textOps.ts" as string)).finishTextEdit());
    else
      await page
        .locator(".viewport")
        .first()
        .click({ position: { x: 8, y: 8 } });
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await page.evaluate(() => {
      const st = (window as any).__studio.useApp.getState();
      const l = st.doc.layers.find((x: any) => x.kind === "text");
      (window as any).__studio.useApp.setState({ activeLayerId: null });
      (window as any).__studio.useApp.setState({ activeLayerId: l.id });
    });
    await panel.getByTestId("typo-align-1").click();
    await expect.poll(async () => (await layer(page)).align).toBe("center");
    expect((await layer(page)).runs?.every((r: any) => r.align === undefined) ?? true).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("Párrafo por párrafo en UI/Web mientras se escribe, y en el código", async ({ page }) => {
  const errors = await open(page, "UI / Web");
  const ids = await page.evaluate(
    async ([DOC, text]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
      const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
      let made = "";
      let frame = "";
      A.commitUi("Texto", (ui: any) => {
        const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 500, h: 400, name: "Pantalla" });
        frame = s.id;
        const n = D.newUiNode("text", { text, x: 40, y: 40, w: 400, fontSize: 30, sizeW: "fixed", sizeH: "hug", fill: "#111111" });
        made = n.id;
        return D.addNode(s.ui, n, frame);
      });
      U.useUi.getState().setSel([made]);
      U.useUi.getState().fit();
      U.useUi.getState().setEditing(made);
      return { made, frame };
    },
    [DOC, THREE],
  );
  const editor = page.getByRole("textbox", { name: "Escribir sobre el lienzo" });
  await expect(editor).toBeVisible();
  const panel = page.locator(".typo");
  await panel.getByText("Párrafo", { exact: true }).click();
  await caret(page, editor, 18);
  await panel.getByTestId("typo-align-1").click();
  await page.keyboard.press("Control+Enter");
  const node = () => page.evaluate((i) => (window as any).__studio.useApp.getState().doc.ui.nodes[i], ids.made);
  await expect.poll(async () => (await node()).runs).toMatchObject([{ start: 15, end: 31, align: "center" }]);
  const html = await page.evaluate(
    async ([DOC, frame]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      return D.screenToHtml((window as any).__studio.useApp.getState().doc.ui, frame) as string;
    },
    [DOC, ids.frame],
  );
  expect(html).toContain("text-align: center");
  expect(html).toContain("Segundo párrafo");
  expect(errors).toEqual([]);
});

test("Estilos de carácter: guardar, aplicar a otro texto y conservar en el archivo", async ({ page }) => {
  const errors = await open(page, "Foto");
  await addText(page);
  const panel = page.locator(".typo");
  await panel.getByText("Carácter", { exact: true }).click();
  await panel.getByTestId("typo-upper").click();
  await panel.getByTestId("typo-weight").selectOption("900");
  await panel.getByTestId("charstyle-save").click();
  await panel.getByTestId("charstyle-name").fill("Titular");
  await panel.getByTestId("charstyle-name").blur();
  await addText(page);
  await changes(page, () => panel.getByTestId("charstyle-apply").selectOption({ label: "Titular" }));
  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const re = (await D.readProjectPackage((await D.writeProjectPackage(doc)).bytes)).doc;
    const last = re.layers.filter((l: any) => l.kind === "text").at(-1);
    return { styles: re.charStyles, runs: last.runs };
  }, DOC);
  expect(out.styles).toMatchObject([{ name: "Titular", style: { caps: "upper", weight: 900 } }]);
  expect(out.runs[0]).toMatchObject({ start: 0, caps: "upper", weight: 900 });
  expect(errors).toEqual([]);
});
