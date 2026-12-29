import { expect, test, type Locator, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

// Al elegir en el lienzo, el listado de capas se coloca donde está la capa elegida.

const N = 18;

/** N rectángulos repartidos por el lienzo; el primero queda al fondo (última fila del listado). */
const addShapes = (page: Page) =>
  page.evaluate(async (N) => {
    const D: any = await import("/@fs" + (window as any).__docPath);
    const st = (window as any).__studio.useApp.getState();
    const { width, height } = st.doc;
    st.commit("Formas", (d: any) => {
      let out = d;
      for (let i = 0; i < N; i++) {
        const l = D.newShapeLayer({ x: width * (0.08 + (i % 6) * 0.16), y: height * (0.15 + Math.floor(i / 6) * 0.28), shape: "rect" });
        out = D.addLayer(out, { ...l, width: width * 0.08, height: height * 0.1, name: `Forma ${i + 1}` }, null);
      }
      return out;
    });
  }, N);

/** Punto de pantalla del centro de la capa número `i` (de 0, la del fondo). */
const pointOf = (page: Page, i: number) =>
  page.evaluate((i) => {
    const { useApp, layerBounds } = (window as any).__studio;
    const s = useApp.getState();
    const b = layerBounds(s.doc.layers[i]);
    const v = s.wsUi[s.workspace].view;
    const r = [...document.querySelectorAll<HTMLElement>(".viewport")].find((e) => e.offsetParent)!.getBoundingClientRect();
    return { x: r.left + v.panX + (b.x + b.width / 2) * v.zoom, y: r.top + v.panY + (b.y + b.height / 2) * v.zoom };
  }, i);

const clickCanvas = async (page: Page, i: number) => {
  const p = await pointOf(page, i);
  await page.mouse.click(p.x, p.y);
};

/** La fila se ve entera dentro de todas las cajas con barra que la contienen. */
const inView = (row: Locator) =>
  row.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < -1 || r.bottom > innerHeight + 1) return false;
    for (let box = el.parentElement; box; box = box.parentElement) {
      const o = getComputedStyle(box).overflowY;
      if (o !== "auto" && o !== "scroll") continue;
      const b = box.getBoundingClientRect();
      if (r.top < b.top - 1 || r.bottom > b.bottom + 1) return false;
    }
    return true;
  });

const scrollOf = (list: Locator) => list.evaluate((el) => el.scrollTop);
const toTop = (list: Locator) => list.evaluate((el) => void (el.scrollTop = 0));

async function open(page: Page, space = "Foto", url?: string) {
  const errors = await boot(page);
  if (url) await page.goto(url);
  await page.evaluate((p) => ((window as any).__docPath = p), new URL("../packages/document/src/index.ts", import.meta.url).pathname);
  await createFromHome(page, space);
  await page.waitForTimeout(500);
  await addShapes(page);
  await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    st.setActive(st.doc.layers.at(-1).id);
    (window as any).__studio.useApp.setState({ tool: "move" });
  });
  return errors;
}

test("Foto: elegir en el lienzo coloca el listado en esa capa, sin saltos si ya se ve", async ({ page }) => {
  const errors = await open(page);
  const list = page.locator("ul.layers");
  const row = (n: number) => list.locator("li", { has: page.getByText(`Forma ${n}`, { exact: true }) });
  await toTop(list);
  expect(await inView(row(1))).toBe(false);

  await clickCanvas(page, 0);
  await expect(row(1)).toHaveClass(/\bon\b/);
  await expect.poll(() => inView(row(1))).toBe(true);

  // La vecina ya se ve: el listado no se mueve.
  const before = await scrollOf(list);
  await clickCanvas(page, 1);
  await expect(row(2)).toHaveClass(/\bon\b/);
  expect(await scrollOf(list)).toBe(before);

  // Volver a pulsar la misma capa después de desplazar el listado la enseña de nuevo.
  await toTop(list);
  await clickCanvas(page, 1);
  await expect.poll(() => inView(row(2))).toBe(true);

  // Elegir desde el listado no lo mueve, aunque la fila asome a medias.
  await list.evaluate((el) => void (el.scrollTop = 14));
  const partial = await scrollOf(list);
  const box = (await list.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 6);
  expect(await scrollOf(list)).toBe(partial);
  expect(errors).toEqual([]);
});

