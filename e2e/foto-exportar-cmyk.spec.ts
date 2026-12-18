import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { boot, createFromHome } from "./helpers";

test("Foto: exportar TIFF CMYK genera un TIFF de cuatro canales con el tamaño del documento", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { w: s.doc.width, h: s.doc.height };
  });
  await page.getByRole("button", { name: /Exportar/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-tiff").click()]);
  expect(dl.suggestedFilename()).toMatch(/\.tif$/);
  const buf = readFileSync((await dl.path())!);
  expect(String.fromCharCode(buf[0], buf[1])).toBe("II");
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const ifd = v.getUint32(4, true),
    n = v.getUint16(ifd, true);
  const tags = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12;
    tags.set(
      v.getUint16(o, true),
      v.getUint16(o + 2, true) === 3 && v.getUint32(o + 4, true) === 1 ? v.getUint16(o + 8, true) : v.getUint32(o + 8, true),
    );
  }
  expect(tags.get(256)).toBe(dims.w);
  expect(tags.get(257)).toBe(dims.h);
  expect(tags.get(262)).toBe(5);
  expect(tags.get(277)).toBe(4);
  expect(buf.length).toBe(tags.get(273)! + dims.w * dims.h * 4);
  expect(errors).toEqual([]);
});

test("Foto: exportar PDF CMYK sin perfil es un PDF normal que no declara PDF/X", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.getByRole("button", { name: /Exportar/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-pdf").click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  const s = readFileSync((await dl.path())!).toString("latin1");
  expect(s.startsWith("%PDF-1.6")).toBe(true);
  expect(s).toContain("/ColorSpace /DeviceCMYK");
  expect(s).not.toContain("GTS_PDFX");
  expect(s).not.toContain("PDF/X");
  expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
  expect(errors).toEqual([]);
});

test("Foto: PDF con sangrado y marcas de corte amplía la página y marca el tamaño final", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { w: s.doc.width, h: s.doc.height };
  });
  await page.getByRole("button", { name: /Exportar/ }).click();
  await page.getByTestId("export-pdf-print").click();
  await expect(page.getByTestId("pdf-bleed")).toHaveValue("3");
  await expect(page.getByTestId("pdf-marks")).toBeChecked();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("photo-dialog-ok").click()]);
  const s = readFileSync((await dl.path())!).toString("latin1");
  const bleedPx = Math.round((3 * 300) / 25.4); // 35
  const pt = (px: number) => (px * 72) / 300;
  const num = (n: number) => String(Math.round(n * 1000) / 1000);
  const b = pt(bleedPx),
    S = b + 19;
  const W = pt(dims.w),
    H = pt(dims.h);
  expect(s).toContain(`/MediaBox [0 0 ${num(W + 2 * S)} ${num(H + 2 * S)}]`);
  expect(s).toContain(`/TrimBox [${num(S)} ${num(S)} ${num(S + W)} ${num(S + H)}]`);
  expect(s).toContain(`/BleedBox [${num(S - b)} ${num(S - b)} ${num(S + W + b)} ${num(S + H + b)}]`);
  expect(s).toContain(`/Width ${dims.w + 2 * bleedPx} /Height ${dims.h + 2 * bleedPx}`);
  expect(s).toContain("1 1 1 1 K 0.25 w");
  expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
  expect(errors).toEqual([]);
});
