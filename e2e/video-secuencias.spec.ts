import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

test("Video: agrupar en secuencia, editar dentro, salir y deshacer", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "video");
    (window as any).__video.edit("Títulos", (v: any) => {
      const t = v.tracks.find((x: any) => x.kind === "video");
      const a = D.newTitleClip(0, 2),
        b = D.newTitleClip(2, 2);
      return { ...v, tracks: v.tracks.map((x: any) => (x.id === t.id ? { ...x, clips: [a, b] } : x)) };
    });
  }, DOC);
  const state = () =>
    page.evaluate(() => {
      const tl = (window as any).__studio.useApp.getState().doc.timeline;
      return {
        clips: tl.tracks.flatMap((t: any) => t.clips.map((c: any) => ({ kind: c.kind, start: c.start, duration: c.duration }))),
        depth: tl.seqPath?.length ?? 0,
        sequences: tl.sequences?.length ?? 0,
      };
    });

  const clips = page.locator(".clip");
  await clips.nth(0).click();
  await clips.nth(1).click({ modifiers: ["Shift"] });
  await page.getByTestId("nest").click();
  await expect(page.locator(".clip.sequence")).toHaveCount(1);
  expect((await state()).clips).toEqual([{ kind: "sequence", start: 0, duration: 4 }]);

  await page.locator(".clip.sequence").dblclick();
  await expect(page.getByTestId("seq-back")).toBeVisible();
  await expect(clips).toHaveCount(2);
  expect((await state()).depth).toBe(1);
  await page.getByTestId("seq-back").click();
  await expect(page.locator(".clip.sequence")).toHaveCount(1);
  expect((await state()).depth).toBe(0);

  await page.locator(".clip.sequence").click();
  await page.getByTestId("seq-unnest").click();
  await expect(clips).toHaveCount(2);
  expect((await state()).clips.map((c: any) => c.kind)).toEqual(["title", "title"]);
  expect(errors).toEqual([]);
});
