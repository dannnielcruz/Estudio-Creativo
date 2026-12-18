import { expect, test } from "@playwright/test";
import { boot, DOC } from "./helpers";

test("Video y Motion comparten fotogramas clave, historial y exportación", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
  }, DOC);
  const clip = () =>
    page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0] ?? null);

  await page.click('[data-testid="tab-titles"]');
  await page.locator('[data-testid="title-preset"]').first().click();
  await expect.poll(async () => (await clip())?.kind).toBe("title");
  await page.click('[data-testid="anim-opacity"]');
  await expect.poll(async () => (await clip()).keys?.opacity?.length).toBe(1);
  const c = await clip();
  await page.evaluate((t) => (window as any).__video.player.seek(t), c.start + 2);
  await page.click('[data-testid="key-opacity"]');
  await expect.poll(async () => (await clip()).keys.opacity.length).toBe(2);

  // Cambiar a Motion conserva el clip; deshacer allí revierte lo hecho en Video.
  await page.locator("nav.switcher button.ws-tab", { hasText: "Motion" }).click();
  expect((await clip()).keys.opacity.length).toBe(2);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await clip()).keys.opacity.length).toBe(1);
  await page.evaluate(() => (window as any).__studio.useApp.getState().redo());

  // Motion: capa animada y exportación a WebM/GIF/Lottie
  await page
    .getByRole("button", { name: /Rectángulo/ })
    .first()
    .click();
  await expect.poll(() => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length)).toBe(1);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const id = st.doc.layers[0].id;
    st.commit("anim", (d: any) => D.setPropValue(D.toggleAnimated(d, null, id, "x", 0), null, id, "x", 300, 2));
  }, DOC);
  const sizes = await page.evaluate(async (DOC) => {
    const { exportMotion } = await import(/* @vite-ignore */ "/src/motion/motionExport.ts");
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const comp = D.activeComp(D.getMotion(doc));
    const out: Record<string, number | string> = {};
    for (const k of ["webm", "gif", "lottie"]) {
      try {
        out[k] = (await exportMotion(k, doc, { ...comp, duration: 1, fps: 10 }, { scale: 0.25, onProgress() {} })).blob.size;
      } catch (e) {
        out[k] = String((e as Error).message);
      }
    }
    return out;
  }, DOC);
  expect(sizes.webm).toBeGreaterThan(500);
  expect(sizes.gif).toBeGreaterThan(100);
  expect(typeof sizes.lottie).toBe("number");
  expect(errors).toEqual([]);
});
