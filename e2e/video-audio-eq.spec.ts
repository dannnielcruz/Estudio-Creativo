import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: ecualizador y balance del clip se editan, deshacen y se guardan", async ({ page }) => {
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

  const low = page.locator('[data-slider="fx-low"] input');
  await expect(low).toBeVisible();
  await low.fill("6");
  await low.press("ArrowRight"); // suelta: confirma
  await page.locator('[data-slider="fx-pan"] input').fill("-50");
  await page.locator('[data-slider="fx-pan"] input').press("ArrowRight");
  await expect.poll(async () => (await clip()).audioFx).toMatchObject({ low: 6 });
  expect((await clip()).audioFx.pan).toBeLessThan(0);
  // Compresor y medidor
  const comp = page.locator('[data-slider="fx-comp"] input');
  await comp.fill("60");
  await comp.press("ArrowRight");
  await expect.poll(async () => (await clip()).audioFx.comp).toBeGreaterThan(0.5);
  await expect(page.getByTestId("level-meter")).toBeVisible();

  // Guardar y reabrir conserva el ecualizador.
  const kept = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const back = D.parseDocument(D.serializeDocument((window as any).__studio.useApp.getState().doc));
    return back.timeline.tracks.flatMap((t: any) => t.clips)[0].audioFx;
  }, DOC);
  expect(kept.low).toBe(6);

  // Dejar todo en cero quita el campo.
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.undo();
    s.undo();
    s.undo();
  });
  await expect.poll(async () => (await clip()).audioFx).toBeUndefined();
  expect(errors).toEqual([]);
});
