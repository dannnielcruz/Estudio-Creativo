import { expect, test, type Page } from "@playwright/test";
import { DOC, boot } from "./helpers";

test.use({
  launchOptions: {
    args: ["--autoplay-policy=no-user-gesture-required"],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

/** Proyecto con un tono de 3 s (mono) en la primera pista de audio y en la primera de video. */
async function setup(page: Page) {
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    const st = (window as any).__studio.useApp.getState();
    await st.openDocument(D.createDocument({ width: 640, height: 360 }), "video");
    const rate = 8000,
      n = rate * 3;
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
    for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 16000), true);
    const item = await M.importMediaFile(new File([dv.buffer], "tono.wav", { type: "audio/wav" }));
    (window as any).__video.edit("Añadir audio", (v: any) => {
      const x = D.addMedia(v, item);
      return D.placeClip(x, x.tracks.find((t: any) => t.name === "A1").id, D.newMediaClip(item, 0));
    });
  }, DOC);
}

/** Pico izquierdo y derecho (0..1) de la mezcla exportada. */
const exported = (page: Page) =>
  page.evaluate(async () => {
    const E: any = await import(/* @vite-ignore */ "/src/video/export.ts");
    const out = await E.exportVideo((window as any).__studio.useApp.getState().doc, { height: 0, quality: "alta", audioOnly: true });
    const view = new DataView(await out.blob.arrayBuffer());
    const peak = [0, 0];
    for (let i = 44; i + 3 < view.byteLength; i += 4)
      for (const c of [0, 1]) peak[c] = Math.max(peak[c], Math.abs(view.getInt16(i + c * 2, true)) / 32767);
    return peak as [number, number];
  });

/** Picos de la vista previa mientras suena, leídos de los medidores de la pista A1 y del general. */
async function preview(page: Page) {
  await page.evaluate(() => (window as any).__video.player.seek(0));
  await page.evaluate(() => (window as any).__video.player.play(1, 1));
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.find((t: any) => t.name === "A1").id;
    const p = (window as any).__video.player;
    return { track: p.level(id) as [number, number], master: p.level() as [number, number] };
  });
  await page.evaluate(() => (window as any).__video.player.pause());
  return r;
}

const strip = (page: Page, name: string) => page.locator(`[data-strip="${name}"]`);
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.02);

test("mezclador: volumen, balance, silenciar, solo y general suenan igual en la vista previa y al exportar", async ({ page }) => {
  const errors = await boot(page);
  await setup(page);
  const base = await exported(page);
  // Sin tocar nada suena igual que antes de existir el mezclador: el tono sale con su nivel por los dos lados.
  near(base[0], 16000 / 32767);
  near(base[1], base[0]);
  const live = await preview(page);
  near(live.track[0], base[0]);
  near(live.master[1], base[1]);

  await page.getByTestId("mixer-toggle").click();
  await expect(page.getByTestId("mixer")).toBeVisible();
  await expect(page.getByTestId("mix-strip")).toHaveCount(4);

  await strip(page, "A1").getByTestId("mix-volume").fill("50");
  await strip(page, "A1").getByTestId("mix-volume").blur();
  near((await exported(page))[0], base[0] / 2);
  near((await preview(page)).track[0], base[0] / 2);

  await strip(page, "A1").getByTestId("mix-pan").fill("-100");
  await strip(page, "A1").getByTestId("mix-pan").blur();
  const left = await exported(page);
  expect(left[1]).toBeLessThan(0.01);
  const liveLeft = await preview(page);
  near(liveLeft.master[0], left[0]);
  expect(liveLeft.master[1]).toBeLessThan(0.01);

  // Solo en otra pista: esta calla. Silenciar el general calla todo.
  await strip(page, "A2").getByTestId("mix-solo").click();
  await expect(strip(page, "A1")).toHaveClass(/silenced/);
  expect((await preview(page)).master[0]).toBeLessThan(0.01);
  await strip(page, "A2").getByTestId("mix-solo").click();
  await page.getByTestId("mix-master").getByTestId("mix-mute").click();
  expect((await exported(page))[0]).toBeLessThan(0.01);
  expect((await preview(page)).master[0]).toBeLessThan(0.01);
  await page.getByTestId("mix-master").getByTestId("mix-mute").click();

  await page.getByTestId("mix-master").getByTestId("mix-volume").fill("200");
  await page.getByTestId("mix-master").getByTestId("mix-volume").blur();
  near((await exported(page))[0], base[0]);

  // Cada cambio es un paso de deshacer, y todo viaja en el proyecto.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  near((await exported(page))[0], base[0] / 2);
  const reopened = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const opened = await D.openProject((await D.writeProjectPackage(doc, {})).bytes);
    return opened.doc.timeline.tracks.find((t: any) => t.name === "A1");
  }, DOC);
  expect(reopened.volume).toBe(0.5);
  expect(reopened.pan).toBe(-1);
  expect(errors).toEqual([]);
});

