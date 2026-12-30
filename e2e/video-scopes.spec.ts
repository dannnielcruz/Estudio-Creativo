import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { boot, DOC } from "./helpers";

/** Proyecto de video con una imagen de dos mitades (roja | azul) colocada como clip. */
async function setup(page: Page) {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "video");
  }, DOC);
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 36;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ff0000";
    x.fillRect(0, 0, 32, 36);
    x.fillStyle = "#0000ff";
    x.fillRect(32, 0, 32, 36);
    return c.toDataURL("image/png").split(",")[1];
  });
  const chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="import"]');
  await (await chooser).setFiles({ name: "dos.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.locator('[data-testid="media-card"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Añadir a la línea de tiempo en el cabezal" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0]?.id))
    .toBeTruthy();
  await page.evaluate(() => {
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
    (window as any).__video.useVideo.setState({ selected: [id] });
    (window as any).__video.player.seek(0.5);
  });
  return errors;
}

test("Video: los scopes muestran el cuadro rojo|azul (histograma, vectorscopio y fuera de rango)", async ({ page }) => {
  const errors = await setup(page);
  await page.getByTestId("scopes-toggle").click();
  await expect(page.getByTestId("scopes")).toBeVisible();
  await expect(page.getByTestId("scope-stats")).toContainText("Luma");
  // el vectorscopio tiene píxeles encendidos (no está vacío) y la forma de onda también
  const lit = (id: string) =>
    page.evaluate((id) => {
      const c = document.querySelector(`[data-testid="${id}"]`) as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    }, id);
  await expect.poll(() => lit("scope-vec")).toBeGreaterThan(0);
  expect(await lit("scope-wave")).toBeGreaterThan(0);
  expect(await lit("scope-parade")).toBeGreaterThan(0);
  await page.getByTestId("scopes-toggle").click();
  await expect(page.getByTestId("scopes")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Video: las curvas y la graduación del clip cambian el color", async ({ page }) => {
  const errors = await setup(page);
  await page
    .getByRole("button", { name: /^Color/ })
    .first()
    .click();
  await page.getByTestId("clip-wheels").locator("summary").click();
  const sat = page.getByTestId("clip-wheels").getByRole("slider", { name: "Sombras: intensidad" });
  await sat.fill("60");
  await sat.press("ArrowRight");
  const adj = () =>
    page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].adjustments);
  expect((await adj()).toneShadowSat).toBeGreaterThan(50);
  await page.getByTestId("clip-curves").locator("summary").click();
  await expect(page.getByTestId("clip-curves").locator("svg").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("Video: las ruedas de color tiñen el clip, se restablecen y sirven en Revelado", async ({ page }) => {
  const errors = await setup(page);
  await page
    .getByRole("button", { name: /^Color/ })
    .first()
    .click();
  await page.getByTestId("clip-primary").locator("summary").click();
  // La sección se abre con animación: medir antes de que termine daría una posición vieja.
  await page.waitForTimeout(600);
  const adj = () =>
    page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].adjustments);
  // Arrastrar la rueda global hacia la derecha (rojo).
  const disk = page.getByTestId("wheel-offset");
  await disk.scrollIntoViewIfNeeded();
  const b = (await disk.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.9, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  expect((await adj()).wheels.offset.x).toBeGreaterThan(0.6);
  await page.getByTestId("wheel-light-gain").fill("40");
  await page.getByTestId("wheel-light-gain").press("ArrowRight");
  expect((await adj()).wheels.gain.l).toBeGreaterThan(30);
  await page.getByTestId("wheel-reset-offset").click();
  expect((await adj()).wheels.offset).toBeUndefined();
  // Un solo paso de deshacer lo devuelve.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await adj()).wheels.offset.x).toBeGreaterThan(0.6);
  await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("revelado"));
  await page.getByRole("button", { name: /Ruedas de color/ }).click();
  await expect(page.getByTestId("color-wheels")).toBeVisible();
  expect(errors).toEqual([]);
});

test("Video: se exporta como GIF animado del tamaño elegido", async ({ page }) => {
  const errors = await setup(page);
  await page.getByTestId("export").click();
  await page.getByTestId("export-type-gif").click();
  await page.getByTestId("export-gif-fps").selectOption("10");
  const dl = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByTestId("export-start").click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/\.gif$/);
  const path = test.info().outputPath("salida.gif");
  await file.saveAs(path);
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 6).toString("latin1")).toBe("GIF89a");
  // 480p sobre un proyecto 16:9
  expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([854, 480]);
  await expect(page.getByTestId("export-done")).toContainText("GIF exportado");
  expect(errors).toEqual([]);
});

test("Video: marcar entrada y salida exporta solo ese tramo", async ({ page }) => {
  const errors = await setup(page);
  const seek = (t: number) => page.evaluate((t) => (window as any).__video.player.seek(t), t);
  await seek(1);
  await page.keyboard.press("i");
  await seek(2);
  await page.keyboard.press("o");
  await expect(page.getByTestId("range-band")).toBeVisible();
  await page.getByTestId("export").click();
  await expect(page.getByTestId("export-range")).toBeChecked();
  await page.getByTestId("export-type-gif").click();
  await page.getByTestId("export-gif-fps").selectOption("10");
  const dl = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByTestId("export-start").click();
  const path = test.info().outputPath("tramo.gif");
  await (await dl).saveAs(path);
  // Un segundo a 10 fps: diez cuadros (cada uno empieza con su bloque de control gráfico).
  const hex = readFileSync(path).toString("hex");
  expect(hex.split("21f904").length - 1).toBe(10);
  await page.getByRole("button", { name: "Cerrar" }).click();
  await page.keyboard.press("Alt+x");
  await expect(page.getByTestId("range-band")).toHaveCount(0);
  expect(errors).toEqual([]);
});
