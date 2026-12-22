import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: invertir, remapeo de tiempo con curva y envolvente de volumen", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 320, height: 180 }), "video");
    const item = {
      id: "m1",
      kind: "video",
      name: "falso.mp4",
      mime: "video/mp4",
      duration: 10,
      width: 320,
      height: 180,
      hasAudio: true,
      size: 1,
    };
    (window as any).__video.edit("Añadir", (v: any) => {
      const w = D.addMedia(v, item);
      return D.placeClip(w, w.tracks[0].id, D.newMediaClip(item, 0));
    });
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
    (window as any).__video.useVideo.setState({ selected: [id] });
  }, DOC);
  const clip = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0]);

  // Invertir con el botón y con la tecla R.
  await page.getByTestId("reverse").click();
  await expect.poll(async () => (await clip()).reverse).toBe(true);
  await page.keyboard.press("r");
  await expect.poll(async () => (await clip()).reverse).toBeUndefined();

  // Rampa de velocidad: aparece el editor y se arrastra un punto.
  await page.getByTestId("curve-ramp-up").click();
  await expect.poll(async () => (await clip()).curve?.length).toBe(2);
  const h = page.getByTestId("curve-handle-0");
  await expect(h).toBeVisible();
  // hover() espera a que el tirador deje de moverse (el panel se anima al abrir) y a que nada lo tape.
  await h.hover();
  const b = (await h.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 30, { steps: 4 });
  await page.mouse.up();
  const c1 = await clip();
  expect(c1.curve[0][1]).toBeGreaterThan(0.2);
  expect(c1.duration).toBe(10);
  await page.getByTestId("curve-linear").click();
  await expect.poll(async () => (await clip()).curve).toBeUndefined();

  // Envolvente de volumen: activar animación y poner un segundo valor en otro instante.
  await page.getByTestId("anim-volume").click();
  await expect.poll(async () => (await clip()).keys?.volume?.length).toBe(1);
  await page.evaluate(() => (window as any).__video.player.seek(5));
  await page.getByTestId("key-volume").click();
  await expect.poll(async () => (await clip()).keys?.volume?.length).toBe(2);

  // Guardar y reabrir no pierde nada.
  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const c = D.getVideo(D.parseDocument(D.serializeDocument(d))).tracks[0].clips[0];
    return { vol: c.keys.volume.length };
  }, DOC);
  expect(back.vol).toBe(2);
  expect(errors).toEqual([]);
});
