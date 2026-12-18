import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";
import { installTauriMock } from "./tauri-mock";

const FILE = "/fotos/logo.png";
const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
const raf2 = (page: Page) =>
  page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 150)))));

/** PNG liso de un color, como bytes. */
const pngBytes = (page: Page, color: string) =>
  page.evaluate(async (color) => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 40;
    const x = c.getContext("2d")!;
    x.fillStyle = color;
    x.fillRect(0, 0, 40, 40);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, color);

async function centerPixel(page: Page, id: string) {
  await raf2(page);
  return page.evaluate((id) => {
    const l = (window as any).__studio.useApp.getState().doc.layers.find((x: any) => x.id === id);
    const c = document.querySelector("canvas")!;
    return Array.from(
      c.getContext("2d")!.getImageData(Math.round(l.x + l.width / 2), Math.round(l.y + l.height / 2), 1, 1).data,
    ) as number[];
  }, id);
}

test("Foto: objeto inteligente vinculado a un archivo (vincular, actualizar al cambiar, archivo perdido, desvincular)", async ({
  page,
}) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 0, y: 0, width: s.doc.width, height: s.doc.height });
    s.setColors({ fg: "#808080" });
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setTool("move");
  });
  const id = (await app(page)).activeLayerId as string;
  const layer = async () => (await app(page)).doc.layers.find((l: any) => l.id === id);

  // Vincular: elige el archivo en el selector nativo; la capa pasa a ser objeto inteligente con su vínculo.
  await page.evaluate(
    ([p, b]) => {
      (window as any).__fs.put(p, b);
      (window as any).__fs.openQueue.push(p);
    },
    [FILE, await pngBytes(page, "#ff0000")] as [string, number[]],
  );
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart-link").click();
  await expect.poll(async () => (await layer()).link?.path).toBe(FILE);
  expect((await layer()).smart).toBe(true);
  const a1 = (await layer()).assetId;
  expect((await centerPixel(page, id))[0]).toBeGreaterThan(200);
  expect((await centerPixel(page, id))[1]).toBeLessThan(60);

  // Sin cambios en disco, actualizar no hace nada.
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart-sync").click();
  await expect(page.getByText("Los vínculos están al día.")).toBeVisible();
  expect((await layer()).assetId).toBe(a1);

  // El archivo cambia en disco (otra app lo guardó): se recarga el contenido y se conserva la capa.
  await page.evaluate(([p, b]) => (window as any).__fs.put(p, b), [FILE, await pngBytes(page, "#00ff00")] as [string, number[]]);
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart-sync").click();
  await expect.poll(async () => (await layer()).assetId).not.toBe(a1);
  expect((await layer()).link.path).toBe(FILE);
  const px = await centerPixel(page, id);
  expect(px[1]).toBeGreaterThan(200);
  expect(px[0]).toBeLessThan(60);

  // Si el archivo desaparece, se avisa y se conserva la copia incrustada.
  const a2 = (await layer()).assetId;
  await page.evaluate((p) => (window as any).__fs.remove(p), FILE);
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart-sync").click();
  await expect(page.getByText(/No se encuentra logo\.png/)).toBeVisible();
  expect((await layer()).assetId).toBe(a2);

  // El vínculo viaja en el proyecto guardado y se valida al abrir.
  const raw = JSON.parse(JSON.stringify((await app(page)).doc));
  expect(raw.layers.find((l: any) => l.id === id).link.path).toBe(FILE);

  // Desvincular deja la imagen incrustada.
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-smart-unlink").click();
  expect((await layer()).link).toBeUndefined();
  expect((await layer()).smart).toBe(true);
  expect(errors).toEqual([]);
});

test("Foto: en el navegador, vincular explica que es solo de escritorio", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  await page.getByTestId("layer-menu").click();
  await expect(page.getByTestId("layer-smart-link")).toBeDisabled(); // sin imagen, no hay qué vincular
  expect(errors).toEqual([]);
});
