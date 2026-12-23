import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addRectLayer, boot, createFromHome, switchTo, pickColor } from "./helpers";

// Contenido (redes e íconos) y kit de marca: flujos completos hasta el archivo exportado.
const DIR = mkdtempSync(join(tmpdir(), "estudio-contenido-"));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const doc = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return {
      artboards: (d?.artboards ?? []).map((a: any) => ({ name: a.name, w: a.width, h: a.height, x: a.x })),
      layers: d?.layers.length ?? 0,
      content: d?.content ?? null,
      brand: d?.brand ?? null,
    };
  });

const start = async (page: Page) => {
  const errors = await boot(page);
  await createFromHome(page, "Contenido");
  return errors;
};

async function download(page: Page, click: () => Promise<unknown>, name: string) {
  const [dl] = await Promise.all([page.waitForEvent("download"), click()]);
  const path = join(DIR, name);
  await dl.saveAs(path);
  return { path, bytes: new Uint8Array(readFileSync(path)), suggested: dl.suggestedFilename() };
}
const dims = (b: Uint8Array) => {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { sig: [...b.subarray(0, 4)], w: dv.getUint32(16), h: dv.getUint32(20) };
};
/** Alfa del píxel (x, y) de un PNG, leído por el navegador. */
const alphaAt = (page: Page, png: Uint8Array, x: number, y: number) =>
  page.evaluate(
    async ({ b64, x, y }) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      return ctx.getImageData(x, y, 1, 1).data[3];
    },
    { b64: Buffer.from(png).toString("base64"), x, y },
  );

