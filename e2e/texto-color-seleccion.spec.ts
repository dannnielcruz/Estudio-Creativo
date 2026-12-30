import { expect, test, type Locator, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Con letras seleccionadas, TODO control de color cambia solo esas letras, también arrastrando en el selector. */
test.describe.configure({ timeout: 60_000 });

const open = async (page: Page, mode: string, mac = false) => {
  // WebKit (Mac, iPad) no enfoca los botones al pulsarlos: el cuadro perdería el foco sin saber adónde fue.
  if (mac)
    await page.addInitScript(() =>
      document.addEventListener("mousedown", (e) => {
        if (e.defaultPrevented || !(e.target as Element).closest("button")) return;
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }),
    );
  await page.setViewportSize({ width: 1480, height: 924 });
  const errors = await boot(page);
  await createFromHome(page, mode);
  return errors;
};

const addText = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const l = D.newTextLayer({ x: 150, y: 200, text: "Hola mundo", fontSize: 120, color: "#111111" });
    st.commit("Texto", (d: any) => D.addLayer(d, l, null));
    return l.id as string;
  }, DOC);
const layer = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text"));

/** Escribe sobre el lienzo y selecciona «mundo». */
async function editWord(page: Page, mode: string) {
  const id = await addText(page);
  await page.evaluate(async (id) => {
    const V: any = await import(/* @vite-ignore */ "/src/vectorStore.ts");
    V.useVector.getState().setSel([id]);
    const T: any = await import(/* @vite-ignore */ "/src/textOps.ts");
    T.editText(id);
  }, id);
  const input = page.getByTestId("text-canvas-input");
  await input.waitFor();
  await input.press("End");
  for (let i = 0; i < 5; i++) await input.press("Shift+ArrowLeft");
  await expect(page.getByTestId("text-style-bar"), mode).toBeVisible();
}

const area = async (page: Page) => {
  const b = (await page.getByTestId("color-window").getByTestId("color-area").boundingBox())!;
  // Un arrastre real: pulsar, mover y soltar dentro del cuadro de colores.
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 1, b.y + 1, { steps: 4 });
  await page.mouse.up();
};
const hue = async (page: Page) => {
  const b = (await page.getByTestId("color-window").getByTestId("color-hue").boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height / 2);
};
const byArea = async (page: Page, trigger: Locator) => {
  await trigger.click();
  await area(page);
};
/** Solo «mundo» cambió de color; el resto del texto sigue igual. */
const onlyWord = async (page: Page) => {
  await expect.poll(async () => (await layer(page)).runs?.map((r: any) => [r.start, r.end])).toEqual([[5, 10]]);
  const l = await layer(page);
  expect(l.color).toBe("#111111");
  expect(l.runs[0].color).not.toBe("#111111");
};

const controls: Record<string, [string, (p: Page) => Promise<unknown>][]> = {
  Foto: [
    ["barra flotante", (p) => byArea(p, p.getByTestId("text-style-bar").getByRole("button", { name: "Color de la selección" }))],
    ["panel", (p) => byArea(p, p.getByRole("button", { name: "Color del texto" }))],
    ["color principal", (p) => byArea(p, p.getByTestId("swatch-fg"))],
  ],
  Vector: [
    ["barra flotante", (p) => byArea(p, p.getByTestId("text-style-bar").getByRole("button", { name: "Color de la selección" }))],
    ["panel", (p) => byArea(p, p.getByRole("button", { name: "Color del texto" }))],
    ["muestra de relleno", (p) => byArea(p, p.getByTestId("swatch-fill"))],
    ["Apariencia > Relleno", (p) => byArea(p, p.getByRole("button", { name: "Color: Relleno" }))],
  ],
  Dibujo: [["color principal", (p) => byArea(p, p.getByRole("button", { name: "Color principal" }))]],
};

for (const [mode, list] of Object.entries(controls))
  for (const [name, use] of list)
    for (const mac of [false, true])
      test(`${mode}: ${name}${mac ? " (foco como en Mac)" : ""}`, async ({ page }) => {
        const errors = await open(page, mode, mac);
        await editWord(page, mode);
        await use(page);
        await onlyWord(page);
        // La escritura sigue abierta, con las mismas letras, y un segundo gesto (el tono) va a ellas.
        await expect(page.getByTestId("text-canvas-input")).toHaveCount(1);
        const before = (await layer(page)).runs[0].color;
        await hue(page);
        await expect.poll(async () => (await layer(page)).runs[0].color).not.toBe(before);
        await onlyWord(page);
        // Un arrastre es un solo paso de deshacer.
        await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
        expect((await layer(page)).runs[0].color).toBe(before);
        expect(errors).toEqual([]);
      });

