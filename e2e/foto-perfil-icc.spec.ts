import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { boot, createFromHome } from "./helpers";
import { syntheticCmykIcc } from "./synthetic-icc";

test("Foto: un perfil ICC CMYK cargado se usa en la lectura, la prueba y el TIFF", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 100, y: 100, width: 200, height: 200 });
    s.setColors({ fg: "#ff0000" });
    return { w: s.doc.width, h: s.doc.height };
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const sx = r.x + (r.w * 200) / dims.w,
    sy = r.y + (r.h * 200) / dims.h;
  await page.mouse.click(sx, sy);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setTool("move");
  });
  await page.mouse.move(sx, sy);
  await expect(page.getByTestId("cmyk-readout")).toHaveText("C 0 M 100 Y 100 K 0"); // aproximación sin perfil

  // Se carga el perfil desde el menú Editar.
  const icc = Buffer.from(syntheticCmykIcc());
  await page.getByTestId("edit-menu").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("edit-icc-load").click()]);
  await chooser.setFiles({ name: "sintetico.icc", mimeType: "application/vnd.iccprofile", buffer: icc });
  await expect(page.getByText(/Perfil CMYK cargado: Estudio prueba CMYK/)).toBeVisible();

  // La lectura ahora sale del perfil (y ya no es la aproximación).
  await page.mouse.move(sx + 1, sy + 1);
  await page.mouse.move(sx, sy);
  await expect(page.getByTestId("cmyk-readout")).toHaveText(/^C \d+ M \d+ Y \d+ K \d+$/);
  await expect(page.getByTestId("cmyk-readout")).not.toHaveText("C 0 M 100 Y 100 K 0");

  // La prueba de color usa el perfil: el rojo queda rojo pero apagado.
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-proof").click();
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 200)))));
  const proofed = await page.evaluate(
    () =>
      Array.from(
        (document.querySelector('[data-testid="proof-canvas"]') as HTMLCanvasElement).getContext("2d")!.getImageData(200, 200, 1, 1).data,
      ) as number[],
  );
  expect(proofed[0]).toBeGreaterThan(120);
  expect(proofed[0]).toBeGreaterThan(proofed[1] + 40);

  // El TIFF incrusta el perfil (etiqueta 34675) con los mismos bytes.
  await page.getByRole("button", { name: /Exportar/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-tiff").click()]);
  const buf = readFileSync((await dl.path())!);
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const ifd = v.getUint32(4, true),
    n = v.getUint16(ifd, true);
  let iccOff = 0,
    iccLen = 0;
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12;
    if (v.getUint16(o, true) === 34675) {
      iccLen = v.getUint32(o + 4, true);
      iccOff = v.getUint32(o + 8, true);
    }
  }
  expect(iccLen).toBe(icc.length);
  expect(Buffer.compare(buf.subarray(iccOff, iccOff + iccLen), icc)).toBe(0);

  // El PDF con perfil es PDF/X-4: intención de salida con el mismo perfil incrustado.
  await page.getByRole("button", { name: /Exportar/ }).click();
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-pdf").click()]);
  const pdf = readFileSync((await dl2.path())!);
  const txt = pdf.toString("latin1");
  expect(txt).toContain("/S /GTS_PDFX");
  expect(txt).toContain("<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>");
  expect(txt).toContain("/ColorSpace [/ICCBased 7 0 R]");
  expect(txt).toContain("Estudio prueba CMYK");
  const at = txt.indexOf("7 0 obj");
  const len = Number(/\/Length (\d+)/.exec(txt.slice(at, at + 200))![1]);
  const st = txt.indexOf("stream\n", at) + 7;
  expect(Buffer.compare(inflateSync(pdf.subarray(st, st + len)), icc)).toBe(0);
  expect(errors).toEqual([]);
});