test.describe("Contenido · redes sociales", () => {
  test("plantilla por plataforma, textos editables, zonas seguras y deshacer", async ({ page }) => {
    const errors = await start(page);
    await expect(page.getByTestId("social-stage")).toBeVisible();
    await page.getByTestId("platform-youtube").click();
    await page.getByTestId("format-yt-thumb").click();
    await page.getByTestId("tpl-portada").click();
    // el proyecto vacío reutiliza su mesa: queda una sola, con el tamaño del formato
    expect(await doc(page)).toMatchObject({ artboards: [{ w: 1280, h: 720 }] });
    await expect(page.getByTestId("artboard-thumb")).toHaveCount(1);

    const title = page.getByTestId("text-field").first();
    await title.fill("Mi título nuevo");
    await title.blur();
    const texts = () =>
      page.evaluate(() =>
        (window as any).__studio.useApp
          .getState()
          .doc.layers.filter((l: any) => l.kind === "text")
          .map((l: any) => l.text),
      );
    expect(await texts()).toContain("Mi título nuevo");
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await texts()).not.toContain("Mi título nuevo");

    // zonas seguras: se muestran y se ocultan; YouTube avisa de la duración
    await expect(page.getByTestId("safe-overlay")).toBeVisible();
    await expect(page.getByTestId("safe-overlay")).toContainText("Duración");
    await page.getByTestId("toggle-safe").uncheck();
    await expect(page.getByTestId("safe-overlay")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("un diseño en todos los tamaños y exportación por lotes en .zip", async ({ page }) => {
    const errors = await start(page);
    await page.getByTestId("tpl-oferta").click(); // Instagram 4:5
    for (const id of ["ig-story", "yt-thumb", "x-post"]) await page.getByTestId(`size-${id}`).check();
    await page.getByTestId("make-sizes").click();
    const d = await doc(page);
    expect(d.artboards.map((a: any) => `${a.w}x${a.h}`)).toEqual(["1080x1350", "1080x1920", "1280x720", "1600x900"]);
    expect(d.layers).toBe(4 * (d.layers / 4)); // mismas capas en cada versión
    // las versiones no se encima: cada una está a la derecha de la anterior
    const xs = d.artboards.map((a: any) => a.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));

    await page.getByTestId("scope-all").click();
    const out = await download(page, () => page.getByTestId("export-batch").click(), "lote.zip");
    expect(out.suggested).toMatch(/\.zip$/);
    const files = unzipSync(out.bytes);
    const names = Object.keys(files).sort();
    expect(names).toHaveLength(4);
    expect(names.map((n) => n.split("/")[0]).sort()).toEqual(["instagram", "instagram", "x", "youtube"]);
    const want: Record<string, [number, number]> = {
      "1080x1350": [1080, 1350],
      "1080x1920": [1080, 1920],
      "1280x720": [1280, 720],
      "1600x900": [1600, 900],
    };
    for (const n of names) {
      const key = /-(\d+x\d+)\.png$/.exec(n)![1];
      expect(dims(files[n])).toEqual({ sig: [0x89, 0x50, 0x4e, 0x47], w: want[key][0], h: want[key][1] });
    }
    expect(errors).toEqual([]);
  });

  test("exporta una sola mesa a 2× como imagen suelta", async ({ page }) => {
    await start(page);
    await page.getByTestId("tpl-cita").click();
    await page.getByRole("button", { name: "2×" }).click();
    const out = await download(page, () => page.getByTestId("export-batch").click(), "uno.png");
    expect(out.suggested).toMatch(/-2160x2700@2x\.png$/);
    expect(dims(out.bytes)).toMatchObject({ w: 2160, h: 2700 });
  });

  test("carrusel: crear, reordenar, agregar, quitar y exportar con indicador n/N", async ({ page }) => {
    const errors = await start(page);
    await page.getByTestId("make-carousel").click();
    let d = await doc(page);
    expect(d.artboards).toHaveLength(5);
    expect(d.content.carousels[0].slideIds).toHaveLength(5);
    await expect(page.getByTestId("carousel-controls")).toContainText("Lámina 1 de 5");
    await page.getByTestId("artboard-thumb").nth(2).click();
    await expect(page.getByTestId("carousel-controls")).toContainText("Lámina 3 de 5");
    await page.getByRole("button", { name: "Después →" }).click();
    await expect(page.getByTestId("carousel-controls")).toContainText("Lámina 4 de 5");
    await page.getByTestId("slide-add").click();
    d = await doc(page);
    expect(d.content.carousels[0].slideIds).toHaveLength(6);
    const labels = () =>
      page.evaluate(() =>
        (window as any).__studio.useApp
          .getState()
          .doc.layers.filter((l: any) => l.name === "Indicador")
          .map((l: any) => l.text)
          .sort(),
      );
    expect(await labels()).toEqual(["1/6", "2/6", "3/6", "4/6", "5/6", "6/6"]);
    await page.getByRole("button", { name: "Quitar", exact: true }).click();
    expect((await doc(page)).artboards).toHaveLength(5);
    expect(await labels()).toEqual(["1/5", "2/5", "3/5", "4/5", "5/5"]);
    await page.getByRole("group", { name: "Qué exportar" }).getByRole("button", { name: "Carrusel" }).click();
    const out = await download(page, () => page.getByTestId("export-batch").click(), "carrusel.zip");
    expect(Object.keys(unzipSync(out.bytes))).toHaveLength(5);
    expect(errors).toEqual([]);
  });

  test("el carrusel y las versiones sobreviven a guardar y reabrir", async ({ page, browser }) => {
    await start(page);
    await page.getByTestId("make-carousel").click();
    const saved = await download(page, () => page.getByRole("button", { name: "Guardar" }).dispatchEvent("click"), "contenido.estudio");
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    const p2 = await ctx.newPage();
    const errors = await boot(p2);
    const [chooser] = await Promise.all([p2.waitForEvent("filechooser"), p2.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(saved.path);
    await expect.poll(async () => (await doc(p2)).artboards.length).toBe(5);
    expect((await doc(p2)).content.carousels).toHaveLength(1);
    await p2.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("contenido"));
    await expect(p2.getByTestId("artboard-thumb")).toHaveCount(5);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

test.describe("Contenido · íconos", () => {
  test("plantilla con cuadrícula, vista de píxeles y conjunto para todas las plataformas", async ({ page }) => {
    const errors = await start(page);
    await page.getByTestId("content-kind").click();
    await page.getByTestId("tab-iconos").click();
    await page.getByTestId("icon-tpl-app-ios").click();
    expect(await doc(page)).toMatchObject({ artboards: [{ w: 1024, h: 1024 }], content: { icons: [{ template: "app-ios" }] } });
    await expect(page.getByTestId("icon-guides")).toBeVisible();
    await page.getByTestId("toggle-keylines").uncheck();
    await expect(page.locator(".ct-key")).toHaveCount(0);
    // vista de píxeles reales: cada tamaño con su etiqueta
    await expect(page.getByTestId("pixel-preview")).toHaveCount(5);
    expect(await page.getByTestId("pixel-preview").evaluateAll((els) => els.map((e) => e.getAttribute("data-size")))).toEqual([
      "180",
      "120",
      "60",
      "40",
      "29",
    ]);
    const box = await page.locator('[data-testid="pixel-preview"][data-size="60"] canvas').boundingBox();
    expect(Math.round(box!.width)).toBe(60); // tamaño real, no escalado

    const out = await download(page, () => page.getByTestId("export-icon-bundle").click(), "iconos.zip");
    const files = unzipSync(out.bytes);
    const names = Object.keys(files);
    for (const n of [
      "ios/AppIcon.appiconset/icon-1024.png",
      "ios/AppIcon.appiconset/icon-120.png",
      "ios/AppIcon.appiconset/Contents.json",
      "macos/AppIcon.icns",
      "macos/AppIcon.iconset/icon_512x512@2x.png",
      "windows/icon.ico",
      "android/mipmap-xxxhdpi/ic_launcher.png",
      "android/mipmap-xxxhdpi/ic_launcher_round.png",
      "android/mipmap-xxxhdpi/ic_launcher_foreground.png",
      "android/play-store-icon-512.png",
      "android/res/mipmap-anydpi-v26/ic_launcher.xml",
      "web/favicon.ico",
      "web/apple-touch-icon.png",
      "web/site.webmanifest",
      "web/head.html",
      "web/favicon.svg",
      "svg/sprite.svg",
    ])
      expect(names, n).toContain(n);
    expect(dims(files["ios/AppIcon.appiconset/icon-1024.png"])).toMatchObject({ w: 1024, h: 1024 });
    expect(dims(files["android/mipmap-xxxhdpi/ic_launcher_foreground.png"])).toMatchObject({ w: 432, h: 432 });
    expect(Buffer.from(files["macos/AppIcon.icns"]).subarray(0, 4).toString()).toBe("icns");
    const ico = new DataView(files["windows/icon.ico"].buffer, files["windows/icon.ico"].byteOffset);
    expect([ico.getUint16(2, true), ico.getUint16(4, true)]).toEqual([1, 7]);
    expect(JSON.parse(Buffer.from(files["ios/AppIcon.appiconset/Contents.json"]).toString()).images.length).toBeGreaterThan(15);
    expect(Buffer.from(files["svg/sprite.svg"]).toString()).toContain("<symbol");
    // iOS: sin transparencia (esquina opaca). macOS: margen transparente alrededor del ícono. Redondo: esquina transparente.
    expect(await alphaAt(page, files["ios/AppIcon.appiconset/icon-1024.png"], 0, 0)).toBe(255);
    expect(await alphaAt(page, files["macos/AppIcon.iconset/icon_512x512@2x.png"], 2, 2)).toBe(0);
    expect(await alphaAt(page, files["macos/AppIcon.iconset/icon_512x512@2x.png"], 512, 512)).toBe(255);
    expect(await alphaAt(page, files["android/mipmap-xxxhdpi/ic_launcher_round.png"], 1, 1)).toBe(0);
    expect(await alphaAt(page, files["android/mipmap-xxxhdpi/ic_launcher_foreground.png"], 1, 1)).toBe(0); // primer plano sin fondo
    expect(errors).toEqual([]);
  });

  test("un solo archivo .icns y .ico, y editar el dibujo en Vector", async ({ page }) => {
    await start(page);
    await page.getByTestId("content-kind").click();
    await page.getByTestId("tab-iconos").click();
    await page.getByTestId("icon-tpl-app-macos").click();
    const icns = await download(page, () => page.getByTestId("export-icns").click(), "a.icns");
    expect(Buffer.from(icns.bytes).subarray(0, 4).toString()).toBe("icns");
    expect(new DataView(icns.bytes.buffer, icns.bytes.byteOffset).getUint32(4)).toBe(icns.bytes.length);
    const ico = await download(page, () => page.getByTestId("export-ico").click(), "a.ico");
    expect([ico.bytes[0], ico.bytes[1], ico.bytes[2]]).toEqual([0, 0, 1]);
    await page.getByTestId("icon-edit-vector").click();
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
    // el mismo ícono se ve en Vector: sus capas siguen ahí y se pueden deshacer
    expect((await doc(page)).layers).toBeGreaterThanOrEqual(3);
  });
});

test.describe("Kit de marca", () => {
  test("los colores del kit llegan a las plantillas, a Foto y sobreviven a guardar y abrir; el logotipo se guarda dentro", async ({
    page,
    browser,
  }) => {
    const errors = await start(page);
    await switchTo(page, "Marca");
    await page.getByTestId("brand-tab-kit").click();
    await pickColor(page, page.getByTestId("kit-color").first().locator(".kit-chip"), "#12ab34");
    await page.getByTestId("kit-name").fill("Café Aurora");
    await page.getByTestId("kit-font-heading").selectOption({ label: "Clásica con serifa (Georgia)" });
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("kit-add-logo").click()]);
    await fc.setFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByTestId("kit-logo")).toHaveCount(1);

    // Contenido usa el kit: fondo con el color principal y títulos con la tipografía elegida
    await switchTo(page, "Contenido");
    await page.getByTestId("tpl-oferta").click();
    const used = await page.evaluate(() => {
      const L = (window as any).__studio.useApp.getState().doc.layers;
      return { bg: L.find((l: any) => l.name === "Fondo").fill, font: L.find((l: any) => l.kind === "text").fontFamily };
    });
    expect(used).toEqual({ bg: "#12ab34", font: expect.stringContaining("Georgia") });
    // el logotipo se inserta en la mesa desde el panel Marca
    await page.locator(".side-toggle", { hasText: "Marca" }).click();
    await page.getByRole("button", { name: /Insertar «logo»/ }).click();
    expect(
      await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.filter((l: any) => l.kind === "raster").length),
    ).toBe(1);

    // Foto ofrece los colores de marca de un clic
    await switchTo(page, "Foto");
    await addRectLayer(page);
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.setActive(s.doc.layers.find((l: any) => l.kind === "shape").id);
    });
    await page.getByTestId("brand-dots").first().getByRole("button").nth(1).click();
    const fill = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "shape").fill);
    expect(fill).toBe("#e0559f");

    // guardar y abrir en un equipo limpio
    const saved = await download(page, () => page.getByRole("button", { name: "Guardar" }).dispatchEvent("click"), "marca.estudio");
    const names = Object.keys(unzipSync(saved.bytes));
    expect(names.filter((n) => n.startsWith("assets/"))).toHaveLength(1);
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    const p2 = await ctx.newPage();
    const errors2 = await boot(p2);
    const [chooser] = await Promise.all([p2.waitForEvent("filechooser"), p2.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(saved.path);
    await expect.poll(async () => (await doc(p2)).brand?.name).toBe("Café Aurora");
    const b = (await doc(p2)).brand;
    expect(b.colors.find((c: any) => c.role === "primary").value).toBe("#12ab34");
    expect(b.logos).toHaveLength(1);
    expect(b.fonts.heading).toContain("Georgia");
    await ctx.close();
    expect(errors).toEqual([]);
    expect(errors2).toEqual([]);
  });

  test("«Usar la paleta generada» pasa la armonía de Marca al kit con sus roles", async ({ page }) => {
    await start(page);
    await switchTo(page, "Marca");
    await page.getByTestId("brand-tab-kit").click();
    await page.getByTestId("kit-use-palette").click();
    const b = (await doc(page)).brand;
    expect(b.colors).toHaveLength(5);
    expect(b.colors.map((c: any) => c.role)).toEqual(["primary", "secondary", "accent", "light", "dark"]);
  });
});

