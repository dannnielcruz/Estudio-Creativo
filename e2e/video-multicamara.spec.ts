import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: multicámara sincronizada por sonido, cambio de cámara y proxies", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const MB: any = await import(/* @vite-ignore */ "/@id/mediabunny");
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    const st = (window as any).__studio.useApp.getState();
    await st.openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
    // Un mismo «evento» sonoro de 5 s: golpes irregulares. La cámara B empezó a grabar 1 s después que la A.
    const rate = 48000;
    const event = new Float32Array(rate * 5);
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 4.9; t += 0.08 + rnd() * 0.3) {
      const amp = 0.3 + rnd() * 0.7,
        from = Math.floor(t * rate);
      for (let i = 0; i < 2400 && from + i < event.length; i++) event[from + i] = amp * Math.sin(i * 0.3) * (1 - i / 2400);
    }
    const items = [];
    for (const [name, color, start] of [
      ["A.webm", "#ff0000", 0],
      ["B.webm", "#0000ff", 1],
    ] as const) {
      const cv = document.createElement("canvas");
      cv.width = 960;
      cv.height = 540;
      const g = cv.getContext("2d")!;
      const target = new MB.BufferTarget();
      const out = new MB.Output({ format: new MB.WebMOutputFormat(), target });
      const video = new MB.CanvasSource(cv, { codec: "vp8", bitrate: 800_000 });
      const audio = new MB.AudioBufferSource({ codec: "opus", bitrate: 96_000 });
      out.addVideoTrack(video, { frameRate: 10 });
      out.addAudioTrack(audio);
      await out.start();
      const buf = new AudioBuffer({ length: rate * 4, sampleRate: rate, numberOfChannels: 1 });
      buf.copyToChannel(event.slice(start * rate, (start + 4) * rate), 0);
      await audio.add(buf);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = color;
        g.fillRect(0, 0, 960, 540);
        await video.add(i / 10, 0.1);
      }
      await out.finalize();
      items.push(await M.importMediaFile(new File([target.buffer], name, { type: "video/webm" })));
    }
    (window as any).__video.edit("Medios", (v: any) => items.reduce((p: any, it: any) => D.addMedia(p, it), v));
  }, DOC);

  await page.getByTestId("multicam-open").click();
  await page.getByTestId("multicam-create").click();
  const clips = () =>
    page.evaluate(() =>
      (window as any).__studio.useApp
        .getState()
        .doc.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => ({ ...c, track: t.kind }))),
    );
  await expect.poll(async () => (await clips()).length).toBe(2);
  const made = (await clips()).find((c: any) => c.multicam);
  expect(made.multicam.angles[0].offset).toBeCloseTo(1, 1);
  expect(made.multicam.angles[1].offset).toBe(0);
  expect(made.volume).toBe(0);
  await expect(page.getByTestId("multicam-bar")).toBeVisible();

  // Tecla 2 a la mitad: corta y muestra la cámara B desde el mismo instante.
  await page.evaluate(async () => {
    const V: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    V.transport.goto(1.5);
  });
  await page.keyboard.press("2");
  const video = (await clips()).filter((c: any) => c.track === "video").sort((a: any, b: any) => a.start - b.start);
  expect(video.map((c: any) => c.multicam.active)).toEqual([0, 1]);
  expect(video[1].start).toBeCloseTo(1.5, 1);
  expect(video[1].in).toBeCloseTo(1.5, 1);
  const pixel = () =>
    page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="video-canvas"]')!;
      return Array.from(c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data);
    });
  await expect.poll(async () => (await pixel())[2]).toBeGreaterThan(200);

  await page.getByTestId("proxies-on").check();
  await expect(page.getByTestId("proxy-badge").first()).toHaveText("Proxy", { timeout: 90_000 });
  await expect(page.getByTestId("proxy-badge")).toHaveCount(2);
  await expect(page.getByTestId("proxy-badge").last()).toHaveText("Proxy", { timeout: 90_000 });
  await expect.poll(async () => (await pixel())[2]).toBeGreaterThan(200);
  // El aviso de «cargado dos veces» sale por importar mediabunny desde la prueba con otra ruta.
  expect(errors.filter((e) => !e.includes("Mediabunny was loaded twice"))).toEqual([]);
});
