import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: exportar solo el audio (WAV) y elegir tasa de video", async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    const E: any = await import(/* @vite-ignore */ "/src/video/export.ts");
    const st = (window as any).__studio.useApp.getState();
    await st.openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
    // WAV de 1 s, 440 Hz, mono a 8 kHz generado aquí mismo.
    const rate = 8000,
      n = rate;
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
      const track = x.tracks.find((t: any) => t.kind === "audio");
      return D.placeClip(x, track.id, D.newMediaClip(item, 0));
    });
    const out = await E.exportVideo((window as any).__studio.useApp.getState().doc, { height: 0, quality: "alta", audioOnly: true });
    const bytes = new Uint8Array(await out.blob.arrayBuffer());
    let peak = 0;
    const view = new DataView(bytes.buffer);
    for (let i = 44; i + 1 < bytes.length; i += 2) peak = Math.max(peak, Math.abs(view.getInt16(i, true)));
    return {
      ext: out.ext,
      head: String.fromCharCode(...bytes.slice(0, 4)) + String.fromCharCode(...bytes.slice(8, 12)),
      size: bytes.length,
      rate: view.getUint32(24, true),
      peak,
    };
  }, DOC);
  expect(r.ext).toBe("wav");
  expect(r.head).toBe("RIFFWAVE");
  expect(r.rate).toBe(48000);
  expect(r.size).toBeGreaterThan(44 + 48000 * 4 * 0.9);
  expect(r.peak).toBeGreaterThan(3000);

  await page.evaluate(() => (window as any).__video.useVideo.setState({ exportOpen: true }));
  await expect(page.getByTestId("export-bitrate")).toBeVisible();
  await page.getByTestId("export-audio-only").check();
  await expect(page.getByTestId("export-bitrate")).toBeDisabled();
  expect(errors).toEqual([]);
});
