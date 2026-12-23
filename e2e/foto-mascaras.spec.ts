import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app as appState, boot, createFromHome } from "./helpers";

const DIR = mkdtempSync(join(tmpdir(), "estudio-masc-"));

const rectOf = () => {
  const b = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const setTool = (page: Page, tool: string) => page.evaluate((t) => (window as any).__studio.useApp.getState().setTool(t), tool);
const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
/** Color del lienzo principal (lo que se ve) en una fracción del documento. Espera a que el dibujo (rAF) se asiente. */
const seen = async (page: Page, fx: number, fy: number) => {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(40);
  return page.evaluate(
    ([fx, fy]) => {
      const c = document.querySelector("canvas")!;
      return Array.from(c.getContext("2d")!.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data) as number[];
    },
    [fx, fy],
  );
};
const menu = async (page: Page, id: string) => {
  await page.getByTestId("layer-menu").click();
  await page.getByTestId(id).click();
};
async function drag(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const r = await page.evaluate(rectOf);
  await page.mouse.move(r.x + r.w * x0, r.y + r.h * y0);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(r.x + r.w * (x0 + ((x1 - x0) * i) / 6), r.y + r.h * (y0 + ((y1 - y0) * i) / 6));
  await page.mouse.up();
}
async function click(page: Page, fx: number, fy: number) {
  const r = await page.evaluate(rectOf);
  await page.mouse.click(r.x + r.w * fx, r.y + r.h * fy);
}
/** Capa roja que llena el documento sobre fondo blanco. */
async function redLayer(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#ff0000", bg: "#0000ff" });
    s.setTool("bucket");
  });
  await click(page, 0.5, 0.5);
  await page.waitForTimeout(150);
  return errors;
}

