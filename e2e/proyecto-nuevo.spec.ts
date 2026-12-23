import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Diálogo «Crear proyecto» y «Ajustes del proyecto»: cada elección debe verse en el documento y en lo exportado. */

async function openDialog(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  await page.getByTestId("home-create-open").click();
  return errors;
}
const doc = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc);

test("A4 para imprenta: milímetros, sangrado, márgenes, y el PNG sale a 300 ppp", async ({ page }) => {
  const errors = await openDialog(page);
  await page.getByTestId("np-tab-print").click();
  await page.getByTestId("np-size-a4").click();
  await expect(page.getByTestId("np-w")).toHaveValue("210");
  await expect(page.getByTestId("np-h")).toHaveValue("297");
  await page.getByTestId("np-landscape").click();
  await expect(page.getByTestId("np-w")).toHaveValue("297");
  await page.getByTestId("np-portrait").click();
  await page.getByTestId("np-cmyk").click();
  await page.getByTestId("np-pro").click();
  await page.getByTestId("np-bleed").fill("3");
  await page.getByTestId("np-margin").fill("10");
  await page.getByTestId("np-create").click();
  const d = await doc(page);
  expect(d).toMatchObject({ width: 2480, height: 3508, colorMode: "cmyk", setup: { unit: "mm", dpi: 300, bleedMm: 3 } });
  expect(d.guides).toHaveLength(4);
  await expect(page.getByTestId("guide")).toHaveCount(4);

  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await page.getByRole("button", { name: "Exportar" }).click();
      await page.getByRole("menuitem", { name: /^PNG/ }).click();
    })(),
  ]);
  const png = readFileSync(await dl.path());
  const at = png.indexOf("pHYs");
  expect(at).toBeGreaterThan(0);
  expect(png.readUInt32BE(at + 4)).toBe(11811); // 300 ppp en píxeles por metro
  expect(errors).toEqual([]);
});

test("Ajustes del proyecto: fondo, resolución y fps después de crear, en un solo paso de deshacer", async ({ page }) => {
  const errors = await openDialog(page);
  await page.getByTestId("np-create").click();
  await page.getByTestId("project-settings-open").click();
  await page.getByTestId("ps-name").fill("Cartel");
  await page.getByTestId("np-bg-transparent").click();
  await page.getByTestId("ps-dpi").fill("150");
  await page.getByTestId("ps-fps").selectOption({ label: "23,976 fps" });
  await page.getByTestId("ps-ok").click();
  expect(await doc(page)).toMatchObject({ name: "Cartel", background: null, setup: { dpi: 150 }, timeline: { fps: 24000 / 1001 } });
  await page.getByRole("button", { name: "Deshacer" }).click();
  const back = await doc(page);
  expect(back.background).toBe("#ffffff");
  expect(back.setup).toBeUndefined();
  expect(back.timeline.fps).toBe(30);
  expect(errors).toEqual([]);
});

test("UI con pantallas y retícula, carrusel, marca, y preajustes propios y recientes", async ({ page }) => {
  const errors = await openDialog(page);
  await page.getByTestId("np-mode-ui").click();
  await page.getByTestId("np-device-iphone-18-pro").click();
  await page.getByTestId("np-screens").fill("3");
  await page.getByTestId("np-columns-4").click();
  await page.getByTestId("np-save").click();
  await page.getByTestId("np-save-name").fill("Mi app");
  await page.getByTestId("np-save-ok").click();
  await expect(page.getByTestId("np-saved")).toContainText("Mi app");
  await page.getByTestId("np-create").click();
  let d = await doc(page);
  const frames = d.ui.pages[0].roots.map((id: string) => d.ui.nodes[id]);
  expect(frames).toHaveLength(3);
  expect(frames[0]).toMatchObject({ w: 402, h: 874, grids: [{ count: 4 }] });

  await page.locator("header.topbar .brand").click();
  await page.getByTestId("home-create-open").click();
  await page.getByTestId("np-mode-contenido").click();
  await page.getByTestId("np-kind-carousel").click();
  await page.getByTestId("np-slides").fill("4");
  await page.getByTestId("np-tab-mine").click();
  await expect(page.getByTestId("np-saved")).toContainText("Mi app");
  await page.getByTestId("np-tab-recent").click();
  await expect(page.getByTestId("np-saved")).toHaveCount(1);
  await page.getByTestId("np-create").click();
  d = await doc(page);
  expect(d.artboards).toHaveLength(4);
  expect(d.content.carousels[0].slideIds).toHaveLength(4);

  await page.locator("header.topbar .brand").click();
  await page.getByTestId("home-create-open").click();
  await page.getByTestId("np-mode-marca").click();
  await page.getByTestId("np-name").fill("Acme");
  await page.getByTestId("np-font-heading").selectOption({ label: "Clásica con serifa (Georgia)" });
  await page.getByTestId("np-create").click();
  d = await doc(page);
  expect(d.brand.name).toBe("Acme");
  expect(d.brand.fonts.heading).toContain("Georgia");
  expect(errors).toEqual([]);
});

