import { expect, test } from "@playwright/test";
import { boot, DOC } from "./helpers";

test("Video: la velocidad del clip cambia su duración y sobrevive a guardar y abrir", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
    const item = {
      id: "m1",
      kind: "video",
      name: "demo.mp4",
      mime: "video/mp4",
      duration: 10,
      width: 1280,
      height: 720,
      hasAudio: true,
      size: 1,
    };
    (window as any).__video.edit("Añadir medio de prueba", (v: any) => {
      const w = D.addMedia(v, item);
      return D.placeClip(w, w.tracks[0].id, D.newMediaClip(item, 0));
    });
  }, DOC);
  const clip = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0]);
  await expect.poll(async () => (await clip())?.duration).toBe(10);

  await page.evaluate(() =>
    (window as any).__video.useVideo.setState({
      selected: [(window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id],
    }),
  );
  await page.click('[data-testid="speed-2"]');
  await expect.poll(async () => (await clip()).duration).toBe(5);
  expect((await clip()).speed).toBe(2);

  await page.click('[data-testid="speed-0.5"]');
  await expect.poll(async () => (await clip()).duration).toBe(20);

  // Deshacer vuelve a 2×; 1× quita el campo.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await clip()).duration).toBe(5);
  await page.click('[data-testid="speed-1"]');
  await expect.poll(async () => (await clip()).duration).toBe(10);
  expect((await clip()).speed).toBeUndefined();

  // Round-trip del documento (guardar y abrir) conserva la velocidad.
  await page.click('[data-testid="speed-4"]');
  const kept = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const { bytes } = await D.writeProjectPackage(doc, {});
    const back = await D.openProject(bytes);
    const c = back.doc.timeline.tracks.flatMap((t: any) => t.clips)[0];
    return { speed: c.speed, duration: c.duration };
  }, DOC);
  expect(kept).toEqual({ speed: 4, duration: 2.5 });
  expect(errors).toEqual([]);
});
