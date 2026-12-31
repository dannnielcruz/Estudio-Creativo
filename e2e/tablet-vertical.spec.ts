import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, createFromHome, switchTo } from "./helpers";
import { installTauriMock } from "./tauri-mock";

/* Tablet en vertical: barras delgadas, el lienzo manda, paneles en una hoja inferior con tres alturas. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const SHOTS = process.env.CAPTURAS;
const H = 1452; // Tab S9 Ultra en vertical, sin las barras de Android
test.use({ viewport: { width: 924, height: H }, hasTouch: true, userAgent: ANDROID });

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const open = async (page: Page, space = "Foto") => {
  await installTauriMock(page, []);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};
const newDoc = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setView({ fitted: false });
    const d = s.doc;
    s.commit("Tamaño", (x: any) => ({ ...x, width: 980, height: 1300 }));
    s.setView({ fitted: true, zoom: d ? 0.5 : 1 });
  });
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const sheetHeight = async (page: Page) => (await box(page, ".bsheet")).height;

test("colapsada: espacio de trabajo ≥70 %, barras ≤15 % y nada recortado ni encimado", async ({ page }) => {
  await open(page);
  await newDoc(page);
  await addRectLayer(page);
  await page.waitForTimeout(900);
  const [top, menus, ws, sheet] = await Promise.all(["header.topbar", ".photo-menus", ".ws .ws-body", ".bsheet"].map((s) => box(page, s)));
  const bars = menus.y + menus.height - top.y;
  console.log(
    `barras ${((bars / H) * 100).toFixed(1)} % · espacio ${((ws.height / H) * 100).toFixed(1)} % · hoja ${((sheet.height / H) * 100).toFixed(1)} %`,
  );
  expect(bars / H).toBeLessThanOrEqual(0.15);
  expect(ws.height / H).toBeGreaterThanOrEqual(0.7);
  expect(sheet.height / H).toBeLessThanOrEqual(0.1);
  // La obra se ve grande y sin meterse bajo las opciones, las herramientas ni las píldoras.
  const zoom = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return s.wsUi[s.workspace].view.zoom;
  });
  expect(zoom).toBeGreaterThanOrEqual(0.66);
  const [status, ctx, mod, fab, dock, row] = await Promise.all(
    [".ws .statusbar", ".context-bar", ".mod-bar", ".fab", ".float-dock", ".ws .sidepanel .layers li"].map((s) => box(page, s)),
  );
  for (const b of [ctx, mod, fab, dock]) expect(b.y + b.height).toBeLessThanOrEqual(status.y);
  expect(mod.x + mod.width).toBeLessThanOrEqual(ctx.x);
  expect(dock.y + dock.height).toBeLessThanOrEqual(fab.y);
  // La fila de vistazo cabe entera.
  expect(row.y + row.height).toBeLessThanOrEqual(H);
  // Las acciones de arriba, en una fila, con Guardar como y Nube.
  const tops = await page
    .locator(".topbar-right button:visible")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(10);
  await expect(page.getByTestId("save-as-button")).toBeInViewport();
  await expect(page.getByTestId("cloud-menu")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Cambiar tema" })).toBeInViewport({ ratio: 1 });
  await shot(page, "vertical-colapsada");
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTheme("dark"));
  await shot(page, "vertical-oscuro");
});

test("la hoja se arrastra entre tres alturas, recuerda la del proyecto y las pestañas cambian el contenido", async ({ page }) => {
  await open(page);
  await addRectLayer(page);
  await page.waitForTimeout(900);
  const canvas = await box(page, ".ws .viewport");
  const grip = page.getByTestId("sheet-grip");
  const drag = async (dy: number) => {
    const g = (await grip.boundingBox())!;
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 - dy, { steps: 12 });
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  await drag(480);
  await expect.poll(() => sheetHeight(page)).toBeCloseTo(Math.round(H * 0.45), -1);
  // La pestaña elegida aprovecha todo el ancho.
  await expect
    .poll(async () => (await box(page, ".ws .sidepanel[data-sheet-active] > [data-sheet-active]")).width)
    .toBeGreaterThan(924 * 0.9);
  await shot(page, "vertical-media");
  await drag(600);
  await expect.poll(() => sheetHeight(page)).toBeCloseTo(Math.round(H * 0.85), -1);
  // La hoja tapa el lienzo: el lienzo no cambia de tamaño.
  expect((await box(page, ".ws .viewport")).height).toBe(canvas.height);
  await page.getByRole("tab", { name: "Estilos de capa" }).click();
  await page.getByTestId("fx-shadow").check();
  const rows = page.locator(".fx-group").first().locator(":scope > *");
  await expect(rows.nth(5)).toBeVisible();
  const boxes = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
  await expect(page.locator(".ws .sidepanel .layers")).toBeHidden();
  await shot(page, "vertical-completa");
  await page.getByRole("tab", { name: "Historial" }).click();
  await expect(page.locator(".ws .sidepanel .history")).toBeVisible();

  const doc = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.id);
  expect(await page.evaluate((id) => JSON.parse(localStorage.getItem("estudio.chrome.v1")!).sheets[id], doc)).toBe("high");

  // Sin anclar, tocar el lienzo la baja.
  await drag(-500);
  await expect.poll(() => sheetHeight(page)).toBeCloseTo(Math.round(H * 0.45), -1);
  await page.getByTestId("sheet-pin").click();
  await expect(page.getByTestId("sheet-pin")).toHaveAttribute("aria-pressed", "false");
  const v = await box(page, ".ws .viewport");
  await page.mouse.click(v.x + v.width / 2, v.y + 200);
  await expect.poll(() => sheetHeight(page)).toBeLessThan(150);
});

test("todos los modos: hoja colapsada, pestañas y el modo activo a la vista", async ({ page }) => {
  // Si la app se cae o se recarga, que el registro diga por qué.
  page.on("pageerror", (e) => console.log("pageerror", e.stack ?? e.message));
  page.on("console", (m) => m.type() === "error" && console.log("console", m.text().slice(0, 600)));
  page.on("framenavigated", (f) => f === page.mainFrame() && console.log("nav", f.url()));
  await open(page);
  await addRectLayer(page);
  // Aunque la barra de arriba se pase de ancho (fuentes más anchas, medida a destiempo), ningún modo se guarda en «⋯».
  await page.addStyleTag({ content: ".app[data-sheet] header.topbar .brand { min-width: 1200px; }" });
  await page.evaluate(() => (window as any).__studio.useApp.getState().rename("Un nombre de proyecto bastante largo"));
  await expect(page.locator("nav.switcher .ws-more")).toHaveCount(0);
  await page
    .locator("style")
    .last()
    .evaluate((el) => el.remove());
  for (const mode of ["Dibujo", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"]) {
    // Antes de tocar la pestaña, que esté; si no, se deja dicho qué hay en pantalla.
    await expect(page.locator("nav.switcher .ws-tab", { hasText: mode }), mode)
      .toHaveCount(1, { timeout: 15_000 })
      .catch(async (e) => {
        console.log("sin barra de modos:", page.url(), (await page.content()).replace(/<style[\s\S]*?<\/style>/g, "").slice(-3000));
        throw e;
      });
    await switchTo(page, mode);
    await page.waitForTimeout(1200);
    expect(await sheetHeight(page), mode).toBeLessThan(150);
    expect(await page.locator(".bsheet [role=tab]").count(), mode).toBeGreaterThan(0);
    await expect(page.locator("nav.switcher .ws-tab.active"), mode).toBeInViewport({ ratio: 0.99 });
    // La fila de vistazo no deja nada a medias: ningún control cruza el borde de abajo ni el del corte.
    const cut = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>(".ws .sidepanel[data-sheet-active]")!;
      const y = panel.getBoundingClientRect().bottom;
      const half = Array.from(panel.querySelectorAll("button, input, select, li, canvas")).filter((e) => {
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.top < y - 1 && r.bottom > y + 1;
      });
      return { y, half: half.length };
    });
    expect(cut.half, mode).toBe(0);
    expect(cut.y, mode).toBeLessThanOrEqual(H);
    if (mode === "Video") {
      const rows = await page
        .locator(".tl-toolbar > :visible")
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
      expect(Math.max(...rows) - Math.min(...rows), "barra de tiempo en una fila").toBeLessThan(10);
    }
    await shot(page, `modo-${mode.replace(/[ /]+/g, "-")}`);
  }
});

test("en horizontal no hay hoja: paneles a un lado como siempre", async ({ page }) => {
  await page.setViewportSize({ width: 1480, height: 924 });
  await open(page);
  await expect(page.locator(".bsheet")).toHaveCount(0);
  await expect(page.locator(".app")).not.toHaveAttribute("data-sheet", /.*/);
  const [view, side] = await Promise.all([box(page, ".ws .viewport"), box(page, ".ws .sidepanel")]);
  expect(side.x).toBeGreaterThanOrEqual(view.x + view.width);
  await shot(page, "horizontal-control");
});
