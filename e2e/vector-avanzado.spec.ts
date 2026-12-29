import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

/** Añade trazados (rect o línea) y los deja seleccionados si se pide. */
const addPaths = (page: Page, list: { line?: boolean; x: number; y: number; w: number; h: number }[]) =>
  page.evaluate(
    async ({ DOC, list }) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      const layers = list.map((p) =>
        D.newPathLayer({
          subpaths: p.line ? D.linePath(p.w, p.h) : D.rectPath(p.w, p.h),
          x: p.x,
          y: p.y,
          fill: p.line ? null : "#dddddd",
          stroke: "#111111",
          strokeWidth: 3,
        }),
      );
      st.commit("Trazos", (d: any) => layers.reduce((acc: any, l: any) => D.addLayer(acc, l, null), d));
      return layers.map((l: any) => l.id);
    },
    { DOC, list },
  );

const select = (page: Page, ids: string[]) =>
  page.evaluate(async (ids) => (await import(/* @vite-ignore */ "/src/vectorActions.ts")).selectIds(ids), ids);
const layers = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers);
/** Punto del documento → pantalla. */
const screen = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const v = (window as any).__studio.useApp.getState().wsUi.vector.view;
      const r = document.querySelector(".vector-view")!.getBoundingClientRect();
      return { x: r.left + v.panX + x * v.zoom, y: r.top + v.panY + y * v.zoom };
    },
    [x, y],
  );
const clickDoc = async (page: Page, x: number, y: number) => {
  const p = await screen(page, x, y);
  await page.mouse.click(p.x, p.y);
};
const dragDoc = async (page: Page, from: [number, number], to: [number, number]) => {
  const a = await screen(page, ...from),
    b = await screen(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
};

test("pintura interactiva: pinta un recinto y lo rehace al mover el trazo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const [, line] = await addPaths(page, [
    { x: 100, y: 100, w: 300, h: 200 },
    { line: true, x: 250, y: 60, w: 0, h: 280 },
  ]);
  await select(page, []);
  await page.keyboard.press("k");
  await clickDoc(page, 160, 200);
  await expect.poll(async () => (await layers(page)).filter((l: any) => l.live).length).toBe(1);
  const width = async () => {
    const l = (await layers(page)).find((x: any) => x.live);
    return Math.round(Math.max(...l.subpaths[0].nodes.map((n: any) => n.x)));
  };
  expect(await width()).toBe(150);
  await page.evaluate((id) => (window as any).__studio.useApp.getState().patchLayer(id, { x: 300 }, "Mover"), line);
  expect(await width()).toBe(200);
  await page.screenshot({ path: "test-results/vector-pintura.png" });
  expect(errors).toEqual([]);
});

test("envoltura: curvatura, malla libre arrastrable y soltar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const [id] = await addPaths(page, [{ x: 150, y: 150, w: 300, h: 100 }]);
  await select(page, [id]);
  await page.getByRole("button", { name: "Envoltura" }).click();
  await page.getByTestId("envelope-type").selectOption("arch");
  const top = async () => {
    const l = (await layers(page))[0];
    return Math.round(Math.min(...l.subpaths[0].nodes.map((n: any) => n.y)));
  };
  expect(await top()).toBe(-25);
  await page.screenshot({ path: "test-results/vector-envoltura.png" });
  await page.getByTestId("envelope-type").selectOption("mesh");
  await expect(page.getByTestId("envelope-grid")).toBeVisible();
  expect(await top()).toBe(0);
  await dragDoc(page, [250, 150], [250, 90]);
  expect(await top()).toBeLessThan(-40);
  await page.screenshot({ path: "test-results/vector-envoltura-malla.png" });
  await page.getByTestId("envelope-release").click();
  expect(await top()).toBe(0);
  expect((await layers(page))[0].envelope).toBeUndefined();
  expect(errors).toEqual([]);
});

test("malla de degradado: se elige, se colorea un punto y se arrastra", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const [id] = await addPaths(page, [{ x: 150, y: 150, w: 300, h: 200 }]);
  await select(page, [id]);
  await page.locator('[data-paint="Relleno"] [data-mesh]').click();
  await page.getByTestId("mesh-editor").getByRole("button", { name: "Editar puntos" }).click();
  await expect(page.getByTestId("mesh-grid")).toBeVisible();
  await dragDoc(page, [300, 250], [340, 280]);
  const fill = async () => (await layers(page))[0].fill;
  expect((await fill()).points[4].x).toBeGreaterThan(0.6);
  await expect(page.getByTestId("mesh-editor")).toContainText("Color del punto 5");
  await page.screenshot({ path: "test-results/vector-malla.png" });
  expect(errors).toEqual([]);
});

const EPS = `%!PS-Adobe-3.0 EPSF-3.0
%%BoundingBox: 0 0 150 150
%%EndComments
/m {moveto} bind def /l {lineto} bind def
1 0 0 setrgbcolor 10 10 m 100 10 l 100 100 l closepath fill
0 0 1 setrgbcolor 40 40 60 60 rectfill
showpage
%%EOF`;

test("EPS: se abre como formas editables y se exporta", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await page.getByTestId("vector-file-menu").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("vopt-import-eps").click();
  await (await chooser).setFiles({ name: "logo.eps", mimeType: "application/postscript", buffer: Buffer.from(EPS) });
  await expect.poll(async () => (await layers(page)).length).toBe(2);
  expect((await layers(page)).map((l: any) => l.fill)).toEqual(["#ff0000", "#0000ff"]);
  await page.getByTestId("vector-file-menu").click();
  const download = page.waitForEvent("download");
  await page.getByTestId("vopt-export-eps").click();
  const file = await (await download).path();
  const text = (await import("node:fs")).readFileSync(file, "latin1");
  expect(text.startsWith("%!PS-Adobe-3.0 EPSF-3.0")).toBe(true);
  expect(text).toContain("1 0 0 rg newpath");
  expect(errors).toEqual([]);
});
