import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { buildExif, embedExif, readExif, tagText, type ExifData } from "../packages/document/src/imaging/exif";

const ascii = (tag: number, s: string) => {
  const data = new TextEncoder().encode(s + "\0");
  return { tag, type: 2, count: data.length, data };
};

/** Un JPEG gris con cámara y ubicación. */
async function photo(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const g = c.getContext("2d")!;
    g.fillStyle = "#404040";
    g.fillRect(0, 0, 800, 600);
    return c.toDataURL("image/jpeg", 0.95).split(",")[1];
  });
  const data: ExifData = {
    little: true,
    ifd0: [ascii(0x010f, "Canon")],
    exif: [ascii(0x9003, "2026:03:09 08:00:00")],
    gps: [ascii(1, "N")],
  };
  return Buffer.from(
    embedExif(new Uint8Array(Buffer.from(b64, "base64")), buildExif(data, { location: true, width: 800, height: 600 }), 800, 600)!,
  );
}

test("Lote: marca de agua, nombre con fecha y datos de cámara sin ubicación", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const buffer = await photo(page);
  const run = async (keepLocation: boolean) => {
    await page.keyboard.press("Control+k");
    await page.keyboard.type("exportar fotos por lotes");
    await page.keyboard.press("Enter");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("batch-pick").click()]);
    await chooser.setFiles([{ name: "boda.jpg", mimeType: "image/jpeg", buffer }]);
    await page.getByTestId("batch-template").fill("{fecha}_{nombre}");
    await page.getByTestId("mark-kind").selectOption("text");
    await page.getByTestId("mark-text").fill("PRUEBA DE MARCA");
    await expect(page.getByTestId("batch-nolocation")).toBeChecked();
    if (keepLocation) await page.getByTestId("batch-nolocation").uncheck();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("photo-dialog-ok").click()]);
    expect(dl.suggestedFilename()).toBe("2026-03-09_boda.jpg");
    return readFileSync((await dl.path())!);
  };

  const clean = await run(false);
  const exif = readExif(new Uint8Array(clean))!;
  expect(tagText(exif.ifd0.find((t) => t.tag === 0x010f))).toBe("Canon");
  expect(exif.gps).toEqual([]);
  // la marca, abajo a la derecha, aclara esa zona y no la de arriba
  const light = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const bright = (y: number, h: number) => g.getImageData(400, y, 400, h).data.filter((v, i) => i % 4 === 0 && v > 130).length;
    return [bright(500, 100), bright(0, 100)];
  }, clean.toString("base64"));
  expect(light[0]).toBeGreaterThan(200);
  expect(light[1]).toBe(0);

  const located = await run(true);
  expect(readExif(new Uint8Array(located))!.gps).toHaveLength(1);
  expect(errors).toEqual([]);
});