test("Video a 29,97 fps con audio mono de 44,1 kHz: el archivo exportado cuadra imagen y sonido", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await openDialog(page);
  await page.getByTestId("np-mode-video").click();
  await page.getByTestId("np-size-hd720").click();
  await page.getByTestId("np-fps").selectOption({ label: "29,97 fps" });
  await page.getByTestId("np-pro").click();
  await page.getByTestId("np-rate-44100").click();
  await page.getByTestId("np-channels-1").click();
  await page.getByTestId("np-create").click();
  expect(await doc(page)).toMatchObject({ setup: { audio: { sampleRate: 44100, channels: 1 } }, timeline: { fps: 30000 / 1001 } });

  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    const E: any = await import(/* @vite-ignore */ "/src/video/export.ts");
    const MB: any = await import(/* @vite-ignore */ "/@id/mediabunny");
    // 60 s de tono, para que un desfase acumulado se note.
    const rate = 8000,
      n = rate * 60;
    const dv = new DataView(new ArrayBuffer(44 + n * 2));
    const w = (o: number, t: string) => [...t].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF");
    dv.setUint32(4, 36 + n * 2, true);
    w(8, "WAVEfmt ");
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    w(36, "data");
    dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), true);
    const item = await M.importMediaFile(new File([dv.buffer], "tono.wav", { type: "audio/wav" }));
    (window as any).__video.edit("Añadir audio", (v: any) => {
      const x = D.addMedia(v, item);
      return D.placeClip(x, x.tracks.find((t: any) => t.kind === "audio").id, D.newMediaClip(item, 0));
    });
    const res = await E.exportVideo((window as any).__studio.useApp.getState().doc, { height: 90, quality: "media", audioOnly: false });
    const wav = new DataView(
      await (
        await E.exportVideo((window as any).__studio.useApp.getState().doc, { height: 0, quality: "media", audioOnly: true })
      ).blob.arrayBuffer(),
    );
    const input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BlobSource(res.blob) });
    const v = await input.getPrimaryVideoTrack(),
      a = await input.getPrimaryAudioTrack();
    const stats = await v.computePacketStats();
    return {
      ext: res.ext,
      count: stats.packetCount,
      fps: stats.averagePacketRate,
      vdur: await v.computeDuration(),
      adur: await a.computeDuration(),
      rate: a.sampleRate,
      channels: a.numberOfChannels,
      codec: await a.getCodec(),
      wavChannels: wav.getUint16(22, true),
      wavRate: wav.getUint32(24, true),
    };
  }, DOC);
  expect(out.count).toBe(Math.round((60 * 30000) / 1001));
  expect(out.fps).toBeCloseTo(30000 / 1001, 2);
  expect(Math.abs(out.vdur - out.adur)).toBeLessThan(0.07); // un fotograma y el relleno del códec de audio
  expect([out.wavRate, out.wavChannels]).toEqual([44100, 1]);
  expect(out.channels).toBe(1);
  expect(out.rate).toBe(out.codec === "opus" ? 48000 : 44100); // Opus (sin AAC en el equipo) siempre trabaja a 48 kHz
  expect(errors).toEqual([]);
});

test("Contenido: medidas, orientación y fondo propios en publicación e ícono", async ({ page }) => {
  const errors = await openDialog(page);
  await page.getByTestId("np-mode-contenido").click();
  await page.getByTestId("np-w").fill("900");
  await page.getByTestId("np-h").fill("600");
  await page.getByTestId("np-portrait").click();
  await page.getByTestId("np-bg-black").click();
  await page.getByTestId("np-create").click();
  let d = await doc(page);
  expect([d.artboards[0].width, d.artboards[0].height, d.background]).toEqual([600, 900, "#000000"]);

  await page.locator("header.topbar .brand").click();
  await page.getByTestId("home-create-open").click();
  await page.getByTestId("np-mode-contenido").click();
  await page.getByTestId("np-kind-icon").click();
  await page.getByTestId("np-side").fill("512");
  await page.getByTestId("np-create").click();
  d = await doc(page);
  expect([d.artboards[0].width, d.artboards[0].height]).toEqual([512, 512]);
  expect(errors).toEqual([]);
});

test("Barra superior: los botones de la derecha se compactan antes de esconder un modo", async ({ page }) => {
  for (const size of [
    { width: 1600, height: 1000 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    await boot(page);
    await createFromHome(page);
    await expect(page.locator("nav.switcher button[data-ws]")).toHaveCount(8);
    await expect(page.getByRole("button", { name: "Guardar", exact: true })).toBeVisible();
    await expect(page.getByTestId("project-settings-open")).toBeVisible();
  }
});
