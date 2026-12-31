import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";
const EQUIPOS = [
  { nombre: "tablet horizontal", url: "/?tablet=1", viewport: { width: 1280, height: 800 }, hasTouch: true },
  { nombre: "tablet vertical", url: "/?tablet=1", viewport: { width: 800, height: 1280 }, hasTouch: true },
  { nombre: "DeX", url: "/", viewport: { width: 1280, height: 720 }, hasTouch: false },
];

/** Muchas capas: la última queda elegida y el panel tiene que desplazarse para mostrarla. */
const manyLayers = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    for (let i = 0; i < 16; i++) {
      const l = D.newShapeLayer({ x: i * 10, y: i * 10, shape: "rect" });
      st.commit("Forma", (d: any) => D.addLayer(d, l, null));
    }
  }, DOC);

/** «Anclado» entero y sin nada encima. */
const pinVisible = (page: Page) =>
  page.evaluate(() => {
    // En vertical el control vive en la cabecera de la hoja inferior.
    const pin = document.querySelector('[data-testid="sheet-pin"], [data-testid="panel-pin-right"]')!;
    const r = pin.getBoundingClientRect();
    const box = pin.closest(".bsheet, .sidepanel")!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && pin.contains(hit);
  });

/** Herramientas a medias en la lista, o tapadas por «⋯». */
const badTools = (page: Page) =>
  page.evaluate(() => {
    const list = document.querySelector(".ws .toolbar .tool-scroll")!.getBoundingClientRect();
    const more = document.querySelector('[data-testid="tools-more"]')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(".ws .toolbar .tool-scroll > .tool")]
      .filter((t) => {
        const r = t.getBoundingClientRect();
        const outside = r.top >= list.bottom - 1 || r.bottom <= list.top + 1;
        const inside = r.top >= list.top - 1 && r.bottom <= list.bottom + 1;
        const covered = !outside && r.bottom > more.top + 1 && r.top < more.bottom - 1;
        return (!outside && !inside) || covered;
      })
      .map((t) => t.dataset.tool);
  });

for (const e of EQUIPOS)
  for (const modo of ["Foto", "Vector"])
    test(`pulido: ${modo} en ${e.nombre}, «Anclado» visible y «⋯» sin tapar herramientas`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: e.viewport, hasTouch: e.hasTouch, userAgent: ANDROID });
      const page = await ctx.newPage();
      await boot(page);
      if (e.url !== "/") {
        await page.goto(e.url);
        await page.waitForFunction(() => !!(window as any).__studio);
      }
      await createFromHome(page, modo);
      await page.waitForTimeout(500);
      expect(await badTools(page)).toEqual([]);
      await manyLayers(page);
      await page.waitForTimeout(400);
      expect(await pinVisible(page)).toBe(true);
      await ctx.close();
    });

/** Botones de un segmentado que se salen de su texto o se tocan entre sí (deben quedar separados `gap` px). */
const crowded = (page: Page, paint: string, gap: number) =>
  page.evaluate(
    ([paint, gap]) => {
      const bs = [...document.querySelector(`.paint[data-paint="${paint}"] .seg`)!.querySelectorAll("button")];
      const bad = bs.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent);
      const rs = bs.map((b) => b.getBoundingClientRect());
      const g = gap as number;
      rs.forEach((a, i) =>
        rs.slice(i + 1).forEach((b) => {
          if (!(a.right + g <= b.left || b.right + g <= a.left || a.bottom + g <= b.top || b.bottom + g <= a.top))
            bad.push(`${bs[i]!.textContent} toca`);
        }),
      );
      return { n: bs.length, bad };
    },
    [paint, gap] as const,
  );

test("pulido: las cinco opciones de Relleno en Vector tienen aire", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Vector");
  await expect(page.locator('.paint[data-paint="Relleno"] .seg').first()).toBeVisible();
  expect(await crowded(page, "Relleno", 3)).toEqual({ n: 5, bad: [] });
});

test("pulido: en tablet ni Relleno ni Borde se amontonan", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, userAgent: ANDROID });
  const page = await ctx.newPage();
  await boot(page);
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, "Vector");
  await expect(page.locator('.paint[data-paint="Borde"] .seg').first()).toBeAttached();
  expect(await crowded(page, "Relleno", 3)).toEqual({ n: 5, bad: [] });
  expect(await crowded(page, "Borde", 3)).toEqual({ n: 4, bad: [] });
  await ctx.close();
});
