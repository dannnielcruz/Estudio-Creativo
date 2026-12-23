import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const layers = (p: Page) =>
  p.evaluate(
    () => (window as any).__studio.useApp.getState().doc?.layers.map((l: any) => ({ id: l.id, name: l.name, opacity: l.opacity })) ?? [],
  );
const addRect = (p: Page) =>
  p.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    st.commit("Forma", (d: any) => D.addLayer(d, D.newShapeLayer({ x: 100, y: 100, shape: "rect" }), null));
  }, DOC);

test("mismo proyecto en dos ventanas: cambios, deshacer y modos independientes", async ({ page, context }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRect(page);
  await page.getByTestId("window-menu").click();
  const [win] = await Promise.all([context.waitForEvent("page"), page.getByTestId("new-window-vector").click()]);
  await win.waitForFunction(() => !!(window as any).__studio);
  // La ventana nueva recibe el proyecto y abre en el modo pedido; la principal sigue en el suyo.
  await expect(win.locator("header.topbar .ws-tab.active")).toContainText("Vector");
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Foto");
  expect(await layers(win)).toHaveLength(1);

  // Edición en la principal -> aparece en la otra.
  await addRect(page);
  await expect.poll(() => layers(win).then((l) => l.length)).toBe(2);

  // Edición en la secundaria -> aparece en la principal (fusión por capa).
  await addRect(win);
  await expect.poll(() => layers(page).then((l) => l.length)).toBe(3);
  expect((await layers(page)).map((l) => l.id)).toEqual((await layers(win)).map((l) => l.id));

  // Deshacer desde la secundaria deshace el último cambio global en las dos.
  await win.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(() => layers(page).then((l) => l.length)).toBe(2);
  await expect.poll(() => layers(win).then((l) => l.length)).toBe(2);
  // Y la principal (anfitriona) tiene la historia completa.
  const hist = await page.evaluate(() => (window as any).__studio.useApp.getState().histLabels.length);
  expect(hist).toBeGreaterThanOrEqual(4);

  // Dos capas distintas editadas casi a la vez no se pisan.
  const ids = (await layers(page)).map((l) => l.id);
  await page.evaluate((id) => (window as any).__studio.useApp.getState().patchLayer(id, { opacity: 0.4 }), ids[0]);
  await win.evaluate((id) => (window as any).__studio.useApp.getState().patchLayer(id, { opacity: 0.7 }), ids[1]);
  await expect.poll(async () => (await layers(page)).map((l) => l.opacity)).toEqual([0.4, 0.7]);
  await expect.poll(async () => (await layers(win)).map((l) => l.opacity)).toEqual([0.4, 0.7]);

  // El autoguardado lo hace solo el anfitrión.
  expect(await win.evaluate(() => (window as any).__studio.useApp.getState().dirty)).toBe(false);
  await expect(page.getByTestId("win-count")).toHaveText("2");
});