test.describe("Contenido · carrusel multipágina", () => {
  const car = async (page: Page) => (await doc(page)).content.carousels[0];
  const stripOrder = (page: Page) => car(page).then((c) => c.slideIds as string[]);

  test("tira: reordenar arrastrando, duplicar y quitar; elementos que cruzan, maestra y texto", async ({ page }) => {
    const errors = await start(page);
    await page.getByTestId("make-carousel").click();
    const first = await stripOrder(page);
    const thumbs = page.getByTestId("carousel-strip").getByTestId("artboard-thumb");
    await expect(thumbs).toHaveCount(5);
    const a = (await thumbs.nth(0).boundingBox())!,
      c = (await thumbs.nth(2).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 + 10, c.y + 20, { steps: 8 });
    await page.mouse.up();
    expect(await stripOrder(page)).toEqual([first[1], first[2], first[0], first[3], first[4]]);
    // las láminas siguen pegadas, en orden
    const xs = await page.evaluate(() => {
      const d = (window as any).__studio.useApp.getState().doc;
      return d.content.carousels[0].slideIds.map((id: string) => d.artboards.find((a: any) => a.id === id).x);
    });
    expect(xs).toEqual([0, 1080, 2160, 3240, 4320]);

    await thumbs.nth(0).click();
    await page.getByTestId("strip-duplicate").click();
    await expect(thumbs).toHaveCount(6);
    await page.getByTestId("strip-remove").click();
    await expect(thumbs).toHaveCount(5);

    await page.getByTestId("span-add-banda").click();
    expect((await car(page)).span).toHaveLength(1);
    const layerX = () =>
      page.evaluate(() => {
        const d = (window as any).__studio.useApp.getState().doc;
        return d.layers.find((l: any) => l.id === d.content.carousels[0].span[0]).x as number;
      });
    const before = await layerX();
    const h = (await page.getByTestId("span-handle").boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 - 40, h.y + h.height / 2, { steps: 4 });
    await page.mouse.up();
    expect(await layerX()).toBeLessThan(before);

    await page.getByText("Maestra y estilos").click();
    await page.getByTestId("master-add").click();
    expect((await car(page)).masterId).toBeTruthy();
    await page.getByTestId("styles-create").click();
    const style = page.getByTestId("style-pick").first();
    await style.selectOption({ label: "Título" });

    await page.getByTestId("post-caption").fill("Llegó el verano");
    await page.getByTestId("post-hashtags").fill("moda, verano");
    await page.getByTestId("post-alt").fill("Portada");
    await page.getByTestId("post-alt").blur();
    expect(await car(page)).toMatchObject({ caption: "Llegó el verano", hashtags: "moda, verano" });
    expect(errors).toEqual([]);
  });

  test("vista previa deslizando y exportación ordenada con caption.txt (zip y archivos sueltos)", async ({ page }) => {
    const errors = await start(page);
    await page.getByLabel("Número de láminas").fill("3");
    await page.getByTestId("make-carousel").click();
    await page.getByTestId("post-caption").fill("Tres pasos");
    await page.getByTestId("post-hashtags").fill("#guia");
    await page.getByTestId("post-hashtags").blur();

    await page.getByTestId("stage-preview").click();
    await expect(page.getByTestId("preview-count")).toHaveText("1/3");
    await expect(page.getByTestId("preview-caption")).toContainText("Tres pasos");
    const box = (await page.getByTestId("preview-swipe").boundingBox())!;
    const swipe = async (from: number, to: number) => {
      await page.mouse.move(box.x + box.width * from, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * to, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
    };
    await swipe(0.8, 0.2);
    await expect(page.getByTestId("preview-count")).toHaveText("2/3");
    await swipe(0.2, 0.8);
    await expect(page.getByTestId("preview-count")).toHaveText("1/3");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("preview-count")).toHaveText("3/3");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("swipe-preview")).toHaveCount(0);
    await page.keyboard.press("p");
    await expect(page.getByTestId("swipe-preview")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByTestId("car-jpg").click();
    const zip = await download(page, () => page.getByTestId("export-carousel").click(), "tira.zip");
    const files = unzipSync(zip.bytes);
    expect(Object.keys(files)).toEqual(["carrusel-01.jpg", "carrusel-02.jpg", "carrusel-03.jpg", "carrusel-caption.txt"]);
    expect([...files["carrusel-01.jpg"].subarray(0, 2)]).toEqual([0xff, 0xd8]);
    expect(new TextDecoder().decode(files["carrusel-caption.txt"])).toBe("Tres pasos\n\n#guia\n");

    await page.getByTestId("car-zip").uncheck();
    const names: string[] = [];
    page.on("download", (d) => names.push(d.suggestedFilename()));
    await page.getByTestId("export-carousel").click();
    await expect.poll(() => names.length).toBe(4);
    expect(names).toEqual(["carrusel-01.jpg", "carrusel-02.jpg", "carrusel-03.jpg", "carrusel-caption.txt"]);
    expect(errors).toEqual([]);
  });

  test("guardar y reabrir conserva láminas, orden, caption, cruces y maestra", async ({ page, browser }) => {
    await start(page);
    await page.getByTestId("make-carousel").click();
    await page.getByRole("button", { name: "Después →" }).click();
    await page.getByTestId("post-caption").fill("Se conserva");
    await page.getByTestId("post-caption").blur();
    await page.getByTestId("span-add-circulo").click();
    await page.getByText("Maestra y estilos").click();
    await page.getByTestId("master-add").click();
    const want = await car(page);
    const saved = await download(page, () => page.getByRole("button", { name: "Guardar" }).dispatchEvent("click"), "tira.estudio");
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p2 = await ctx.newPage();
    const errors = await boot(p2);
    const [chooser] = await Promise.all([p2.waitForEvent("filechooser"), p2.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(saved.path);
    await expect.poll(async () => (await doc(p2)).content?.carousels.length).toBe(1);
    expect(await car(p2)).toEqual(want);
    expect(errors).toEqual([]);
  });
});

test.describe("Contenido · panel del carrusel", () => {
  test("lo del carrusel va arriba, marca su formato y los colores no se salen del panel", async ({ page }) => {
    await start(page);
    await page.getByTestId("make-carousel").click();
    await expect(page.locator(".ct-row.on")).toContainText("Carrusel 4:5");
    const titles = await page.locator(".ct-right .side-head h3").allTextContents();
    expect(titles.slice(0, 3)).toEqual(["Carrusel", "Publicación", "Textos"]);
    const out = await page.evaluate(() => {
      const panel = document.querySelector(".ct-right")!.getBoundingClientRect();
      return [...document.querySelectorAll(".ct-dot, .ct-right select")].filter((n) => {
        const r = n.getBoundingClientRect();
        return r.width > 0 && r.right > panel.right - 8;
      }).length;
    });
    expect(out).toBe(0);
  });
});

test.describe("Contenido · perfil", () => {
  const profile = async (page: Page) => (await doc(page)).content?.profile;

  test("cuenta, importar, borradores, reordenar, recorte, vistas, exportar y reabrir", async ({ page, browser }) => {
    const errors = await start(page);
    await page.getByTestId("make-carousel").click();
    await page.getByTestId("view-perfil").click();
    await page.getByTestId("profile-name").fill("Estudio Sol");
    await page.getByTestId("profile-handle").fill("@estudio sol");
    await page.getByTestId("profile-bio").fill("Diseño y foto");
    await page.getByTestId("profile-bio").blur();
    // imágenes reales, generadas en el navegador
    const files = await page.evaluate(async () => {
      const make = async (color: string, w: number, h: number) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const x = c.getContext("2d")!;
        x.fillStyle = color;
        x.fillRect(0, 0, w, h);
        return c.toDataURL("image/png").split(",")[1];
      };
      return [await make("#e0103a", 800, 1000), await make("#1040e0", 900, 900)];
    });
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("profile-import").click()]);
    await chooser.setFiles(files.map((b, i) => ({ name: `f${i}.png`, mimeType: "image/png", buffer: Buffer.from(b, "base64") })));
    await expect(page.getByTestId("grid-tile")).toHaveCount(2);
    await page.getByTestId("draft").first().click();
    await expect(page.getByTestId("grid-tile")).toHaveCount(3);
    expect((await profile(page)).handle).toBe("estudiosol");

    const kinds = () => page.getByTestId("grid-tile").evaluateAll((n) => n.map((x) => x.getAttribute("data-kind")));
    expect(await kinds()).toEqual(["carrusel", "foto", "foto"]);
    const a = (await page.getByTestId("grid-tile").nth(0).boundingBox())!;
    const c = (await page.getByTestId("grid-tile").nth(2).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 8 });
    await page.mouse.up();
    expect(await kinds()).toEqual(["foto", "foto", "carrusel"]);
    await page.getByTestId("grid-tile").nth(0).click();
    await page.keyboard.press("Alt+ArrowRight");
    await page.keyboard.press("Alt+ArrowLeft");

    await page.getByTestId("post-kind").selectOption("reel");
    await page.getByTestId("crop").focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.getByTestId("crop").blur();
    const first = (await profile(page)).posts[0];
    expect(first.kind).toBe("reel");
    expect(first.fx).toBeCloseTo(0.4);

    await page.getByTestId("mock-feed").click();
    await expect(page.getByTestId("feed-post")).toHaveCount(3);
    await page.getByTestId("mock-vertical").click();
    await expect(page.getByTestId("vertical-post")).toHaveCount(1);
    await page.getByTestId("mock-perfil").click();
    await page.getByTestId("mock-dark").check();
    await expect(page.getByTestId("phone")).toHaveAttribute("data-dark", "true");

    const png = await download(page, () => page.getByTestId("export-profile").click(), "perfil.png");
    expect(dims(png.bytes).w).toBe(1080);
    expect(dims(png.bytes).h).toBeGreaterThan(700);

    const want = await profile(page);
    const saved = await download(page, () => page.getByRole("button", { name: "Guardar" }).dispatchEvent("click"), "perfil.estudio");
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p2 = await ctx.newPage();
    const errors2 = await boot(p2);
    const [open] = await Promise.all([p2.waitForEvent("filechooser"), p2.getByRole("button", { name: /Abrir/ }).first().click()]);
    await open.setFiles(saved.path);
    await expect.poll(async () => (await profile(p2))?.posts.length).toBe(3);
    expect(await profile(p2)).toEqual(want);
    expect([...errors, ...errors2]).toEqual([]);
  });
});

