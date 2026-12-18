import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const rectOf = () => {
  const b = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** Píxel del bitmap de la capa activa (fracciones 0..1). */
const px = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      return bmp
        ? (Array.from(bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data) as number[])
        : [-1, -1, -1, -1];
    },
    [fx, fy],
  );
/** Color visible en el lienzo principal. */
const seen = async (page: Page, fx: number, fy: number) => {
  await frames(page);
  await page.waitForTimeout(40);
  return page.evaluate(
    ([fx, fy]) => {
      const c = document.querySelector("canvas")!;
      return Array.from(c.getContext("2d")!.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data) as number[];
    },
    [fx, fy],
  );
};
async function click(page: Page, fx: number, fy: number) {
  const r = await page.evaluate(rectOf);
  await page.mouse.click(r.x + r.w * fx, r.y + r.h * fy);
}
const filter = async (page: Page, id: string) => {
  await page.getByTestId("filter-menu").click();
  await page.getByTestId("filter-" + id).click();
};

/** Mitad izquierda roja, mitad derecha azul, en una capa de pintura. */
async function twoColors(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 0, y: 0, width: s.doc.width / 2, height: s.doc.height });
    s.setColors({ fg: "#ff0000" });
  });
  await click(page, 0.25, 0.5);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection({ x: s.doc.width / 2, y: 0, width: s.doc.width / 2, height: s.doc.height });
    s.setColors({ fg: "#0000ff" });
  });
  await click(page, 0.75, 0.5);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  return errors;
}

test.describe("Foto: filtros y rasterizar", () => {
  test("desenfoque con vista previa, aplicar y deshacer", async ({ page }) => {
    const errors = await twoColors(page);
    const edge0 = await px(page, 0.5 - 0.02, 0.5);
    expect(edge0).toEqual([255, 0, 0, 255]);
    await filter(page, "blur");
    await expect(page.getByTestId("filter-dialog")).toBeVisible();
    await page.getByTestId("flt-radius").fill("40");
    // La vista previa se ve en el lienzo sin tocar todavía el documento
    await expect.poll(async () => (await seen(page, 0.48, 0.5))[2]).toBeGreaterThan(20);
    expect(await px(page, 0.48, 0.5)).toEqual([255, 0, 0, 255]);
    await page.getByTestId("filter-ok").click();
    await expect(page.getByTestId("filter-dialog")).toBeHidden();
    const mixed = await px(page, 0.48, 0.5);
    expect(mixed[0]).toBeGreaterThan(40);
    expect(mixed[2]).toBeGreaterThan(20); // rojo y azul mezclados
    expect((await px(page, 0.02, 0.5))[0]).toBeGreaterThan(200); // lejos del borde sigue rojo
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await px(page, 0.48, 0.5)).toEqual([255, 0, 0, 255]);
    expect(errors).toEqual([]);
  });

  test("cancelar no cambia nada y el filtro respeta la selección", async ({ page }) => {
    const errors = await twoColors(page);
    await filter(page, "invert");
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(await px(page, 0.25, 0.5)).toEqual([255, 0, 0, 255]);
    expect(await seen(page, 0.25, 0.5)).toEqual([255, 0, 0, 255]);

    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setSelection({ x: 0, y: 0, width: s.doc.width / 2, height: s.doc.height });
    });
    await filter(page, "invert");
    await page.getByTestId("filter-ok").click();
    expect(await px(page, 0.25, 0.5)).toEqual([0, 255, 255, 255]); // invertido dentro
    expect(await px(page, 0.75, 0.5)).toEqual([0, 0, 255, 255]); // intacto fuera
    expect(errors).toEqual([]);
  });

  test("selección con forma: el filtro se recorta con la máscara", async ({ page }) => {
    const errors = await twoColors(page);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ marqueeShape: "ellipse" }));
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("marquee"));
    const r = await page.evaluate(rectOf);
    await page.mouse.move(r.x + r.w * 0.1, r.y + r.h * 0.1);
    await page.mouse.down();
    await page.mouse.move(r.x + r.w * 0.9, r.y + r.h * 0.9, { steps: 4 });
    await page.mouse.up();
    await filter(page, "grayscale");
    await page.getByTestId("filter-ok").click();
    const inside = await px(page, 0.3, 0.5),
      corner = await px(page, 0.12, 0.12);
    expect(inside[0]).toBe(inside[1]); // gris dentro de la elipse
    expect(corner).toEqual([255, 0, 0, 255]); // la esquina de la caja queda sin filtrar
    expect(errors).toEqual([]);
  });

  test("rasterizar texto lo convierte en capa de pintura y habilita los filtros", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const s = (window as any).__studio.useApp.getState();
      const l = D.newTextLayer({ x: 100, y: 100, text: "Hola", fontSize: 200, color: "#ff0000" });
      s.commit("Texto", (d: any) => D.addLayer(d, l, null));
      (window as any).__studio.useApp.setState({ activeLayerId: l.id });
    }, DOC);
    await filter(page, "blur");
    expect(await app(page).then((s) => s.doc.layers[0].kind)).toBe("text"); // no se abre el diálogo: hay que rasterizar
    await expect(page.getByTestId("filter-dialog")).toBeHidden();
    const before = await app(page).then((s) => s.doc.layers[0].id);
    const ink = async () => {
      await frames(page);
      await page.waitForTimeout(40);
      return page.evaluate(() => {
        const c = document.querySelector("canvas")!;
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 1] < 200) n++;
        return n;
      });
    };
    const inkBefore = await ink();
    expect(inkBefore).toBeGreaterThan(1000);
    await page.getByTestId("layer-menu").click();
    await page.getByTestId("layer-rasterize").click();
    const st = await app(page);
    expect(st.doc.layers[0].kind).toBe("raster");
    expect(st.doc.layers[0].id).toBe(before);
    const inkAfter = await ink();
    expect(Math.abs(inkAfter - inkBefore) / inkBefore).toBeLessThan(0.02); // el texto se ve igual
    await filter(page, "blur");
    await page.getByTestId("filter-ok").click();
    expect(errors).toEqual([]);
  });
});

test.describe("Foto: filtros adicionales", () => {
  test("detectar bordes deja línea clara en el borde rojo/azul y negro lejos", async ({ page }) => {
    const errors = await twoColors(page);
    await filter(page, "edges");
    await expect(page.getByTestId("filter-dialog")).toBeVisible();
    await page.getByTestId("filter-ok").click();
    const far = await px(page, 0.1, 0.5);
    const edge = await px(page, 0.5, 0.5);
    expect(far[0]).toBeLessThan(10);
    expect(edge[0]).toBeGreaterThan(60);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await px(page, 0.1, 0.5)).toEqual([255, 0, 0, 255]);
    expect(errors).toEqual([]);
  });

  test("viñeta oscurece la esquina de la capa", async ({ page }) => {
    const errors = await twoColors(page);
    await filter(page, "vignette");
    await page.getByTestId("filter-ok").click();
    const corner = await px(page, 0.01, 0.01);
    expect(corner[0]).toBeLessThan(120);
    expect(errors).toEqual([]);
  });
});
