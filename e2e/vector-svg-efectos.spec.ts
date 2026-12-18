import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

/** Dibuja el SVG exportado y el lienzo de la app (sin fondo) y cuenta píxeles de cada color. */
async function compare(page: Page) {
  return page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const R: any = await import(/* @vite-ignore */ "/src/render.ts");
    const doc = (window as any).__studio.useApp.getState().doc;
    const svg: string = D.exportSvg({ ...doc, background: null });
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const mk = () => {
      const c = document.createElement("canvas");
      c.width = doc.width;
      c.height = doc.height;
      return c;
    };
    const a = mk(),
      b = mk();
    a.getContext("2d")!.drawImage(img, 0, 0);
    R.renderLayers(b.getContext("2d")!, doc, { transparent: true });
    const count = (c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      const r = { red: 0, blue: 0, dark: 0, any: 0 };
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 8) r.any++;
        if (d[i + 3] < 250) continue;
        if (d[i] > 215 && d[i + 1] < 40 && d[i + 2] < 40) r.red++;
        if (d[i + 2] > 215 && d[i] < 40 && d[i + 1] < 40) r.blue++;
      }
      return r;
    };
    return { svg, svgPx: count(a), canvasPx: count(b) };
  }, DOC);
}

const near = (a: number, b: number, tol = 0.06) => expect(Math.abs(a - b)).toBeLessThanOrEqual(Math.max(40, b * tol));

test("Vector: el SVG exportado respeta recorte a la capa base, máscara y sombra", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const base = D.newPathLayer({
      x: 100,
      y: 100,
      subpaths: D.ellipsePath(240, 160),
      fill: "#ff0000",
      stroke: null,
      strokeWidth: 0,
      name: "Base",
    });
    const top = D.newPathLayer({
      x: 60,
      y: 60,
      subpaths: D.rectPath(400, 100),
      fill: "#0000ff",
      stroke: null,
      strokeWidth: 0,
      name: "Recortada",
      clip: true,
    });
    s.commit("Capas", (d: any) => D.addLayer(D.addLayer(d, base, null), top, null));
  }, DOC);

  // 1. Recorte: el azul solo queda dentro de la elipse roja (igual que en el lienzo).
  const clipped = await compare(page);
  expect(clipped.svg).toMatch(/clip-path="url\(#cp\d+\)"/);
  near(clipped.svgPx.blue, clipped.canvasPx.blue);
  expect(clipped.svgPx.blue).toBeGreaterThan(1000);
  // Sin recorte habría ~400×100 = 40000 px azules.
  expect(clipped.svgPx.blue).toBeLessThan(30000);

  // 2. Sombra en la base: más píxeles con algo de color que sin ella, igual que en el lienzo.
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const base = s.doc.layers[0];
    s.commit("Sombra", (d: any) =>
      D.updateLayer(d, base.id, { fx: { shadow: { enabled: true, color: "#000000", opacity: 0.8, dx: 30, dy: 30, blur: 10 } } }),
    );
  }, DOC);
  const shadow = await compare(page);
  expect(shadow.svg).toContain("<filter");
  expect(shadow.svgPx.any).toBeGreaterThan(clipped.svgPx.any + 3000);
  near(shadow.svgPx.any, shadow.canvasPx.any, 0.1);

  // 3. Máscara de capa con la mitad izquierda visible.
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 40;
    const x = c.getContext("2d")!;
    x.fillStyle = "#000";
    x.fillRect(0, 0, 20, 40);
    const asset = D.newAsset(c.toDataURL("image/png"), 40, 40);
    s.commit("Máscara", (d: any) => {
      let n = D.addAsset(d, asset);
      n = D.updateLayer(n, n.layers[0].id, {
        fx: undefined,
        mask: { assetId: asset.id, x: 0, y: 0, width: 240, height: 160, outside: 0, enabled: true },
      });
      return D.updateLayer(n, n.layers[1].id, { clip: undefined, visible: false });
    });
  }, DOC);
  const masked = await compare(page);
  expect(masked.svg).toMatch(/<mask id="mk\d+"/);
  expect(masked.svgPx.red).toBeGreaterThan(5000);
  // Solo la mitad izquierda de la elipse (~15 000 px de ~30 000).
  expect(masked.svgPx.red).toBeLessThan(20000);
  expect(errors).toEqual([]);
});