test("Foto: una capa dentro de un grupo cerrado lo abre y el grupo sigue abierto al moverla", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    const ids = [st.doc.layers[0].id, st.doc.layers[1].id];
    st.commit("Grupo", (d: any) => ({
      ...d,
      groups: [{ id: "g1", name: "Grupo 1", collapsed: true }],
      layers: d.layers.map((l: any) => (ids.includes(l.id) ? { ...l, groupId: "g1" } : l)),
    }));
  });
  const list = page.locator("ul.layers");
  const row = list.locator("li", { has: page.getByText("Forma 1", { exact: true }) });
  await expect(row).toHaveCount(0);
  const p = await pointOf(page, 0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 20, p.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => inView(row)).toBe(true);
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.groups[0].collapsed)).toBeFalsy();
  // Plegarlo a mano sigue funcionando.
  await page.getByTestId("group-fold").click();
  await expect(row).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Vector: el listado de objetos sigue a lo que se elige en el lienzo", async ({ page }) => {
  const errors = await open(page, "Vector");
  await page.evaluate(() => (window as any).__studio.useApp.setState({ tool: "move" }));
  const list = page.getByTestId("vector-layers");
  const row = list.locator("li", { has: page.getByText("Forma 1", { exact: true }) });
  await toTop(list);
  expect(await inView(row)).toBe(false);
  await clickCanvas(page, 0);
  await expect(row).toHaveClass(/\bon\b/);
  await expect.poll(() => inView(row)).toBe(true);
  await toTop(list);
  await clickCanvas(page, 0);
  await expect.poll(() => inView(row)).toBe(true);
  expect(errors).toEqual([]);
});

test("Motion: la línea de tiempo se coloca en la capa elegida en el lienzo", async ({ page }) => {
  const errors = await open(page);
  await switchTo(page, "Motion");
  await page.waitForTimeout(700);
  const list = page.locator(".mt-scroll");
  const row = list.locator(".mt-row.layer", { has: page.getByText("Forma 1", { exact: true }) });
  await toTop(list);
  expect(await inView(row)).toBe(false);
  const box = (await page.locator(".mo-frame canvas").boundingBox())!;
  const { width } = await page.evaluate(() => (window as any).__studio.useApp.getState().doc);
  const k = box.width / width;
  const c = await page.evaluate(() => {
    const { useApp, layerBounds } = (window as any).__studio;
    const b = layerBounds(useApp.getState().doc.layers[0]);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.click(box.x + c.x * k, box.y + c.y * k);
  await expect(row).toHaveClass(/active/);
  await expect.poll(() => inView(row)).toBe(true);
  expect(errors).toEqual([]);
});

test("UI / Web: el árbol se despliega y se coloca en el elemento elegido", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const frame = await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, { x: 0, y: 0, w: 800, h: 600, fill: "#ffffff" });
    for (let i = 0; i < 40; i++)
      uiActions.createNode("rect", f, {
        name: `Bloque ${i + 1}`,
        x: 20 + (i % 8) * 90,
        y: 20 + Math.floor(i / 8) * 90,
        w: 60,
        h: 60,
        fill: "#ff0000",
      });
    useUi.getState().setSel([]);
    useUi.getState().setView({ zoom: 1, panX: 50, panY: 50 });
    return f as string;
  });
  const tree = page.getByTestId("ui-layers");
  const row = tree.locator(".tree-row", { has: page.getByText("Bloque 1", { exact: true }) });
  await tree.locator(`[data-layer="${frame}"] button.tw`).click();
  await expect(row).toHaveCount(0);
  const box = (await page.getByTestId("ui-canvas").locator("svg").first().boundingBox())!;
  await page.mouse.click(box.x + 50 + 50, box.y + 50 + 50);
  await expect(row).toHaveClass(/\bon\b/);
  await expect.poll(() => inView(row)).toBe(true);
  expect(errors).toEqual([]);
});

test.describe("Tablet", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test("tocar una capa en el lienzo coloca el listado en ella", async ({ page }) => {
    const errors = await open(page, "Foto", "/?tablet=1");
    const list = page.locator("ul.layers");
    const row = list.locator("li", { has: page.getByText("Forma 1", { exact: true }) });
    await toTop(list);
    const p = await pointOf(page, 0);
    await page.touchscreen.tap(p.x, p.y);
    await expect(row).toHaveClass(/\bon\b/);
    await expect.poll(() => inView(row)).toBe(true);
    expect(errors).toEqual([]);
  });
});
