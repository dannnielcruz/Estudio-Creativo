import { expect, test, type Browser, type Page } from "@playwright/test";
import { unzipSync, zipSync } from "fflate";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, boot } from "./helpers";

// Formato de proyecto `.estudio` (paquete zip): guardar, reabrir en un equipo limpio, migración, solo lectura, archivos dañados y medios.
// Los archivos de prueba van a una carpeta temporal con nombre ASCII (el selector de archivos de Chromium falla con rutas con acentos).
const DIR = mkdtempSync(join(tmpdir(), "estudio-e2e-"));
const tmpFile = (name: string) => join(DIR, name);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return {
      screen: s.screen as string,
      name: s.doc?.name as string | undefined,
      layers: (s.doc?.layers.length ?? 0) as number,
      assets: Object.keys(s.doc?.assets ?? {}).length,
      media: Object.keys(s.doc?.timeline.media ?? {}).length,
      readOnly: s.readOnly as { fileVersion: number } | null,
      toast: (s.toasts.at(-1)?.text ?? "") as string,
    };
  });

/** Un navegador "limpio": sin IndexedDB ni almacenamiento local, como otro equipo. */
async function cleanPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = await boot(page);
  return { ctx, page, errors };
}

async function openFile(page: Page, file: string) {
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await chooser.setFiles(file);
}

function rezip(file: string, out: string, fn: (f: Record<string, Uint8Array>) => void) {
  const files = unzipSync(new Uint8Array(readFileSync(file)));
  fn(files);
  const z: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const [k, v] of Object.entries(files)) z[k] = [v, { level: 0 }];
  writeFileSync(out, zipSync(z));
  return out;
}
const editJson = (f: Record<string, Uint8Array>, path: string, fn: (j: any) => void) => {
  const j = JSON.parse(Buffer.from(f[path]).toString());
  fn(j);
  f[path] = new Uint8Array(Buffer.from(JSON.stringify(j)));
};