test("Selector: código, muestras de armonía, recientes y cuentagotas van a la selección", async ({ page }) => {
  const errors = await open(page, "Foto", true);
  await editWord(page, "Foto");
  await page.getByTestId("text-style-bar").getByRole("button", { name: "Color de la selección" }).click();
  const win = page.getByTestId("color-window");
  const color = async () => (await layer(page)).runs?.[0].color;
  await win.getByTestId("color-hex").fill("#ff0000");
  await win.getByTestId("color-hex").press("Enter");
  await expect.poll(color).toBe("#ff0000");
  await win.getByTestId("color-harmony").getByRole("button").nth(1).click();
  await expect.poll(color).not.toBe("#ff0000");
  await win
    .getByTestId("color-recent")
    .getByRole("button", { name: /#ff0000/ })
    .click();
  await expect.poll(color).toBe("#ff0000");
  await win.getByTestId("color-dropper-btn").click();
  await page.getByTestId("color-dropper").click({ position: { x: 5, y: 5 } });
  await expect.poll(color).not.toBe("#ff0000");
  await onlyWord(page);
  await expect(page.getByTestId("text-canvas-input")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("Vector: degradado y borde avisan y no cambian el texto", async ({ page }) => {
  const errors = await open(page, "Vector");
  await editWord(page, "Vector");
  await page.locator('[data-paint="Relleno"] [data-gradient]').click();
  await expect(page.getByText("solo se puede usar un color sólido")).toBeVisible();
  const l = await layer(page);
  expect([l.color, l.runs, l.fill]).toEqual(["#111111", undefined, undefined]);
  await expect(page.getByTestId("text-canvas-input")).toHaveCount(1);
  expect(errors).toEqual([]);
});

/** Selecciona las primeras cuatro letras en un cuadro de texto de un panel. */
const pickFirst = (field: Locator) =>
  field.evaluate((el) => {
    (el as HTMLTextAreaElement).focus();
    (el as HTMLTextAreaElement).setSelectionRange(0, 4);
    document.dispatchEvent(new Event("selectionchange"));
  });
const FIRST = [[0, 4]];
const spans = (runs: any[] | undefined) => runs?.map((r) => [r.start, r.end]);

for (const mac of [false, true]) {
  const tag = mac ? " (foco como en Mac)" : "";

  test(`Cuadro de texto del panel: su color y el principal${tag}`, async ({ page }) => {
    const errors = await open(page, "Foto", mac);
    const id = await addText(page);
    await page.evaluate((id) => (window as any).__studio.useApp.setState({ activeLayerId: id }), id);
    await pickFirst(page.getByRole("textbox", { name: "Texto", exact: true }));
    await byArea(page, page.getByRole("button", { name: "Color del texto" }));
    await expect.poll(async () => spans((await layer(page)).runs)).toEqual(FIRST);
    expect((await layer(page)).color).toBe("#111111");
    const before = (await layer(page)).runs[0].color;
    await page.getByTestId("color-close").click();
    await byArea(page, page.getByTestId("swatch-fg"));
    await hue(page);
    await expect.poll(async () => (await layer(page)).runs[0].color).not.toBe(before);
    expect([spans((await layer(page)).runs), (await layer(page)).color]).toEqual([FIRST, "#111111"]);
    expect(errors).toEqual([]);
  });

  test(`Contenido: color de la publicación${tag}`, async ({ page }) => {
    const errors = await open(page, "Foto", mac);
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      st.commit("Publicación", (d: any) => D.addTemplateArtboard(d, { formatId: D.SOCIAL_FORMATS[0].id, templateId: "anuncio" }).doc);
      (window as any).__studio.useApp.getState().switchWorkspace("contenido");
    }, DOC);
    const field = page.getByTestId("text-field").first();
    const name = (await field.getAttribute("aria-label"))!;
    const node = () =>
      page.evaluate((n) => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text" && l.name === n), name);
    const color = (await node()).color;
    await pickFirst(field);
    await byArea(page, page.getByRole("button", { name: `Color de ${name}`, exact: true }));
    await expect.poll(async () => spans((await node()).runs)).toEqual(FIRST);
    expect((await node()).color).toBe(color);
    expect(errors).toEqual([]);
  });

  test(`Video: color del título${tag}`, async ({ page }) => {
    const errors = await open(page, "Video", mac);
    await page.click('[data-testid="tab-titles"]');
    await page.locator('[data-testid="title-preset"]').first().click();
    const field = page.getByTestId("title-text");
    await field.fill("HOLA MUNDO");
    const title = () =>
      page.evaluate(
        () =>
          (window as any).__studio.useApp
            .getState()
            .doc.timeline.tracks.flatMap((t: any) => t.clips)
            .find((c: any) => c.kind === "title").title,
      );
    const color = (await title()).color;
    await pickFirst(field);
    await byArea(page, page.getByRole("button", { name: "Color del título" }));
    await expect.poll(async () => spans((await title()).runs)).toEqual(FIRST);
    expect((await title()).color).toBe(color);
    expect(errors).toEqual([]);
  });

  test(`UI/Web: color escribiendo en el lienzo y en el panel${tag}`, async ({ page }) => {
    const errors = await open(page, "UI / Web", mac);
    const id = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
      const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
      let made = "";
      A.commitUi("Texto", (ui: any) => {
        const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 400, h: 300, name: "Pantalla" });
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
        return D.addNode(s.ui, n, s.id);
      });
      U.useUi.getState().setSel([made]);
      U.useUi.getState().fit();
      U.useUi.getState().setEditing(made);
      return made;
    }, DOC);
    const node = () => page.evaluate((i) => (window as any).__studio.useApp.getState().doc.ui.nodes[i], id);
    const editor = page.getByRole("textbox", { name: "Escribir sobre el lienzo" });
    await pickFirst(editor);
    await byArea(page, page.getByRole("button", { name: "Color", exact: true }));
    await expect(editor).toHaveCount(1);
    await page.getByTestId("color-close").click();
    await editor.focus();
    await page.keyboard.press("Control+Enter");
    await expect.poll(async () => spans((await node()).runs)).toEqual(FIRST);
    expect((await node()).fill).toBe("#111111");
    // Ahora desde el cuadro de texto del panel.
    const before = (await node()).runs[0].color;
    await pickFirst(page.getByTestId("text-content"));
    await page.getByRole("button", { name: "Color", exact: true }).click();
    await hue(page);
    await expect.poll(async () => (await node()).runs[0].color).not.toBe(before);
    expect([spans((await node()).runs), (await node()).fill]).toEqual([FIRST, "#111111"]);
    expect(errors).toEqual([]);
  });
}

