import { expect, test, type Page } from "@playwright/test";
import { copyFileSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { DOC, boot, createFromHome, pickColor } from "./helpers";
import { syntheticCmykIcc } from "./synthetic-icc";

/** El PDF con los flujos descomprimidos al final. */
const pdfText = (b: Buffer) => {
  let out = b.toString("latin1");
  for (let at = 0; (at = out.indexOf("stream\n", at)) >= 0 && at < b.length; at += 7) {
    try {
      out += inflateSync(b.subarray(at + 7, out.indexOf("\nendstream", at))).toString("latin1");
    } catch {
      /* sin comprimir */
    }
  }
  return out;
};

const ui = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

async function openFg(page: Page) {
  await page.getByTestId("swatch-fg").click();
  await page.getByTestId("color-window").getByRole("button", { name: "CMYK", exact: true }).click();
  return page.getByTestId("color-inks");
}

async function exportPdf(page: Page) {
  await page.getByRole("button", { name: /Exportar/ }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-pdf").click()]);
  const path = (await dl.path())!;
  if (process.env.PDF_OUT) copyFileSync(path, process.env.PDF_OUT);
  return readFileSync(path);
}

for (const withProfile of [false, true]) {
  test(`documento CMYK ${withProfile ? "con" : "sin"} perfil: los valores exactos, el negro puro y la tinta plana llegan al PDF`, async ({
    page,
  }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.getByTestId("edit-menu").click();
    await page.getByTestId("edit-colormode").click();
    await expect(page.getByTestId("cmyk-badge")).toBeVisible();
    if (withProfile) {
      await page.getByTestId("edit-menu").click();
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("edit-icc-load").click()]);
      await chooser.setFiles({ name: "sintetico.icc", mimeType: "application/vnd.iccprofile", buffer: Buffer.from(syntheticCmykIcc()) });
      await page.waitForTimeout(300);
    }

    // como lo haría una persona: escribir C M Y K en el selector
    let inks = await openFg(page);
    await inks.getByLabel("C", { exact: true }).fill("100");
    await inks.getByLabel("M", { exact: true }).fill("35");
    await inks.getByLabel("Y", { exact: true }).fill("0");
    await inks.getByLabel("K", { exact: true }).fill("10");
    await inks.getByLabel("K", { exact: true }).press("Enter");
    await expect.poll(async () => Object.values((await ui(page)).doc.print?.inks ?? {})).toContainEqual({ c: 100, m: 35, y: 0, k: 10 });
    const blue: string = await page.evaluate(() => (window as any).__studio.useApp.getState().fg);
    // y una tinta plana
    inks = page.getByTestId("color-inks");
    await inks.getByLabel("M", { exact: true }).fill("90");
    await inks.getByLabel("C", { exact: true }).fill("0");
    await inks.getByLabel("M", { exact: true }).press("Enter");
    inks = page.getByTestId("color-inks");
    await inks.getByTestId("spot-name").fill("Rojo Casa");
    await inks.getByTestId("spot-add").click();
    const red: string = await page.evaluate(() => (window as any).__studio.useApp.getState().fg);
    expect(red).not.toBe(blue);
    await page.getByTestId("color-close").click();

    await page.evaluate(
      async ([DOC, blue, red]) => {
        const D: any = await import(/* @vite-ignore */ DOC);
        const s = (window as any).__studio.useApp.getState();
        const add = (l: any) => s.commit("Forma", (d: any) => D.addLayer(d, l, null));
        add({
          ...D.newShapeLayer({ x: 80, y: 80, shape: "rect" }),
          width: 300,
          height: 200,
          fill: blue,
          stroke: "#000000",
          strokeWidth: 8,
        });
        add({ ...D.newShapeLayer({ x: 500, y: 80, shape: "ellipse" }), width: 300, height: 200, fill: red, stroke: null });
        add({ ...D.newTextLayer({ x: 80, y: 420 }), text: "Texto en negro", fontSize: 90, color: "#0f0f0f" });
      },
      [DOC, blue, red],
    );

    const pdf = pdfText(await exportPdf(page));
    expect(pdf).toContain("1 0.35 0 0.1 k");
    expect(pdf).toContain("0 0 0 1 K");
    expect(pdf).toContain("/Separation /Rojo#20Casa /DeviceCMYK");
    expect(pdf).not.toContain("DeviceRGB");
    expect(pdf).toContain("/TrimBox");
    expect(pdf.includes("PDF/X-4")).toBe(withProfile);
    expect(errors).toEqual([]);
  });
}

test("un documento RGB sigue exportando como antes y no guarda tintas", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await pickColor(page, page.getByTestId("swatch-fg"), "#3366ff");
  const pdf = (await exportPdf(page)).toString("latin1");
  expect(pdf).toContain("/Subtype /Image");
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.print)).toBeUndefined();
  expect(errors).toEqual([]);
});

test("documento CMYK: PDF con sangrado y marcas, con una capa de ajuste debajo aplanada y el texto de encima vectorial", async ({
  page,
}) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-colormode").click();
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const add = (l: any) => s.commit("Capa", (d: any) => D.addLayer(d, l, null));
    add({ ...D.newShapeLayer({ x: 0, y: 0, shape: "rect" }), width: s.doc.width, height: 300, fill: "#3366aa", stroke: null });
    const adj = D.newRasterLayer(s.doc, "Ajuste");
    add({ ...adj, adjustsBelow: true, adjustments: D.setAdjustment(D.defaultAdjustments(), "exposure", 0.5) });
    add({ ...D.newTextLayer({ x: 80, y: 420 }), text: "Encima", fontSize: 90, color: "#0f0f0f" });
  }, DOC);
  await page.getByRole("button", { name: /Exportar/ }).click();
  await page.getByTestId("export-pdf-print").click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("photo-dialog-ok").click()]);
  const path = (await dl.path())!;
  if (process.env.PDF_OUT) copyFileSync(path, process.env.PDF_OUT);
  const pdf = pdfText(readFileSync(path));
  expect(pdf).toContain("/BleedBox");
  expect(pdf).toContain("1 1 1 1 K 0.25 w");
  // sin la tipografía en este equipo el texto va como imagen, pero solo en la tinta negra
  expect(pdf.includes("\u0000\u0000\u0000\u00ff\u0000\u0000\u0000\u00ff")).toBe(true);
  expect(pdf).toContain("/ColorSpace /DeviceCMYK");
  expect(pdf).not.toContain("DeviceRGB");
  expect(errors).toEqual([]);
});
