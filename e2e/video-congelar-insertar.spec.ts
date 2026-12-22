import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: congelar fotograma e insertar con ondulación", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 320, height: 180 }), "video");
    // Un video real de ~1,5 s grabado desde un lienzo (VP8/WebM).
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 180;
    const g = c.getContext("2d")!;
    const rec = new MediaRecorder(c.captureStream(20), { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    rec.start();
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `hsl(${i * 12},80%,50%)`;
      g.fillRect(0, 0, 320, 180);
      await new Promise((r) => setTimeout(r, 50));
    }
    rec.stop();
    await done;
    const item = await M.importMediaFile(new File(chunks, "prueba.webm", { type: "video/webm" }));
    item.duration = 10; // la duración de un WebM grabado no viene en el contenedor
    (window as any).__video.edit("Añadir", (v: any) => {
      const w = D.addMedia(v, item);
      return D.placeClip(w, w.tracks[0].id, D.newMediaClip(item, 0));
    });
  }, DOC);
  const clips = () =>
    page.evaluate(() =>
      (window as any).__studio.useApp
        .getState()
        .doc.timeline.tracks.flatMap((t: any) => t.clips)
        .sort((a: any, b: any) => a.start - b.start)
        .map((c: any) => ({ start: c.start, duration: c.duration, mediaId: c.mediaId })),
    );
  await expect.poll(async () => (await clips()).length).toBe(1);

  // Cabezal a los 4 s y congelar (tecla F).
  await page.evaluate(() => (window as any).__video.player.seek(4));
  await page.getByTestId("freeze").click();
  await expect.poll(async () => (await clips()).length, { timeout: 15000 }).toBe(3);
  const c = await clips();
  expect(c[0]).toMatchObject({ start: 0, duration: 4 });
  expect(c[1]).toMatchObject({ start: 4, duration: 2 });
  expect(c[1].mediaId).not.toBe(c[0].mediaId);
  expect(c[2]).toMatchObject({ start: 6, duration: 6 });
  const still = await page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    const t = d.timeline.tracks.flatMap((x: any) => x.clips).find((x: any) => x.start === 4);
    return d.timeline.media[t.mediaId].kind;
  });
  expect(still).toBe("image");

  // Deshacer deja el clip entero otra vez.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await clips()).length).toBe(1);
  expect(errors).toEqual([]);
});
