import { expect, test } from "@playwright/test";
import { boot, DOC } from "./helpers";

const cube = (invert: boolean) => {
  const rows: string[] = ['TITLE "Invertir"', "LUT_3D_SIZE 2"];
  for (let b = 0; b < 2; b++)
    for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) rows.push([r, g, b].map((v) => (invert ? 1 - v : v)).join(" "));
  return rows.join("\n");
};

test("Video: una LUT .cube cambia el color del clip y sobrevive a guardar y abrir", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "video");
  }, DOC);

  // Imagen roja sólida como medio.
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 36;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ff0000";
    x.fillRect(0, 0, 64, 36);
    return c.toDataURL("image/png").split(",")[1];
  });
  let chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="import"]');
  await (await chooser).setFiles({ name: "rojo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.locator('[data-testid="media-card"]')).toHaveCount(1);
  await page
    .getByTitle("Añadir a la línea de tiempo en el cabezal")
    .click()
    .catch(async () => {
      await page.getByRole("button", { name: "Añadir a la línea de tiempo en el cabezal" }).click();
    });
  const clipId = async () =>
    page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0]?.id);
  await expect.poll(clipId).toBeTruthy();
  await page.evaluate(async () => {
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
    (window as any).__video.useVideo.setState({ selected: [id] });
    (window as any).__video.player.seek(0.5);
  });

  const center = () =>
    page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 400));
      const c = document.querySelector('[data-testid="video-canvas"]') as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(c.width / 2, c.height / 2, 1, 1).data;
      return [d[0], d[1], d[2]];
    });
  await expect.poll(center).toEqual([255, 0, 0]);

  await page.getByRole("button", { name: /^Color$/ }).click();
  chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="lut-import"]');
  await (await chooser).setFiles({ name: "invertir.cube", mimeType: "text/plain", buffer: Buffer.from(cube(true)) });
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.luts)) &&
        Object.keys((await page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.luts)) as object).length,
    )
    .toBe(1);
  await expect.poll(center).toEqual([0, 255, 255]);

  // Guardar y abrir conserva la LUT y su uso.
  const kept = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const { bytes } = await D.writeProjectPackage(doc, {});
    const back = await D.openProject(bytes);
    const c = back.doc.timeline.tracks.flatMap((t: any) => t.clips)[0];
    return { n: Object.keys(back.doc.timeline.luts ?? {}).length, used: c.lut?.amount, same: !!back.doc.timeline.luts[c.lut.id] };
  }, DOC);
  expect(kept).toEqual({ n: 1, used: 1, same: true });

  // Quitar la LUT devuelve el color original.
  await page.getByTestId("lut-select").selectOption("");
  await expect.poll(center).toEqual([255, 0, 0]);

  // Un archivo que no es .cube avisa y no cambia nada.
  chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="lut-import"]');
  await (await chooser).setFiles({ name: "malo.cube", mimeType: "text/plain", buffer: Buffer.from("hola") });
  await expect(page.getByText(/LUT_3D_SIZE/)).toBeVisible();
  expect(errors).toEqual([]);
});