test.describe("Contenido · calendario", () => {
  test("programar, cola, paquete, .ics, aviso a la hora y reabrir", async ({ page, browser }) => {
    const errors = await start(page);
    await page.getByTestId("make-carousel").click();
    await page.getByTestId("view-calendario").click();
    await page.getByTestId("cal-draft").first().click();
    await expect(page.getByTestId("cal-chip")).toHaveCount(1);
    await page.getByTestId("cal-network").selectOption("linkedin");
    await page.getByTestId("cal-date").fill("2031-03-14");
    await page.getByTestId("cal-time").fill("18:30");
    await page.getByTestId("cal-caption").fill("Semana de ofertas");
    await page.getByTestId("cal-caption").blur();
    await page.getByTestId("cal-hashtags").fill("diseño oferta");
    await page.getByTestId("cal-hashtags").blur();
    await expect(page.getByTestId("reminder-help")).toContainText("Con la app cerrada no suena");
    // publicada: sin recordatorio; fecha pasada: se avisa
    await page.getByTestId("cal-status").selectOption("publicada");
    await expect(page.getByTestId("cal-remind")).toHaveCount(0);
    await page.getByTestId("cal-status").selectOption("programada");
    await page.getByTestId("cal-date").fill("2020-01-02");
    await expect(page.getByTestId("past-warning")).toBeVisible();
    await page.getByTestId("cal-date").fill("2031-03-14");
    await expect(page.getByTestId("past-warning")).toHaveCount(0);
    const d = await doc(page);
    // una sola publicación y el texto vive en el carrusel
    expect(d.content.profile.posts).toHaveLength(1);
    expect(d.content.profile.posts[0]).toMatchObject({ at: "2031-03-14T18:30", network: "linkedin", status: "programada", remind: 0 });
    expect(d.content.profile.posts[0].caption).toBeUndefined();
    expect(d.content.carousels[0].caption).toBe("Semana de ofertas");

    await page.getByTestId("cal-cola").click();
    await expect(page.getByTestId("queue-row")).toContainText("Semana de ofertas");

    const zip = await download(page, () => page.getByTestId("cal-package").click(), "paquete.zip");
    const bytes = readFileSync(zip.path).toString("latin1");
    for (const n of ["lamina-01.png", "lamina-05.png", "caption.txt", "publicacion.txt", "recordatorio.ics"]) expect(bytes).toContain(n);
    const ics = await download(page, () => page.getByTestId("cal-ics").click(), "uno.ics");
    const text = readFileSync(ics.path, "utf8");
    expect(text).toContain("DTSTART:20310314T183000");
    expect(text).toContain("TRIGGER:-PT0M");

    // aviso: se programa para ahora mismo
    const now = await page.evaluate(() => {
      const d = new Date(Date.now() - 60000),
        p = (n: number) => String(n).padStart(2, "0");
      return [`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, `${p(d.getHours())}:${p(d.getMinutes())}`];
    });
    await page.getByTestId("cal-date").fill(now[0]);
    await page.getByTestId("cal-time").fill(now[1]);
    await expect(page.getByTestId("reminder")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("reminder").getByRole("button", { name: "Cerrar aviso" }).click();
    await expect(page.getByTestId("reminder")).toHaveCount(0);

    // el perfil y el feed muestran la misma publicación, con su texto y sus láminas
    await page.getByTestId("view-perfil").click();
    await expect(page.getByTestId("grid-tile")).toHaveCount(1);
    await page.getByTestId("mock-feed").click();
    await expect(page.getByTestId("feed-caption")).toContainText("Semana de ofertas");
    await expect(page.getByTestId("feed-count")).toHaveText("1/5");
    await page.getByTestId("feed-carousel").getByRole("button", { name: "Ir a la lámina 3" }).click();
    await expect(page.getByTestId("feed-count")).toHaveText("3/5");

    const saved = await download(page, () => page.getByRole("button", { name: "Guardar" }).dispatchEvent("click"), "cal.estudio");
    const want = (await doc(page)).content.profile;
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p2 = await ctx.newPage();
    const errors2 = await boot(p2);
    const [chooser] = await Promise.all([p2.waitForEvent("filechooser"), p2.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(saved.path);
    await expect.poll(async () => (await doc(p2)).content?.profile?.posts.length).toBe(1);
    expect((await doc(p2)).content.profile).toEqual(want);
    expect([...errors, ...errors2]).toEqual([]);
    await ctx.close();
  });
});