test("un trazo de pintura en una ventana llega a la otra", async ({ page, context }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setTool("brush");
    s.setOptions({ brushSize: 40, brushOpacity: 100 });
  });
  await page.getByTestId("window-menu").click();
  const [win] = await Promise.all([context.waitForEvent("page"), page.getByTestId("new-window-foto").click()]);
  await win.waitForFunction(() => !!(window as any).__studio);
  await expect.poll(() => win.evaluate(() => (window as any).__studio.useApp.getState().doc?.id ?? null)).not.toBeNull();
  const r = await page.evaluate(() => {
    const b = document.querySelector(".viewport .stage canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.move(r.x + r.w * 0.3, r.y + r.h * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + r.w * (0.3 + 0.05 * i), r.y + r.h * 0.5);
  await page.mouse.up();
  // La otra ventana recibe la capa con sus píxeles ya codificados y decodificados.
  await expect
    .poll(() =>
      win.evaluate(() => {
        const st = (window as any).__studio.useApp.getState();
        const l = st.doc?.layers.find((x: any) => x.kind === "raster" && x.assetId);
        if (!l) return -1;
        const a = st.doc.assets[l.assetId];
        const bmp = (window as any).__studio.getBitmap(l.assetId);
        if (!a?.src || !bmp) return -2;
        return bmp.getContext("2d").getImageData(Math.floor(bmp.width * 0.45), Math.floor(bmp.height * 0.5), 1, 1).data[3];
      }),
    )
    .toBeGreaterThan(0);
});

test("si cierra la ventana anfitriona, la otra toma el historial y el guardado", async ({ page, context }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await addRect(page);
  await page.getByTestId("window-menu").click();
  const [win] = await Promise.all([context.waitForEvent("page"), page.getByTestId("new-window-ui").click()]);
  await win.waitForFunction(() => !!(window as any).__studio);
  await expect.poll(() => layers(win).then((l) => l.length)).toBe(1);
  await page.close();
  await expect.poll(() => win.evaluate(() => (window as any).__studio.useApp.getState().remote.isMirror()), { timeout: 15000 }).toBe(false);
  await addRect(win);
  await win.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect(await layers(win)).toHaveLength(1);
});

test("abrir con un proyecto inexistente avisa", async ({ page }) => {
  await page.goto("/?join=no-existe&ws=foto");
  await expect(page.getByTestId("join-status")).toContainText("No se encontró", { timeout: 15000 });
});

test("copiar capas entre dos proyectos: menú Ventana y arrastrar fuera", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const a = await ctx.newPage();
  const b = await ctx.newPage();
  await boot(a);
  await boot(b);
  await b.evaluate(() => {
    Object.defineProperty(window, "screenX", { value: 2000 });
    Object.defineProperty(window, "screenY", { value: 0 });
  });
  await createFromHome(a, "Foto");
  await createFromHome(b, "Foto");
  await a.evaluate(() => (window as any).__studio.useApp.getState().rename("Proyecto A"));
  await b.evaluate(() => (window as any).__studio.useApp.getState().rename("Proyecto B"));
  await addRect(a);
  await addRect(a);
  expect(await layers(b)).toHaveLength(0);

  // Menú: enviar la capa elegida a «Proyecto B».
  await a.getByTestId("window-menu").click();
  await expect(a.locator('[data-testid^="send-to-"]')).toHaveCount(1, { timeout: 10000 });
  await a.locator('[data-testid^="send-to-"]').click();
  await expect.poll(() => layers(b).then((l) => l.length)).toBe(1);
  const sentId = (await layers(b))[0].id;
  expect(sentId).not.toBe((await layers(a))[1].id); // id nuevo en el destino
  expect(await layers(a)).toHaveLength(2); // el origen no pierde nada

  // Arrastrar la capa fuera de la ventana A y soltarla sobre B.
  const row = a.locator('[data-testid="layer-list"] li, .layers li').first();
  await row.dispatchEvent("dragend", { screenX: 2100, screenY: 200 });
  await expect.poll(() => layers(b).then((l) => l.length)).toBe(2);
  await ctx.close();
});

test("tableta gráfica: lo dibujado en una pantalla aparece en el lienzo de otra", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const canvas = await ctx.newPage();
  const pad = await ctx.newPage();
  await boot(canvas);
  await boot(pad);
  await createFromHome(canvas, "Foto");
  await createFromHome(pad, "Foto");
  await canvas.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setTool("brush");
    s.setOptions({ brushSize: 40, brushOpacity: 100 });
  });
  await canvas.getByTestId("window-menu").click();
  await canvas.getByTestId("pen-canvas").click();
  await pad.getByTestId("window-menu").click();
  await pad.getByTestId("pen-pad").click();
  await expect(pad.getByTestId("pad-link")).toContainText("Conectada", { timeout: 10000 });
  // Trazo horizontal por el centro de la superficie.
  const sz = pad.viewportSize()!;
  await pad.mouse.move(sz.width * 0.3, sz.height * 0.5);
  await pad.mouse.down();
  for (let i = 1; i <= 10; i++) await pad.mouse.move(sz.width * (0.3 + 0.04 * i), sz.height * 0.5);
  await pad.mouse.up();
  await expect
    .poll(() =>
      canvas.evaluate(() => {
        const st = (window as any).__studio.useApp.getState();
        const l = st.doc.layers.find((x: any) => x.kind === "raster" && x.assetId);
        if (!l) return -1;
        const bmp = (window as any).__studio.getBitmap(l.assetId);
        return bmp ? bmp.getContext("2d").getImageData(Math.floor(bmp.width * 0.5), Math.floor(bmp.height * 0.5), 1, 1).data[3] : -2;
      }),
    )
    .toBeGreaterThan(0);
  await pad.getByTestId("pad-exit").click();
  await expect(pad.getByTestId("pad-surface")).toHaveCount(0);
  await ctx.close();
});

test("tableta por red: en el navegador explica que necesita la app", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("window-menu").click();
  await page.getByTestId("pen-net-receive").click();
  await expect(page.getByTestId("pen-net-dialog")).toContainText("necesita la app");
});
