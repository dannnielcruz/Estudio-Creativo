import { expect, test, type Page } from "@playwright/test";
import { createFromHome, switchTo } from "./helpers";

/** Cada panel se ancla o desancla por separado; desanclado se esconde al trabajar en el lienzo y la elección se recuerda. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const SHOTS = process.env.CAPTURAS;
test.use({ viewport: { width: 1480, height: 924 } });

const open = async (page: Page, space: string, url = "/?tablet=1") => {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};
const center = (page: Page) => page.locator(".ws .ws-body > :not(.sidepanel,.ui-right,.toolbar)").first();
const width = async (page: Page) => (await center(page).boundingBox())!.width;
/** Toca el centro del lienzo: fuera de cualquier panel. */
const tapCanvas = async (page: Page) => {
  const b = (await center(page).boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
};
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => (window as any).__studio.useApp.getState().setTheme(t), theme);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png` });
  }
};

test("Vector: desanclar esconde al tocar el lienzo, la pestaña lo abre y se recuerda al reabrir", async ({ page }) => {
  await open(page, "Vector");
  const panel = page.locator(".ws-vector .sidepanel");
  const pin = page.getByTestId("panel-pin-right");
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeInViewport();
  await page.waitForTimeout(700); // los paneles llegan deslizándose
  // El control va entero y en la cabecera del panel, por encima de las secciones.
  const [pb, sb, first] = await Promise.all([
    pin.boundingBox(),
    panel.boundingBox(),
    panel.locator(".side-section", { hasText: "Capas" }).first().boundingBox(),
  ]);
  expect(pb!.x + pb!.width).toBeLessThanOrEqual(sb!.x + sb!.width);
  expect(await pin.evaluate((b) => b.scrollWidth <= b.clientWidth)).toBe(true);
  expect(pb!.y).toBeLessThan(first!.y);
  const anchored = await width(page);
  await shot(page, "anclar-tablet-anclado");

  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  await expect(panel).toBeInViewport();
  await expect.poll(() => width(page)).toBeGreaterThan(anchored + 200);
  await tapCanvas(page);
  await expect(panel).not.toBeInViewport();
  await shot(page, "anclar-tablet-desanclado");

  await page.getByTestId("panel-restore").click();
  await expect(panel).toBeInViewport({ ratio: 0.9 });
  await shot(page, "anclar-tablet-abierto");

  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await expect(panel).not.toBeInViewport();
  await page.getByTestId("panel-restore").click();
  await page.getByTestId("panel-pin-right").click();
  await tapCanvas(page);
  await expect(panel).toBeInViewport({ ratio: 0.9 });
  await expect.poll(() => width(page)).toBeLessThan(anchored + 2);
});

test("Video: cada lado se ancla por separado en horizontal", async ({ page }) => {
  await open(page, "Video");
  const left = page.locator(".vid-left"),
    right = page.locator(".vid-right");
  await page.getByTestId("panel-pin-left").click();
  await tapCanvas(page);
  await expect(left).not.toBeInViewport();
  await expect(right).toBeInViewport({ ratio: 0.9 });
  await page.getByTestId("panel-restore-left").click();
  await expect(left).toBeInViewport({ ratio: 0.9 });
  await page.getByTestId("panel-pin-left").click();
  await expect(left).toBeInViewport({ ratio: 0.9 });
  await expect(right).toBeInViewport({ ratio: 0.9 });
  // En vertical no hay cajones: los dos lados son pestañas de la hoja inferior (e2e/tablet-vertical.spec.ts).
  await page.setViewportSize({ width: 924, height: 1480 });
  await expect(page.getByTestId("bottom-sheet")).toBeVisible();
  await expect(page.getByTestId("bottom-sheet").getByRole("tab", { name: "Medios" })).toBeVisible();
});

test("Todos los modos: con los dos lados desanclados el lienzo queda libre y cada pestaña abre el suyo", async ({ page }) => {
  await open(page, "Foto");
  await page.evaluate(() => localStorage.setItem("estudio.chrome.v1", JSON.stringify({ unpinned: { left: true, right: true } })));
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Foto");
  for (const space of ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"]) {
    await switchTo(page, space);
    const panels = page.locator(".ws .ws-body > :is(.sidepanel,.ui-right)");
    await expect.poll(() => panels.count(), space).toBeGreaterThan(0);
    for (const p of await panels.all()) await expect(p, space).not.toBeInViewport();
    await page.getByTestId("panel-restore").click();
    await expect(page.locator('[data-testid="panel-pin-right"]:visible').first(), space).toBeInViewport();
    await tapCanvas(page);
  }
});

test.describe("DeX", () => {
  test.use({ userAgent: ANDROID, hasTouch: false, viewport: { width: 1600, height: 900 } });
  test("con ratón también se ancla y desancla", async ({ page }) => {
    await open(page, "Vector", "/");
    await expect(page.locator(".app")).toHaveAttribute("data-dex", "true");
    const panel = page.locator(".ws-vector .sidepanel");
    await page.getByTestId("panel-pin-right").click();
    await tapCanvas(page);
    await expect(panel).not.toBeInViewport();
    await page.getByTestId("panel-restore").click();
    await expect(panel).toBeInViewport({ ratio: 0.9 });
    await shot(page, "anclar-dex-abierto");
  });
});

test("Escritorio: no aparece el control de anclar", async ({ page }) => {
  await open(page, "Vector", "/");
  await expect(page.locator(".ws-vector .sidepanel")).toBeVisible();
  await expect(page.getByTestId("panel-pin-right")).toHaveCount(0);
});
