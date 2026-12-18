import { expect, test } from "@playwright/test";
import { boot, DOC } from "./helpers";

const SRT = `\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\nHola <i>mundo</i>\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\nSegunda línea\r\ncon salto\r\n\r\nbasura sin tiempo\r\n`;

test("Video: importar y exportar subtítulos SRT", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
  }, DOC);
  await page.click('[data-testid="tab-titles"]');

  // Sin subtítulos, exportar avisa y no crea nada.
  const tracks = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks);
  const before = (await tracks()).length;
  await page.click('[data-testid="srt-export"]');
  expect((await tracks()).length).toBe(before);

  const chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="srt-import"]');
  await (await chooser).setFiles({ name: "dialogo.srt", mimeType: "text/plain", buffer: Buffer.from(SRT, "utf8") });
  await expect.poll(async () => (await tracks()).length).toBe(before + 1);

  const sub = (await tracks()).find((t: any) => t.subtitles);
  expect(sub.name).toBe("dialogo");
  expect(sub.clips.map((c: any) => [c.start, c.duration, c.title.text])).toEqual([
    [1, 2.5, "Hola mundo"],
    [4, 2, "Segunda línea\ncon salto"],
  ]);

  // La bandera sobrevive a guardar y abrir.
  const kept = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { bytes } = await D.writeProjectPackage((window as any).__studio.useApp.getState().doc, {});
    const back = await D.openProject(bytes);
    return back.doc.timeline.tracks.filter((t: any) => t.subtitles).length;
  }, DOC);
  expect(kept).toBe(1);

  // Exportar descarga un SRT con los mismos tiempos.
  const dl = page.waitForEvent("download");
  await page.click('[data-testid="srt-export"]');
  const d = await dl;
  // Chromium sin interfaz pierde el nombre cuando trae tildes ("Sin título.srt"): se acepta "download".
  expect(d.suggestedFilename()).toMatch(/\.srt$|^download$/);
  const text = await (await import("node:fs/promises")).readFile((await d.path())!, "utf8");
  expect(text).toContain("1\n00:00:01,000 --> 00:00:03,500\nHola mundo\n");
  expect(text).toContain("2\n00:00:04,000 --> 00:00:06,000\nSegunda línea\ncon salto\n");
  expect(errors).toEqual([]);
});
