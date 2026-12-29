import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: seguir un punto y pegarle un título", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const MB: any = await import(/* @vite-ignore */ "/@id/mediabunny");
    const M: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "video");
    // Un tablero pequeño que va de (160, 180) a (480, 180) en 2 s sobre gris.
    const cv = document.createElement("canvas");
    cv.width = 640;
    cv.height = 360;
    const g = cv.getContext("2d")!;
    const target = new MB.BufferTarget();
    const out = new MB.Output({ format: new MB.WebMOutputFormat(), target });
    const video = new MB.CanvasSource(cv, { codec: "vp8", bitrate: 2_000_000 });
    out.addVideoTrack(video, { frameRate: 15 });
    await out.start();
    for (let i = 0; i < 30; i++) {
      g.fillStyle = "#667";
      g.fillRect(0, 0, 640, 360);
      const x = 160 + (320 * i) / 29;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          g.fillStyle = (a + b * 3) % 2 ? "#fff" : "#000";
          g.fillRect(x - 20 + a * 10, 160 + b * 10, 10, 10);
        }
      await video.add(i / 15, 1 / 15);
    }
    await out.finalize();
    const item = await M.importMediaFile(new File([target.buffer], "t.webm", { type: "video/webm" }));
    (window as any).__video.edit("Medios", (v: any) => {
      const p = D.addMedia(v, item);
      const tracks = p.tracks.filter((t: any) => t.kind === "video");
      const title = { ...D.newTitleClip(0, 2), y: -60 };
      const upper = tracks[1]
        ? p.tracks.map((t: any) => (t.id === tracks[1].id ? { ...t, clips: [title] } : t))
        : [...p.tracks, { ...tracks[0], id: "arriba", clips: [title] }];
      return { ...p, tracks: upper.map((t: any) => (t.id === tracks[0].id ? { ...t, clips: [D.newMediaClip(item, 0)] } : t)) };
    });
  }, DOC);

  await page.locator(".clip.video").first().click();
  await page.getByRole("button", { name: "Seguimiento" }).click();
  await page.getByTestId("track-start").click();
  const box = (await page.getByTestId("track-pick").boundingBox())!;
  await page.mouse.click(box.x + box.width * (160 / 640), box.y + box.height * 0.5);
  await expect(page.getByTestId("track-apply")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("track-mark")).toBeVisible();
  await page.getByTestId("track-apply").click();
  const keys = await page.evaluate(() => {
    const clips = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips);
    const c = clips.find((q: any) => q.kind === "title");
    const m = clips.find((q: any) => q.kind === "media");
    return { x: c.keys?.x ?? [], y: c.keys?.y ?? [], lost: m.tracker.lost };
  });
  expect(keys.lost).toBe(0);
  expect(keys.x.length).toBeGreaterThan(1);
  // Va 320 px a la derecha conservando su altura sobre el punto.
  expect(keys.x.at(-1).v - keys.x[0].v).toBeGreaterThan(300);
  expect(keys.x.at(-1).v - keys.x[0].v).toBeLessThan(340);
  expect(Math.abs(keys.y.at(-1).v + 60)).toBeLessThan(8);
  expect(errors.filter((e: string) => !e.includes("Mediabunny was loaded twice"))).toEqual([]);
});