test.describe("Foto: máscaras de capa y recorte", () => {
  test("ocultar todo, pintar en la máscara con blanco, borrar con negro y degradado", async ({ page }) => {
    const errors = await redLayer(page);
    expect((await seen(page, 0.5, 0.5))[1]).toBe(0);
    await menu(page, "mask-add-hide");
    expect((await app(page)).editTarget).toBe("mask");
    await expect(page.getByTestId("mask-chip")).toBeVisible();
    expect(await seen(page, 0.5, 0.5)).toEqual([255, 255, 255, 255]); // todo oculto: se ve el fondo

    // Pincel blanco: revela
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setColors({ fg: "#ffffff" });
      s.setOptions({ brushSize: 160, brushHardness: 100, brushOpacity: 100 });
      s.setTool("brush");
    });
    await drag(page, 0.2, 0.5, 0.8, 0.5);
    expect((await seen(page, 0.5, 0.5))[1]).toBe(0);
    expect((await seen(page, 0.5, 0.05))[1]).toBe(255);
    // Pincel negro: vuelve a ocultar
    await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#000000" }));
    await drag(page, 0.45, 0.5, 0.55, 0.5);
    expect((await seen(page, 0.5, 0.5))[1]).toBe(255);
    expect((await seen(page, 0.3, 0.5))[1]).toBe(0);

    // Degradado blanco → negro de izquierda a derecha: revela a la izquierda y oculta a la derecha
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setColors({ fg: "#ffffff", bg: "#000000" });
      s.setTool("gradient");
    });
    await drag(page, 0.1, 0.8, 0.9, 0.8);
    expect((await seen(page, 0.12, 0.8))[1]).toBeLessThan(40);
    expect((await seen(page, 0.88, 0.8))[1]).toBeGreaterThan(215);
    const mid = (await seen(page, 0.5, 0.8))[1];
    expect(mid).toBeGreaterThan(80);
    expect(mid).toBeLessThan(180);
    expect(errors).toEqual([]);
  });

  test("máscara desde la selección, desactivar, invertir, aplicar y eliminar", async ({ page }) => {
    const errors = await redLayer(page);
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setSelection({ x: 0, y: 0, width: s.doc.width / 2, height: s.doc.height });
    });
    await menu(page, "mask-add-sel");
    expect((await seen(page, 0.25, 0.5))[1]).toBe(0); // izquierda visible
    expect((await seen(page, 0.75, 0.5))[1]).toBe(255); // derecha oculta
    await menu(page, "mask-toggle");
    expect((await seen(page, 0.75, 0.5))[1]).toBe(0); // desactivada: se ve todo
    await menu(page, "mask-toggle");
    await menu(page, "mask-invert");
    expect((await seen(page, 0.25, 0.5))[1]).toBe(255);
    expect((await seen(page, 0.75, 0.5))[1]).toBe(0);
    // Aplicar: queda horneado en los píxeles y la máscara desaparece
    await menu(page, "mask-apply");
    const st = await app(page);
    expect(st.doc.layers[0].mask).toBeUndefined();
    expect(st.editTarget).toBe("layer");
    expect((await seen(page, 0.25, 0.5))[1]).toBe(255);
    expect((await seen(page, 0.75, 0.5))[1]).toBe(0);
    // Deshacer devuelve la máscara
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await app(page)).doc.layers[0].mask).toBeTruthy();
    await menu(page, "mask-delete");
    expect((await app(page)).doc.layers[0].mask).toBeUndefined();
    expect((await seen(page, 0.25, 0.5))[1]).toBe(0);
    expect((await seen(page, 0.75, 0.5))[1]).toBe(0);
    expect(errors).toEqual([]);
  });

  test("recorte a la capa inferior", async ({ page }) => {
    const errors = await redLayer(page);
    // Base: solo la mitad izquierda (se borra la derecha)
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setSelection({ x: s.doc.width / 2, y: 0, width: s.doc.width / 2, height: s.doc.height });
    });
    await page.keyboard.press("Delete");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setSelection(null);
      s.addPaintLayer();
      s.setColors({ fg: "#0000ff" });
      s.setTool("bucket");
    });
    await click(page, 0.5, 0.5);
    expect(await seen(page, 0.75, 0.5)).toEqual([0, 0, 255, 255]); // sin recorte, la azul cubre todo
    await menu(page, "clip-toggle");
    expect(await seen(page, 0.75, 0.5)).toEqual([255, 255, 255, 255]); // fuera de la base roja
    expect(await seen(page, 0.25, 0.5)).toEqual([0, 0, 255, 255]);
    await menu(page, "clip-toggle");
    expect(await seen(page, 0.75, 0.5)).toEqual([0, 0, 255, 255]);
    expect(errors).toEqual([]);
  });

  test("la máscara se conserva al guardar y reabrir el proyecto en otro equipo", async ({ page, browser }) => {
    const errors = await redLayer(page);
    await menu(page, "mask-add-hide");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setColors({ fg: "#ffffff" });
      s.setOptions({ brushSize: 200, brushHardness: 100, brushOpacity: 100 });
      s.setTool("brush");
    });
    await drag(page, 0.3, 0.5, 0.7, 0.5);
    expect((await seen(page, 0.5, 0.5))[1]).toBe(0);
    await menu(page, "clip-toggle"); // la capa 1 no tiene inferior: no debe romper nada
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar" }).dispatchEvent("click")]);
    const out = join(DIR, "con-mascara.estudio");
    await dl.saveAs(out);
    const files = unzipSync(new Uint8Array(readFileSync(out)));
    expect(JSON.parse(Buffer.from(files["manifest.json"]).toString()).version).toBeGreaterThanOrEqual(36);
    const doc = JSON.parse(Buffer.from(files["document.json"]).toString());
    expect(doc.layers[0].mask.assetId).toBeTruthy();
    expect(files[`assets/${doc.layers[0].mask.assetId}.png`]).toBeTruthy();

    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    const p2 = await ctx.newPage();
    const errors2 = await boot(p2);
    const [chooser] = await Promise.all([p2.waitForEvent("filechooser"), p2.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(out);
    await expect.poll(async () => (await appState(p2)).screen).toBe("editor");
    await expect.poll(async () => (await seen(p2, 0.5, 0.5))[1]).toBe(0);
    expect((await seen(p2, 0.5, 0.05))[1]).toBe(255);
    await ctx.close();
    expect(errors).toEqual([]);
    expect(errors2).toEqual([]);
  });
});
