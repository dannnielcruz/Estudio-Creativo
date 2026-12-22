import { expect, test, type Page } from "@playwright/test";
import { DOC, createFromHome } from "./helpers";

test.use({ viewport: { width: 1480, height: 924 } });

const t = (id: number, x: number, y: number) => ({
  pointerId: id,
  pointerType: "touch",
  clientX: x,
  clientY: y,
  button: 0,
  buttons: 1,
  width: 20,
  height: 20,
});
/** Evento de puntero táctil sintético sobre un elemento (Chromium de escritorio no tiene pantalla táctil). */
const fire = (page: Page, sel: string, type: string, o: Record<string, unknown>) =>
  page.evaluate(
    ([s, ty, init]) => {
      document
        .querySelector(s as string)!
        .dispatchEvent(new PointerEvent(ty as string, { bubbles: true, cancelable: true, isPrimary: true, ...(init as object) }));
    },
    [sel, type, o] as const,
  );
const open = async (page: Page, space: string) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};

test("Tablet: los menús viven en un solo botón y la hoja ejecuta acciones", async ({ page }) => {
  await open(page, "Vector");
  await expect(page.locator(".mode-menus")).toBeHidden();
  await expect(page.locator(".topbar .tb-file").first()).toBeHidden();
  await page.getByTestId("menu-open").click();
  const sheet = page.getByTestId("menu-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("sheet-save")).toBeVisible();
  await expect(sheet.getByTestId("sheet-export-png")).toBeVisible();
  // Secciones del modo (Objeto, Trazado, Alinear…) en la misma hoja; objetivos de toque ≥ 44 px.
  await sheet.getByTestId("sheet-object").click();
  const box = await sheet.getByRole("menuitem").first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId("menu-scrim").click({ position: { x: 20, y: 300 } });
  await expect(sheet).toHaveCount(0);
});

test("Tablet: pulsación larga abre el menú contextual de la selección", async ({ page }) => {
  await open(page, "Vector");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio;
    const l = D.newPathLayer({ x: 200, y: 200, subpaths: D.rectPath(100, 60), fill: "#6d5efc" });
    st.useApp.getState().commit("Trazado", (d: any) => D.addLayer(d, l, null));
    st.useVector.getState().setSel([l.id]);
  }, DOC);
  const n0 = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length);
  const pos = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const v = s.wsUi.vector.view;
    const r = document.querySelector(".viewport")!.getBoundingClientRect();
    return { x: r.left + v.panX + 250 * v.zoom, y: r.top + v.panY + 230 * v.zoom };
  });
  await fire(page, ".viewport", "pointerdown", t(1, pos.x, pos.y));
  await page.waitForTimeout(650);
  await expect(page.getByTestId("touch-ctx")).toBeVisible();
  await fire(page, ".viewport", "pointerup", { ...t(1, pos.x, pos.y), buttons: 0 });
  await expect(page.getByTestId("touch-ctx")).toBeVisible();
  await page.getByTestId("ctx-dup").click();
  await expect(page.getByTestId("touch-ctx")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length)).toBe(n0 + 1);
});

test("Tablet: doble toque envía el doble clic al lienzo (editar)", async ({ page }) => {
  await open(page, "Foto");
  await page.evaluate(() => {
    (window as any).__dbl = 0;
    document.querySelector(".viewport")!.addEventListener("dblclick", () => {
      (window as any).__dbl++;
    });
  });
  for (let i = 0; i < 2; i++) {
    await fire(page, ".viewport", "pointerdown", t(1, 700, 450));
    await fire(page, ".viewport", "pointerup", { ...t(1, 700, 450), buttons: 0 });
  }
  expect(await page.evaluate(() => (window as any).__dbl)).toBeGreaterThanOrEqual(1);
});

test("Tablet: Motion hace zoom con pellizco", async ({ page }) => {
  await open(page, "Motion");
  const z0 = await page.evaluate(() => (window as any).__studio.useMotion.getState().zoom);
  expect(z0).toBe("fit");
  const sel = ".mo-stage";
  await fire(page, sel, "pointerdown", t(1, 600, 400));
  await fire(page, sel, "pointerdown", t(2, 700, 400));
  await fire(page, sel, "pointermove", t(2, 800, 400));
  const z1 = await page.evaluate(() => (window as any).__studio.useMotion.getState().zoom);
  expect(typeof z1).toBe("number");
  await fire(page, sel, "pointerup", { ...t(2, 800, 400), buttons: 0 });
  await fire(page, sel, "pointerup", { ...t(1, 600, 400), buttons: 0 });
});

test("Tablet: la vista previa de Video se amplía con pellizco y se ajusta con doble toque", async ({ page }) => {
  await open(page, "Video");
  const sel = '[data-testid="video-screen"]';
  const box = (await page.locator(sel).boundingBox())!;
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  await fire(page, sel, "pointerdown", t(1, cx - 50, cy));
  await fire(page, sel, "pointerdown", t(2, cx + 50, cy));
  await fire(page, sel, "pointermove", t(2, cx + 150, cy));
  expect(+(await page.locator(sel).getAttribute("data-zoom"))!).toBeGreaterThan(1.5);
  await fire(page, sel, "pointerup", { ...t(2, cx + 150, cy), buttons: 0 });
  await fire(page, sel, "pointerup", { ...t(1, cx - 50, cy), buttons: 0 });
  for (let i = 0; i < 2; i++) {
    await fire(page, sel, "pointerdown", t(3, cx, cy));
    await fire(page, sel, "pointerup", { ...t(3, cx, cy), buttons: 0 });
  }
  await expect(page.locator(sel)).toHaveAttribute("data-zoom", "1.00");
});

test("Tablet: el Inicio se adapta al tacto", async ({ page }) => {
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await expect(page.locator(".hero")).toContainText("un toque");
  const card = await page.locator("button.card").first().boundingBox();
  expect(card!.height).toBeGreaterThanOrEqual(96);
});
