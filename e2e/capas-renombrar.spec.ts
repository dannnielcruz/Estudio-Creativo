import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome, switchTo } from "./helpers";

// Renombrar capas desde el listado en cada modo: doble clic, doble toque o menú contextual.

const names = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => l.name));
const lastName = async (page: Page) => (await names(page)).at(-1);
const field = (page: Page) => page.getByTestId("layer-rename");

async function open(page: Page, space = "Foto") {
  const errors = await boot(page);
  await createFromHome(page, space);
  await addRectLayer(page);
  await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    st.setActive(st.doc.layers.at(-1).id);
  });
  return errors;
}

for (const [space, rows] of [
  ["Foto", "ul.layers li"],
  ["Vector", '[data-testid="vector-layers"] li'],
  ["Motion", ".mt-row.layer .mt-label"],
] as const) {
  test(`${space}: renombrar con confirmar, cancelar, vacío, deshacer y menú contextual`, async ({ page }) => {
    const errors = await open(page, space === "Motion" ? "Foto" : space);
    if (space === "Motion") await switchTo(page, "Motion");
    const row = page.locator(rows).first();
    const original = (await lastName(page)) as string;
    const name = row.locator("[data-rename]");

    await name.dblclick();
    await field(page).fill("Sol");
    await field(page).press("Enter");
    await expect(name).toHaveText("Sol");
    expect(await lastName(page)).toBe("Sol");

    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    await expect(name).toHaveText(original);
    await page.evaluate(() => (window as any).__studio.useApp.getState().redo());
    await expect(name).toHaveText("Sol");

    // Esc y ✕ descartan.
    await name.dblclick();
    await field(page).fill("No");
    await field(page).press("Escape");
    await expect(name).toHaveText("Sol");
    await name.dblclick();
    await field(page).fill("No");
    await row.getByRole("button", { name: "Cancelar" }).click();
    await expect(name).toHaveText("Sol");

    // Vacío: se conserva el anterior y se avisa.
    await name.dblclick();
    await field(page).fill("   ");
    await field(page).press("Enter");
    await expect(name).toHaveText("Sol");
    await expect(page.locator(".toast").filter({ hasText: "no puede quedar vacío" })).toBeVisible();

    // Menú contextual de la fila y ✓.
    await name.click({ button: "right" });
    await page.getByTestId("ctx-rename").click();
    await field(page).fill("Luna");
    await row.getByRole("button", { name: "Guardar nombre" }).click();
    await expect(name).toHaveText("Luna");
    expect(await lastName(page)).toBe("Luna");

    // El nombre viaja en el proyecto guardado.
    const saved = await page.evaluate(
      async (p) => {
        const D: any = await import(/* @vite-ignore */ p);
        const doc = (window as any).__studio.useApp.getState().doc;
        return D.parseDocument(D.serializeDocument(doc)).layers.at(-1).name;
      },
      "/@fs" + new URL("../packages/document/src/index.ts", import.meta.url).pathname,
    );
    expect(saved).toBe("Luna");
    expect(errors).toEqual([]);
  });
}

test("UI / Web: renombrar desde el árbol, también el componente principal", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const id = await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, { name: "Tarjeta", x: 0, y: 0, w: 300, h: 200, fill: "#ffffff" });
    useUi.getState().setSel([f]);
    uiActions.createComponentFromSelection();
    return f as string;
  });
  const name = page.getByTestId("ui-layers").locator(`[data-rename="${id}"]`);
  await name.dblclick();
  await field(page).fill("Botón principal");
  await field(page).press("Enter");
  await expect(name).toHaveText("Botón principal");
  await expect(page.getByTestId("ui-components")).toHaveCount(0);
  await page.getByTestId("tab-assets").click();
  await expect(page.getByTestId("ui-components")).toContainText("Botón principal");
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect(page.getByTestId("ui-components")).not.toContainText("Botón principal");
  expect(errors).toEqual([]);
});

