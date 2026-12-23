import { expect, test, type Page } from "@playwright/test";
import { readFileSync, statSync } from "node:fs";

/** Reel: efectos propios sobre la línea de tiempo y exportación real (ADR 0065). */
async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__studio);
  await page.evaluate(() =>
    (window as any).__studio.useApp.getState().newProject({ name: "Reel", width: 640, height: 360, background: "#ffffff" }, "video"),
  );
  await page.waitForSelector('[data-testid="video-canvas"]');
}

/** Fondo, música con un clic cada 0,5 s y un GIF rojo/azul. */
async function media(page: Page) {
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 568;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2b5876";
    g.fillRect(0, 0, 320, 568);
    const img = new File([await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"))], "Fondo.png", { type: "image/png" });
    const rate = 8000,
      data = new Int16Array(rate * 4);
    for (let t = 0.25; t < 4; t += 0.5)
      for (let i = 0; i < 600; i++) data[Math.round(t * rate) + i] = Math.sin(i / 3) * (1 - i / 600) * 28000;
    const h = new DataView(new ArrayBuffer(44));
    const s = (o: number, x: string) => [...x].forEach((ch, i) => h.setUint8(o + i, ch.charCodeAt(0)));
    s(0, "RIFF");
    h.setUint32(4, 36 + data.byteLength, true);
    s(8, "WAVEfmt ");
    h.setUint32(16, 16, true);
    h.setUint16(20, 1, true);
    h.setUint16(22, 1, true);
    h.setUint32(24, rate, true);
    h.setUint32(28, rate * 2, true);
    h.setUint16(32, 2, true);
    h.setUint16(34, 16, true);
    s(36, "data");
    h.setUint32(40, data.byteLength, true);
    const wav = new File([h.buffer, data.buffer], "Ritmo.wav", { type: "audio/wav" });
    const m: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    await m.importFiles([img, wav], { addToTimeline: true, at: 0 });
  });
}

const clips = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips));
const select = (page: Page, id: string) =>
  page.evaluate(async (i) => {
    const m: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    m.useVideo.setState({ selected: [i] });
  }, id);

test.describe("Video · reels", () => {
  test("vertical, palabra por palabra, golpes, punch-in, sticker y exportación", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await start(page);
    await page.getByTestId("reel-format").click();
    await expect.poll(() => page.evaluate(() => (window as any).__studio.useApp.getState().doc.height)).toBe(1920);
    await page.getByTestId("guides").selectOption("tt-video");
    await expect(page.getByTestId("safe-guides")).toBeVisible();
    await media(page);
    // los medios van uno tras otro: la música se trae al inicio
    let all = await clips(page);
    const music = all.find((c: any) => c.name === "Ritmo"),
      fondo = all.find((c: any) => c.name === "Fondo");
    await page.evaluate(async (id) => {
      const m: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
      m.patchClip(id, { start: 0 });
    }, music.id);

    await select(page, music.id);
    await page.getByTestId("beats-find").click();
    await expect(page.getByTestId("beats-cut")).toBeVisible();
    await expect(page.getByTestId("music-note")).toBeVisible();

    await select(page, fondo.id);
    await page.locator(".vid-right").getByRole("button", { name: "Zoom y punch-in" }).click();
    await page.getByTestId("zoom-in").click();
    await page.getByTestId("play").click();
    await page.getByTestId("play").click();

    await select(page, music.id);
    await page.getByTestId("beats-every").selectOption("2");
    await page.getByTestId("beats-cut").click();
    all = await clips(page);
    expect(all.filter((c: any) => c.name === "Fondo").length).toBeGreaterThan(2);

    await page.getByTestId("tab-titles").click();
    await page.getByTestId("title-preset").first().click();
    await page.getByTestId("title-text").fill("uno dos tres");
    await page.getByTestId("caption-anim").selectOption("resaltar");
    await expect(page.getByTestId("caption-timing")).toContainText("aproximados");

    await page.getByTestId("tab-stickers").click();
    await page.getByTestId("sticker-estrella").click();
    await expect.poll(async () => (await clips(page)).some((c: any) => c.name === "Estrella" && c.enter?.type === "salto")).toBe(true);

    // exportación real con todos los efectos
    await page.getByTestId("export").click();
    const dl = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByTestId("export-start").click();
    const file = await dl;
    const path = test.info().outputPath(file.suggestedFilename());
    await file.saveAs(path);
    expect(statSync(path).size).toBeGreaterThan(20_000);
    const head = readFileSync(path).subarray(0, 12).toString("latin1");
    expect(head.includes("ftyp") || head.startsWith("\x1a\x45")).toBe(true);
    expect(errors).toEqual([]);
  });

  test("un GIF animado avanza de cuadro", async ({ page }) => {
    await start(page);
    const colors = await page.evaluate(async () => {
      const hex =
        "474946383961 0100 0100 80 00 00 ff0000 0000ff 21f904 04 3200 00 00 2c 0000 0000 0100 0100 00 02 02 4401 00 21f904 04 3200 00 00 2c 0000 0000 0100 0100 00 02 02 4c01 00 3b".replace(
          / /g,
          "",
        );
      const bytes = new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
      const store: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
      const item = await store.importMediaFile(new File([bytes], "a.gif", { type: "image/gif" }));
      await store.loadImageFor(item.id);
      return [0, 0.6].map((t) => {
        const c = document.createElement("canvas");
        c.width = c.height = 1;
        const g = c.getContext("2d")!;
        g.drawImage(store.imageFor(item.id, t), 0, 0);
        return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      });
    });
    expect(colors).toEqual([
      [255, 0, 0],
      [0, 0, 255],
    ]);
  });
});

test.describe("Video · reels en tablet vertical", () => {
  test.use({ viewport: { width: 924, height: 1480 }, hasTouch: true });
  test("con un panel abierto el video se ve entero y las pestañas no se cortan", async ({ page }) => {
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => (window as any).__studio);
    await page.evaluate(() =>
      (window as any).__studio.useApp.getState().newProject({ name: "Reel", width: 1080, height: 1920, background: "#ffffff" }, "video"),
    );
    for (const side of ["right", "left"] as const) {
      await page.getByTestId("handle-" + side).click();
      await expect
        .poll(() =>
          page.evaluate((s) => {
            const video = document.querySelector('[data-testid="video-screen"]')!.getBoundingClientRect();
            const panel = document.querySelector(s === "left" ? ".vid-left" : ".vid-right")!.getBoundingClientRect();
            return s === "left" ? video.left - panel.right : panel.left - video.right;
          }, side),
        )
        .toBeGreaterThanOrEqual(0);
      if (side === "left")
        expect(await page.locator(".vid-tabs button").evaluateAll((b) => b.filter((x) => x.scrollWidth > x.clientWidth + 1).length)).toBe(
          0,
        );
      await page.waitForTimeout(600);
      // abierto, el asa se oculta (se cierra tocando fuera); aquí se cierra por código
      await page.getByTestId("handle-" + side).dispatchEvent("click");
    }
  });
});
