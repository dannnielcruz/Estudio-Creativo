import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: analiza un clip tembloroso y lo estabiliza", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await boot(page);
  const W = 160,
    H = 90,
    FPS = 15,
    N = 30;
  // temblor conocido (px): oscila alrededor de un punto
  const jitter = Array.from({ length: N }, (_, i) => [
    Math.round(4 * Math.sin(i * 2.1) + 2 * Math.cos(i * 4.7)),
    Math.round(3 * Math.cos(i * 1.7)),
  ]);
  const info = await page.evaluate(
    async ([DOC, W, H, FPS, N, jitter]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const MB: any = await import(/* @vite-ignore */ "/@id/mediabunny");
      const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
      const st = (window as any).__studio.useApp.getState();
      await st.openDocument(D.createDocument({ width: 320, height: 180 }), "video");
      // textura con detalle, dibujada con desplazamiento por fotograma
      const tex = document.createElement("canvas");
      tex.width = W + 40;
      tex.height = H + 40;
      const tg = tex.getContext("2d")!;
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      tg.fillStyle = "#777";
      tg.fillRect(0, 0, tex.width, tex.height);
      for (let i = 0; i < 260; i++) {
        tg.fillStyle = `hsl(${Math.floor(rnd() * 360)} 70% ${30 + rnd() * 40}%)`;
        const s = 4 + rnd() * 14;
        tg.fillRect(rnd() * tex.width, rnd() * tex.height, s, s);
      }
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const g = cv.getContext("2d")!;
      const target = new MB.BufferTarget();
      const out = new MB.Output({ format: new MB.WebMOutputFormat(), target });
      const src = new MB.CanvasSource(cv, { codec: "vp8", bitrate: 4_000_000 });
      out.addVideoTrack(src, { frameRate: FPS });
      await out.start();
      for (let i = 0; i < N; i++) {
        g.drawImage(tex, 20 + (jitter as number[][])[i][0], 20 + (jitter as number[][])[i][1], W, H, 0, 0, W, H);
        await src.add(i / FPS, 1 / FPS);
      }
      await out.finalize();
      const file = new File([target.buffer], "temblor.webm", { type: "video/webm" });
      const item = await M.importMediaFile(file);
      (window as any).__video.edit("Añadir", (v: any) => {
        const w = D.addMedia(v, item);
        return D.placeClip(w, w.tracks[0].id, D.newMediaClip(item, 0));
      });
      const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
      (window as any).__video.useVideo.setState({ selected: [id] });
      return { duration: item.duration, kind: item.kind };
    },
    [DOC, W, H, FPS, N, jitter] as const,
  );
  expect(info.kind).toBe("video");
  expect(info.duration).toBeGreaterThan(1.5);

  await page.getByRole("button", { name: /^Estabilizar/ }).click();
  await page.getByTestId("stab-run").click();
  await expect
    .poll(
      () => page.evaluate(() => !!(window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].stabilize),
      { timeout: 90_000 },
    )
    .toBe(true);
  const st = await page.evaluate(
    () => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].stabilize,
  );
  expect(st.crop).toBe(true);
  expect(st.track.x.length).toBeGreaterThan(20);
  // (el contenido se mueve al revés que el recorte de la textura) el recorrido medido sigue al temblor inyectado (error medio < 1.5 px del ancho de 160 px)
  const n = Math.min(st.track.x.length, N);
  let err = 0;
  for (let i = 0; i < n; i++)
    err += Math.abs(st.track.x[i] * W + (jitter[i][0] - jitter[0][0])) + Math.abs(st.track.y[i] * H + (jitter[i][1] - jitter[0][1]));
  expect(err / n / 2).toBeLessThan(1.5);
  await expect(page.getByTestId("stab-shake")).toBeVisible();

  // con el suavizado al máximo la corrección cancela casi todo el temblor; sin suavizado no hace nada
  const corr = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const c = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].stabilize;
    const rms = (s: number) => {
      let a = 0;
      for (let i = 0; i < 25; i++) {
        const r = D.stabCorrection({ ...c, smooth: s }, c.track.t0 + i * c.track.step);
        a += r.x * r.x + r.y * r.y;
      }
      return Math.sqrt(a / 25);
    };
    return { none: rms(0), full: rms(100), zoom: D.stabZoom({ ...c, smooth: 100 }) };
  }, DOC);
  expect(corr.none).toBeLessThan(1e-6);
  expect(corr.full).toBeGreaterThan(0.005);
  expect(corr.zoom).toBeGreaterThan(1.02);

  // se guarda y se abre
  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    return D.parseDocument(D.serializeDocument(doc)).timeline.tracks.flatMap((t: any) => t.clips)[0].stabilize?.track.x.length;
  }, DOC);
  expect(back).toBe(st.track.x.length);

  // quitar la estabilización con deshacer
  await page.getByText("Quitar estabilización").click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].stabilize),
    )
    .toBeUndefined();
  expect(errors.filter((e) => !/favicon|WebGL|GPU|Mediabunny was loaded twice/i.test(e))).toEqual([]);
});