test("UI / Web: renombrar conserva la pareja de la animación inteligente en un solo deshacer", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const ids = await page.evaluate(() => {
    const { uiActions, useApp } = (window as any).__studio;
    uiActions.ensureUi();
    const a = uiActions.createNode("frame", null, { name: "A", x: 0, y: 0, w: 300, h: 200 });
    const b = uiActions.createNode("frame", null, { name: "B", x: 400, y: 0, w: 300, h: 200 });
    const one = uiActions.createNode("rect", a, { name: "Caja", x: 10, y: 10, w: 50, h: 50 });
    const two = uiActions.createNode("rect", b, { name: "Caja", x: 90, y: 90, w: 50, h: 50 });
    useApp.getState().commit("Enlace", (d: any) => {
      const node = d.ui.nodes[one];
      const go = {
        id: "i1",
        trigger: "click",
        delay: 0,
        action: "navigate",
        target: b,
        transition: { type: "smart", duration: 300, easing: "ease" },
      };
      return { ...d, ui: { ...d.ui, nodes: { ...d.ui.nodes, [one]: { ...node, interactions: [go] } } } };
    });
    return [one, two] as string[];
  });
  const both = () => page.evaluate((ids) => ids.map((id) => (window as any).__studio.useApp.getState().doc.ui.nodes[id].name), ids);
  await page.getByTestId("ui-layers").locator(`[data-rename="${ids[0]}"]`).dblclick();
  await field(page).fill("Tarjeta");
  await field(page).press("Enter");
  expect(await both()).toEqual(["Tarjeta", "Tarjeta"]);
  await expect(page.locator(".toast").filter({ hasText: "su pareja" })).toBeVisible();
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect(await both()).toEqual(["Caja", "Caja"]);
  expect(errors).toEqual([]);
});

test.describe("Tablet", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test("doble toque en el nombre lo edita y ✓ lo guarda", async ({ page }) => {
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    const row = page.locator("ul.layers li").first();
    const box = (await row.locator("[data-rename]").boundingBox())!;
    // Los toques llevan su hora: con `tap` dos veces, una máquina cargada deja pasar más que el plazo del doble toque.
    const cdp = await page.context().newCDPSession(page);
    const now = Date.now() / 1000;
    const touchPoints = [{ x: box.x + 10, y: box.y + box.height / 2 }];
    for (const [i, at] of [0, 0.15].entries()) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints, timestamp: now + at });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: now + at + 0.05 });
    }
    await field(page).fill("Fondo azul");
    await row.getByRole("button", { name: "Guardar nombre" }).tap();
    await expect(row.locator("[data-rename]")).toHaveText("Fondo azul");
    expect(errors).toEqual([]);
  });
});

const clipNames = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.name)));

async function addTitleClip(page: Page) {
  await page.evaluate(async () => {
    const V: any = await import("/src/video/videoStore.ts" as string);
    V.addTitle();
  });
}

test("Video: doble clic sobre un clip lo renombra, sin moverlo, y el título escrito después no lo pisa", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  await addTitleClip(page);
  const clip = page.getByTestId("clip").first();
  const before = await clip.boundingBox();
  await clip.dblclick();
  await field(page).fill("Entrada");
  await field(page).press("Enter");
  await expect(clip.locator("[data-rename]")).toHaveText("Entrada");
  expect(await clip.boundingBox()).toEqual(before);
  await page.evaluate(async () => {
    const V: any = await import("/src/video/videoStore.ts" as string);
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
    V.patchTitle(id, { text: "Otro texto" });
  });
  expect(await clipNames(page)).toEqual(["Entrada"]);
  await clip.click({ button: "right" });
  await page.getByTestId("ctx-rename").click();
  await field(page).fill("No");
  await field(page).press("Escape");
  await expect(clip.locator("[data-rename]")).toHaveText("Entrada");
  expect(errors).toEqual([]);
});

test.describe("Tablet: Video", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test("doble toque sobre un clip lo renombra", async ({ page }) => {
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await createFromHome(page, "Video");
    await addTitleClip(page);
    const box = (await page.getByTestId("clip").first().boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await field(page).fill("Cierre");
    await page.getByRole("button", { name: "Guardar nombre" }).tap();
    expect(await clipNames(page)).toEqual(["Cierre"]);
    expect(errors).toEqual([]);
  });
});