test("UI/Web sin letras seleccionadas: el color del panel cambia todo y no se pierde lo escrito", async ({ page }) => {
  const errors = await open(page, "UI / Web");
  const id = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts");
    const U: any = await import(/* @vite-ignore */ "/src/uiStore.ts");
    let made = "";
    A.commitUi("Texto", (ui: any) => {
      const s = D.addScreen(ui, U.useUi.getState().pageId ?? ui.pages[0].id, { w: 400, h: 300, name: "Pantalla" });
      const n = D.newUiNode("text", { text: "Hola", x: 40, y: 40, w: 300, fontSize: 40, sizeW: "hug", sizeH: "hug", fill: "#111111" });
      made = n.id;
      return D.addNode(s.ui, n, s.id);
    });
    U.useUi.getState().setSel([made]);
    U.useUi.getState().fit();
    U.useUi.getState().setEditing(made);
    return made;
  }, DOC);
  const editor = page.getByRole("textbox", { name: "Escribir sobre el lienzo" });
  await editor.press("End");
  await editor.pressSequentially(" mundo");
  await byArea(page, page.getByRole("button", { name: "Color", exact: true }));
  const node = () => page.evaluate((i) => (window as any).__studio.useApp.getState().doc.ui.nodes[i], id);
  await expect.poll(async () => (await node()).fill).not.toBe("#111111");
  expect((await node()).text).toBe("Hola mundo");
  expect(errors).toEqual([]);
});

/** En Motion no se escribe texto ni se seleccionan letras: su color es el de la capa y respeta el de cada letra. */
test("Motion: arrastrar el color de la capa conserva los colores por letra", async ({ page }) => {
  const errors = await open(page, "Motion");
  await page.locator('[data-act="add-text"]').click();
  await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    const id = st.activeLayerId;
    st.commit("Estilo de texto", (d: any) => ({
      ...d,
      layers: d.layers.map((l: any) => (l.id === id ? { ...l, runs: [{ start: 0, end: 2, color: "#ff0000" }] } : l)),
    }));
  });
  await expect(page.getByTestId("text-canvas-input")).toHaveCount(0);
  await byArea(page, page.locator(".mo-colorrow").getByRole("button", { name: "Color", exact: true }));
  await hue(page);
  const state = () =>
    page.evaluate(() => {
      const d = (window as any).__studio.useApp.getState().doc;
      const l = d.layers.find((x: any) => x.kind === "text");
      return { runs: l.runs, color: l.color, animated: JSON.stringify(d).includes('"color":"#') };
    });
  await expect.poll(async () => (await state()).runs).toEqual([{ start: 0, end: 2, color: "#ff0000" }]);
  expect((await state()).animated).toBe(true);
  expect(errors).toEqual([]);
});
