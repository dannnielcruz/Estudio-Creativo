import path from "node:path";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const DNG = path.join(process.cwd(), "e2e", "fixtures", "prueba.dng");

async function openRaw(page: Page, file = DNG) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await chooser.setFiles(file);
  await page.getByTestId("raw-open").click();
  await expect(page.getByTestId("reveal-after")).toBeVisible({ timeout: 30_000 });
  return errors;
}

/** Profundidad del PNG de la foto abierta y color de su esquina ya revelada. */
const state = (page: Page) =>
  page.evaluate(() => {
    const doc = (window as any).__studio.useApp.getState().doc;
    const layer = doc.layers.find((l: any) => l.kind === "raster");
    const head = atob(doc.assets[layer.assetId].src.split(",")[1].slice(0, 36));
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="reveal-after"]')!;
    const g = document.createElement("canvas").getContext("2d")!;
    g.drawImage(c, 0, 0, 1, 1, 0, 0, 1, 1);
    return { bits: head.charCodeAt(24), pixel: Array.from(g.getImageData(0, 0, 1, 1).data) };
  });

test("RAW en 16 bits: se revela, se exporta a TIFF y se conserva al guardar y abrir", async ({ page }) => {
  const errors = await openRaw(page);
  await expect(page.getByTestId("reveal-deep-export")).toBeVisible();
  expect((await state(page)).bits).toBe(16);
  const before = (await state(page)).pixel;

  const darker = page
    .getByTestId("slider-exposure")
    .or(page.getByRole("slider", { name: /Exposición/ }))
    .first();
  await darker.fill("-1");
  await expect.poll(async () => (await state(page)).pixel[0]).toBeLessThan(before[0] - 10);

  await page.getByTestId("reveal-deep-export").click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("photo-dialog-ok").click()]);
  expect(dl.suggestedFilename()).toContain("16bits.tif");
  const tif = readFileSync((await dl.path())!);
  expect(tif.subarray(0, 4)).toEqual(Buffer.from([0x49, 0x49, 42, 0]));
  expect(tif.length).toBeGreaterThan(96 * 64 * 6);

  // Guardar y abrir de nuevo: sigue siendo de 16 bits.
  const bits = await page.evaluate(async () => {
    const st = (window as any).__studio.useApp.getState();
    const project: any = await import("/src/project.ts");
    const built = await project.buildProjectFile(st.doc);
    await st.openProjectBytes(new Uint8Array(await built.blob.arrayBuffer()));
    const doc = (window as any).__studio.useApp.getState().doc;
    const layer = doc.layers.find((l: any) => l.kind === "raster");
    return atob(doc.assets[layer.assetId].src.split(",")[1].slice(0, 36)).charCodeAt(24);
  });
  expect(bits).toBe(16);
  expect(errors).toEqual([]);
});