test.describe("proyecto .estudio (paquete)", () => {
  let saved = "";

  test.beforeEach(async ({ browser }) => {
    // Cada prueba parte de un proyecto guardado con una imagen de capa y un medio de Video.
    const { ctx, page, errors } = await cleanPage(browser);
    await page.evaluate(() =>
      (window as any).__studio.useApp
        .getState()
        .newProject({ name: "Proyecto E2E", width: 800, height: 600, background: "#ffffff" }, "foto"),
    );
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".fab").click()]);
    await fc.setFiles({ name: "punto.png", mimeType: "image/png", buffer: PNG });
    await expect.poll(async () => (await state(page)).layers).toBe(1);
    await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("video"));
    const [fc2] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-testid="import"]').click()]);
    await fc2.setFiles({ name: "foto-medio.png", mimeType: "image/png", buffer: PNG });
    await expect.poll(async () => (await state(page)).media).toBe(1);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar" }).dispatchEvent("click")]);
    saved = tmpFile("proyecto.estudio");
    await dl.saveAs(saved);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test("guarda un zip con manifest, documento, imágenes y medios como archivos (sin base64)", () => {
    const bytes = readFileSync(saved);
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
    const files = unzipSync(new Uint8Array(bytes));
    const names = Object.keys(files);
    expect(names).toEqual(expect.arrayContaining(["manifest.json", "document.json"]));
    expect(names.some((n) => n.startsWith("assets/"))).toBe(true);
    expect(names.some((n) => n.startsWith("media/"))).toBe(true);
    expect(Buffer.from(files["document.json"]).toString()).not.toContain("data:");
  });

  test("reabrir en un equipo limpio restaura capas, imágenes y medios sin reconectar", async ({ browser }) => {
    const { ctx, page, errors } = await cleanPage(browser);
    await openFile(page, saved);
    await expect.poll(async () => (await state(page)).screen).toBe("editor");
    expect(await state(page)).toMatchObject({ name: "Proyecto E2E", layers: 1, assets: 1, media: 1, readOnly: null });
    await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("video"));
    await expect(page.locator('[data-testid="media-card"]:not(.missing)')).toHaveCount(1);
    await expect(page.locator('[data-testid="relink-banner"]')).toHaveCount(0);
    // sigue siendo editable y con historial
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.switchWorkspace("foto");
      s.addPaintLayer();
    });
    expect((await state(page)).layers).toBe(2);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await state(page)).layers).toBe(1);
    // la copia local de autoguardado (también un paquete) se reabre desde Recientes
    await page.evaluate(async () => {
      const s = (window as any).__studio.useApp.getState();
      await s.flush();
      const id = s.doc.id;
      s.goHome();
      await (window as any).__studio.useApp.getState().openRecent(id);
    });
    expect(await state(page)).toMatchObject({ screen: "editor", name: "Proyecto E2E", layers: 1, media: 1 });
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test("un JSON heredado v3 se abre y avisa de la migración", async ({ browser }) => {
    const legacy = {
      format: "estudio",
      version: 3,
      savedAt: 1,
      document: {
        id: "doc_antiguo",
        name: "Antiguo",
        width: 400,
        height: 300,
        background: "#ffffff",
        layers: [{ id: "l1", kind: "raster", name: "Capa", assetId: "a1", width: 1, height: 1, x: 0, y: 0 }],
        artboards: [],
        assets: { a1: { id: "a1", mime: "image/png", src: "data:image/png;base64," + PNG.toString("base64"), width: 1, height: 1 } },
        timeline: { fps: 30, media: {}, tracks: [], comps: [], activeComp: "" },
      },
    };
    const path = tmpFile("legacy.estudio");
    writeFileSync(path, JSON.stringify(legacy));
    const { ctx, page } = await cleanPage(browser);
    await openFile(page, path);
    await expect.poll(async () => (await state(page)).name).toBe("Antiguo");
    const st = await state(page);
    expect(st.layers).toBe(1);
    expect(st.readOnly).toBeNull();
    await expect.poll(async () => (await state(page)).toast).toMatch(/v3/);
    await ctx.close();
  });

  test("un paquete v4 se abre, avisa de la migración y se guarda en la versión actual con el kit de marca", async ({ browser }) => {
    const v4 = rezip(saved, tmpFile("v4.estudio"), (f) => editJson(f, "manifest.json", (m) => (m.version = 4)));
    const { ctx, page } = await cleanPage(browser);
    await openFile(page, v4);
    await expect.poll(async () => (await state(page)).name).toBe("Proyecto E2E");
    const st = await state(page);
    expect(st.readOnly).toBeNull();
    await expect.poll(async () => (await state(page)).toast).toMatch(/v4/);
    // se puede editar (añadir un kit de marca) y el paquete que se guarda declara la versión actual con el kit dentro
    await page.evaluate(() =>
      (window as any).__studio.useApp.getState().commit("Kit de marca", (d: any) => ({
        ...d,
        brand: { name: "Café Aurora", colors: [], fonts: { heading: "Georgia, serif", body: "Georgia, serif" }, logos: [] },
      })),
    );
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar" }).dispatchEvent("click")]);
    const out = tmpFile("v4-a-v9.estudio");
    await dl.saveAs(out);
    const files = unzipSync(new Uint8Array(readFileSync(out)));
    expect(JSON.parse(Buffer.from(files["manifest.json"]).toString()).version).toBeGreaterThanOrEqual(35);
    expect(JSON.parse(Buffer.from(files["document.json"]).toString()).brand.name).toBe("Café Aurora");
    // y se reabre en un equipo limpio sin avisos de migración
    const { ctx: c2, page: p2 } = await cleanPage(browser);
    await openFile(p2, out);
    await expect.poll(async () => (await state(p2)).name).toBe("Proyecto E2E");
    expect((await state(p2)).toast ?? "").not.toMatch(/v4/);
    await expect.poll(() => p2.evaluate(() => (window as any).__studio.useApp.getState().doc.brand?.name)).toBe("Café Aurora");
    await c2.close();
    await ctx.close();
  });

  test("una versión más nueva abre en solo lectura: sin cambios, sin autoguardado, solo copia", async ({ browser }) => {
    const newer = rezip(saved, tmpFile("nuevo.estudio"), (f) => {
      editJson(f, "manifest.json", (m) => (m.version = 999));
      editJson(f, "document.json", (j) => (j.campoFuturo = { x: 1 }));
    });
    const { ctx, page } = await cleanPage(browser);
    await openFile(page, newer);
    await expect.poll(async () => (await state(page)).readOnly?.fileVersion).toBe(999);
    await expect(page.locator('[data-testid="readonly-banner"]')).toBeVisible();
    await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
    await page.waitForTimeout(2200); // más que el debounce del autoguardado
    expect((await state(page)).layers).toBe(1);
    const stored = await page.evaluate(
      () =>
        new Promise<{ keys: IDBValidKey[]; recents: number }>((res) => {
          const req = indexedDB.open("estudio-creativo");
          req.onsuccess = () => {
            const db = req.result;
            const recents = (window as any).__studio.useApp.getState().recents.length;
            if (!db.objectStoreNames.contains("projects")) return res({ keys: [], recents });
            const r = db.transaction("projects").objectStore("projects").getAllKeys();
            r.onsuccess = () => res({ keys: r.result, recents });
          };
        }),
    );
    expect(stored).toEqual({ keys: [], recents: 0 });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-testid="save-copy"]').dispatchEvent("click")]);
    expect(dl.suggestedFilename()).toMatch(/copia.*\.estudio$/);
    await ctx.close();
  });

  for (const [label, re] of [
    ["truncado", /dañado|incompleto/],
    ["alterado", /huella/],
    ["que no es un proyecto", /no es un proyecto/],
  ] as const) {
    test(`archivo ${label}: error claro y la app sigue en Inicio`, async ({ browser }) => {
      const bytes = readFileSync(saved);
      const path = tmpFile("malo.estudio");
      if (label === "truncado") writeFileSync(path, bytes.subarray(0, Math.floor(bytes.length / 2)));
      else if (label === "alterado")
        rezip(saved, path, (f) => {
          const k = Object.keys(f).find((n) => n.startsWith("assets/"))!;
          f[k] = f[k].map((x, i) => (i === 20 ? x ^ 0xff : x));
        });
      else writeFileSync(path, "esto no es un proyecto");
      const { ctx, page } = await cleanPage(browser);
      await openFile(page, path);
      await expect.poll(async () => (await state(page)).toast).toMatch(re);
      expect((await state(page)).screen).toBe("home");
      await ctx.close();
    });
  }

  test("paquete sin medios: avisa y se reconectan en lote por nombre", async ({ browser }) => {
    const noMedia = rezip(saved, tmpFile("sin-medios.estudio"), (f) => {
      for (const k of Object.keys(f)) if (k.startsWith("media/")) delete f[k];
      editJson(f, "manifest.json", (m) => (m.files = m.files.filter((x: any) => x.kind !== "media")));
    });
    const { ctx, page } = await cleanPage(browser);
    await openFile(page, noMedia);
    await expect.poll(async () => (await state(page)).toast).toMatch(/Faltan 1/);
    await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("video"));
    await expect(page.locator('[data-testid="relink-banner"]')).toBeVisible();
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-testid="relink-files"]').click()]);
    await fc.setFiles([
      { name: "foto-medio.png", mimeType: "image/png", buffer: PNG },
      { name: "otro.png", mimeType: "image/png", buffer: PNG },
    ]);
    await expect(page.locator('[data-testid="relink-banner"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="media-card"]:not(.missing)')).toHaveCount(1);
    expect(await app(page)).toMatchObject({ screen: "editor" });
    await ctx.close();
  });
});
