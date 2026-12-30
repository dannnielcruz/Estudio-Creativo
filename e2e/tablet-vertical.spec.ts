import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, createFromHome, switchTo } from "./helpers";
import { installTauriMock } from "./tauri-mock";

/* Tablet en vertical: el lienzo es lo principal, los paneles se ajustan y nada queda encimado. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const SHOTS = process.env.CAPTURAS;
test.use({ viewport: { width: 924, height: 1452 }, hasTouch: true, userAgent: ANDROID });

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const open = async (page: Page, space = "Foto") => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};

test("Foto: el lienzo domina y las acciones van fuera de él, sin encimarse", async ({ page }) => {
  await open(page);
  await addRectLayer(page);
  await page.waitForTimeout(900);
  const [top, view, side, status, ctx, mod, fab] = await Promise.all(
    ["header.topbar", ".ws .viewport", ".ws .sidepanel", ".ws .statusbar", ".context-bar", ".mod-bar", ".fab"].map((s) => box(page, s)),
  );
  expect(top.height).toBeLessThanOrEqual(130);
  expect(view.height).toBeGreaterThan(1452 * 0.45);
  expect(side.height).toBeLessThan(1452 * 0.27);
  for (const b of [ctx, mod, fab]) {
    expect(b.y).toBeGreaterThanOrEqual(status.y + status.height);
    expect(b.y + b.height).toBeLessThanOrEqual(side.y);
  }
  expect(mod.x + mod.width).toBeLessThanOrEqual(ctx.x);
  expect(ctx.x + ctx.width).toBeLessThanOrEqual(fab.x);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/vertical-foto.png` });
});

test("los paneles cambian de alto arrastrando el asa, se pliegan al tocarla y se recuerda", async ({ page }) => {
  await open(page);
  const panel = page.locator(".ws .sidepanel").first();
  const view = () => box(page, ".ws .viewport").then((b) => b.height);
  await page.waitForTimeout(900);
  const [h0, v0] = [(await panel.boundingBox())!.height, await view()];
  const grip = page.getByTestId("dock-grip");
  const g = (await grip.boundingBox())!;
  const [x, y] = [g.x + g.width / 2, g.y + g.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 200, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(h0 + 180);

  await grip.click();
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeLessThan(60);
  await expect.poll(view).toBeGreaterThan(v0 + 250);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/vertical-plegado.png` });

  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("estudio.chrome.v1")!).dockH)).toBe(56);
  await createFromHome(page, "Foto");
  await grip.click();
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(300);
});

test("Estilos de capa: cada control en su renglón", async ({ page }) => {
  await open(page);
  await addRectLayer(page);
  await page.locator(".side-toggle", { hasText: "Estilos de capa" }).click();
  await page.getByTestId("fx-shadow").check();
  const rows = page.locator(".fx-group").first().locator(":scope > *");
  await expect(rows.nth(5)).toBeVisible();
  const boxes = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
  if (SHOTS) {
    await page.locator(".fx-group").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/vertical-estilos.png` });
  }
});

test("los nueve modos caben en una fila", async ({ page }) => {
  await open(page);
  await switchTo(page, "Vector");
  const tabs = await page.locator("nav.switcher .ws-tab").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tabs).toHaveLength(9);
  expect(new Set(tabs).size).toBe(1);
});

test("app instalada: las acciones de arriba caben en una sola fila, también con Nube", async ({ page }) => {
  await installTauriMock(page, []);
  await open(page);
  await page.waitForTimeout(900);
  const tops = await page
    .locator(".topbar-right button:visible")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/vertical-app.png` });
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(10);
  expect((await box(page, "header.topbar")).height).toBeLessThanOrEqual(130);
});