test("capa de ajuste: el color cae sobre varios clips y solo mientras dura", async ({ page }) => {
  const errors = await boot(page);
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    const st = (window as any).__studio.useApp.getState();
    await st.openDocument(D.createDocument({ width: 640, height: 360 }), "video");
    const png = async (color: string) => {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 360;
      const x = c.getContext("2d")!;
      x.fillStyle = color;
      x.fillRect(0, 0, 640, 360);
      return new File([await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"))], color + ".png", { type: "image/png" });
    };
    const items = [await M.importMediaFile(await png("#c83232")), await M.importMediaFile(await png("#3232c8"))];
    let ids: string[] = [];
    (window as any).__video.edit("Fotos", (v: any) => {
      let x = v;
      items.forEach((item, i) => {
        x = D.addMedia(x, item);
        const clip = D.newMediaClip(item, i * 2, { duration: 2 });
        ids.push(clip.id);
        x = D.placeClip(x, x.tracks[0].id, clip);
      });
      return x;
    });
    return ids;
  }, DOC);

  const pixel = async (t: number) => {
    await page.evaluate((t) => (window as any).__video.player.seek(t), t);
    return page
      .getByTestId("video-canvas")
      .evaluate((c: HTMLCanvasElement) => [...c.getContext("2d")!.getImageData(c.width / 2, c.height / 2, 1, 1).data].slice(0, 3));
  };
  expect((await pixel(1))[0]).toBeGreaterThan(150);

  await page.evaluate((ids) => (window as any).__video.useVideo.setState({ selected: ids }), ids);
  await page.getByTestId("adjust-selection").click();
  const layer = await page.evaluate(() => {
    const tracks = (window as any).__studio.useApp.getState().doc.timeline.tracks;
    const i = tracks.findIndex((t: any) => t.clips.some((c: any) => c.kind === "adjust"));
    return { i, clip: tracks[i].clips.find((c: any) => c.kind === "adjust") };
  });
  expect(layer.i).toBe(1);
  expect([layer.clip.start, layer.clip.duration]).toEqual([0, 4]);

  // Saturación a −100: las dos fotos quedan grises.
  const sat = page.locator('[data-slider="saturation"] input');
  await sat.fill("-100");
  await sat.blur();
  for (const t of [1, 3]) {
    const [r, g, b] = await pixel(t);
    expect(Math.abs(r - b)).toBeLessThan(12);
    expect(Math.abs(r - g)).toBeLessThan(12);
  }
  // Acortada, el segundo clip recupera su color.
  await page.evaluate(
    (id) =>
      (window as any).__video.edit("Acortar", (v: any) => ({
        ...v,
        tracks: v.tracks.map((t: any) => ({ ...t, clips: t.clips.map((c: any) => (c.id === id ? { ...c, duration: 2 } : c)) })),
      })),
    layer.clip.id,
  );
  expect((await pixel(3))[2]).toBeGreaterThan(150);
  expect(errors).toEqual([]);
});
