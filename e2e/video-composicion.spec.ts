import { expect, test, type Page } from "@playwright/test";
import { boot, DOC, pickColor } from "./helpers";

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
/** Color en un punto del cuadro (fracciones 0..1). */
const at = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    async ([fx, fy]) => {
      await new Promise((r) => setTimeout(r, 400));
      const c = document.querySelector('[data-testid="video-canvas"]') as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data;
      return [d[0], d[1], d[2]];
    },
    [fx, fy],
  );
const clip = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0]);

test.describe("Video: recorte, croma, mezcla y marcadores", () => {
  test("recortar la mitad izquierda deja solo el azul a pantalla completa", async ({ page }) => {
    const errors = await setup(page);
    await expect.poll(() => at(page, 0.25, 0.5)).toEqual([255, 0, 0]);
    await page.getByRole("button", { name: /Mezcla, recorte y croma/ }).click();
    const crop = page.locator('[data-slider="crop-l"] input');
    await crop.fill("50");
    await crop.dispatchEvent("pointerup");
    await expect.poll(() => at(page, 0.5, 0.5)).toEqual([0, 0, 255]);
    expect((await clip(page)).crop.l).toBeCloseTo(0.5, 2);
    expect(errors).toEqual([]);
  });

  test("croma quita el rojo y deja intacto el azul; mezcla se guarda en el clip", async ({ page }) => {
    const errors = await setup(page);
    await page.getByRole("button", { name: /Mezcla, recorte y croma/ }).click();
    await page.getByTestId("chroma-on").check();
    await pickColor(page, page.getByTestId("chroma-color"), "#ff0000");
    await expect.poll(() => at(page, 0.25, 0.5)).toEqual([0, 0, 0]); // rojo transparente → fondo negro
    expect(await at(page, 0.75, 0.5)).toEqual([0, 0, 255]);
    await page.getByTestId("clip-blend").selectOption("screen");
    expect((await clip(page)).blend).toBe("screen");
    expect((await clip(page)).chroma.color).toBe("#ff0000");
    expect(errors).toEqual([]);
  });

  test("el marcador se pone y se quita con M y queda en la línea de tiempo", async ({ page }) => {
    const errors = await setup(page);
    await page.evaluate(() => (window as any).__video.player.seek(1.5));
    await page.keyboard.press("m");
    await expect(page.getByTestId("marker")).toHaveCount(1);
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.markers.length)).toBe(1);
    await page.getByTestId("marker-add").click();
    await expect(page.getByTestId("marker")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
