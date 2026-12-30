import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: reducir el ruido de un clip baja el siseo en la exportación y suena en la vista previa", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "video");
    // 2 s: siseo solo y después un tono con el mismo siseo.
    const rate = 16000,
      n = rate * 2;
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
    let seed = 5;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      const hiss = (seed / 2147483647 - 0.5) * 2000;
      const tone = i < rate ? 0 : Math.sin((2 * Math.PI * 440 * i) / rate) * 9000;
      dv.setInt16(44 + i * 2, Math.round(hiss + tone), true);
    }
    const item = await M.importMediaFile(new File([dv.buffer], "voz.wav", { type: "audio/wav" }));
    (window as any).__video.edit("Añadir audio", (v: any) => {
      const x = D.addMedia(v, item);
      return D.placeClip(x, x.tracks.find((t: any) => t.kind === "audio").id, D.newMediaClip(item, 0));
    });
  }, DOC);

  /** Nivel del siseo (primer segundo) y del tono (segundo) en lo exportado. */
  const levels = () =>
    page.evaluate(async () => {
      const E: any = await import(/* @vite-ignore */ "/src/video/export.ts");
      const out = await E.exportVideo((window as any).__studio.useApp.getState().doc, { height: 0, quality: "alta", audioOnly: true });
      const view = new DataView(await out.blob.arrayBuffer());
      const rms = (from: number, to: number) => {
        let s = 0,
          n = 0;
        for (let f = Math.floor(from * 48000); f < to * 48000; f++, n++) s += view.getInt16(44 + f * 4, true) ** 2;
        return Math.sqrt(s / n);
      };
      return { hiss: rms(0.2, 0.8), tone: rms(1.2, 1.8) };
    });
  const before = await levels();

  await page.locator(".clip").first().click();
  const slider = page.getByRole("slider", { name: "Reducir ruido (%)" });
  if (!(await slider.isVisible())) await page.getByRole("button", { name: "Audio", exact: true }).click();
  await slider.fill("80");
  await slider.blur();
  const after = await levels();
  expect(after.hiss).toBeLessThan(before.hiss / 3);
  expect(after.tone).toBeGreaterThan(before.tone * 0.8);

  // La vista previa prepara el sonido limpio y avanza sin errores.
  await page.keyboard.press("Space");
  await page.waitForTimeout(1200);
  await page.keyboard.press("Space");
  expect(errors).toEqual([]);
});
