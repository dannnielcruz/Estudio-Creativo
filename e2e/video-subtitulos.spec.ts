import { expect, test, type Page } from "@playwright/test";
import { boot, DOC } from "./helpers";
import { installTauriMock } from "./tauri-mock";

const SRT = `\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\nHola <i>mundo</i>\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\nSegunda línea\r\ncon salto\r\n\r\nbasura sin tiempo\r\n`;

test("Video: importar y exportar subtítulos SRT", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
  }, DOC);
  await page.click('[data-testid="tab-subs"]');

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

const openVideo = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1280, height: 720 }), "video");
  }, DOC);
const subTrack = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.find((t: any) => t.subtitles) ?? null);
const lines = async (page: Page) =>
  ((await subTrack(page))?.clips ?? [])
    .sort((a: any, b: any) => a.start - b.start)
    .map((c: any) => [c.start, +(c.start + c.duration).toFixed(3), c.title.text]);

/** WAV de 16 bits con un tono: sirve de «voz» para el recorrido (el motor está simulado). */
function tone(seconds: number): Buffer {
  const rate = 16000,
    n = rate * seconds,
    b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 5) * 8000), 44 + i * 2);
  return b;
}

test("Video: escribir subtítulos a mano, corregirlos, dividir, unir y dar estilo", async ({ page }) => {
  const errors = await boot(page);
  await openVideo(page);
  await page.click('[data-testid="tab-subs"]');
  await expect(page.getByTestId("subs-unavailable")).toBeVisible();

  await page.getByTestId("cue-add").click();
  await expect(page.getByTestId("cue")).toHaveCount(1);
  const text = page.getByTestId("cue-text");
  await text.fill("Hola a todos");
  await text.blur();
  await page.getByTestId("cue-end").fill("0:03.00");
  await page.getByTestId("cue-end").press("Enter");
  await expect.poll(() => lines(page)).toEqual([[0, 3, "Hola a todos"]]);

  await page.getByTestId("cue-split").click();
  await expect(page.getByTestId("cue")).toHaveCount(2);
  await page.getByTestId("cue-merge").first().click();
  await expect.poll(async () => (await lines(page)).length).toBe(1);

  await page.getByTestId("subs-style").locator("summary").click();
  await page.getByTestId("subs-color").click();
  const hex = page.getByRole("dialog").getByRole("textbox", { name: /hex/i });
  await hex.fill("#ffee00");
  await hex.press("Enter");
  await expect.poll(async () => (await subTrack(page)).clips[0].title.color.toLowerCase()).toBe("#ffee00");
  await page.keyboard.press("Escape");
  await page.getByTestId("cue-remove").click();
  await expect(page.getByTestId("cue")).toHaveCount(0);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect(page.getByTestId("cue")).toHaveCount(1);

  // El preajuste de diálogo ahora crea una línea de la pista de subtítulos (y sale en el .srt).
  await page.click('[data-testid="tab-titles"]');
  await page.getByTestId("title-preset").filter({ hasText: "Subtítulo de diálogo" }).click();
  await expect(page.getByTestId("cue")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("Video: subtitular automáticamente (motor simulado): descarga, cancelar, cortes y borrar modelo", async ({ page }) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await openVideo(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("import").click();
  await (await chooser).setFiles({ name: "voz.wav", mimeType: "audio/wav", buffer: tone(8) });
  await expect(page.getByTestId("media-card")).toHaveCount(1);
  await page.getByTestId("media-card").dblclick();
  // Se quita el primer tramo: el clip queda en 2 s de la línea de tiempo con 6 s de material.
  await page.evaluate(() => {
    const w = window as any;
    const clip = w.__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0];
    w.__video.edit("mover", (v: any) => ({
      ...v,
      tracks: v.tracks.map((t: any) => ({
        ...t,
        clips: t.clips.map((c: any) => (c.id === clip.id ? { ...c, start: 2, in: 2, duration: 6 } : c)),
      })),
    }));
  });

  await page.click('[data-testid="tab-subs"]');
  await expect(page.getByTestId("subs-download")).toContainText("181 MB");

  // Descarga cancelada: no queda el modelo.
  await page.evaluate(() => ((window as any).__speech.hold = true));
  await page.getByTestId("subs-download").click();
  await expect(page.getByTestId("subs-progress")).toContainText("20 MB");
  await page.getByTestId("subs-download-cancel").click();
  await expect(page.getByTestId("subs-download")).toBeVisible();
  await expect(page.getByTestId("subs-error")).toHaveCount(0);
  await page.getByTestId("subs-download").click();
  await expect(page.getByTestId("subs-generate")).toBeVisible();

  // Cancelar la transcripción no escribe nada.
  await page.evaluate(() => ((window as any).__speech.hold = true));
  await page.getByTestId("subs-generate").click();
  await page.getByTestId("subs-cancel").click();
  await expect(page.getByTestId("subs-generate")).toBeVisible();
  expect(await subTrack(page)).toBeNull();

  await page.evaluate(() => {
    const s = (window as any).__speech;
    s.calls.length = 0;
    s.words[0] = [
      { start: 0.5, end: 0.9, text: "Buenos" },
      { start: 0.9, end: 1.4, text: "días." },
      { start: 3, end: 3.5, text: "Adiós" },
    ];
  });
  await page.getByTestId("subs-generate").click();
  await expect(page.getByTestId("cue")).toHaveCount(2);
  // El tramo empieza donde empieza el clip (2 s), así que los tiempos se desplazan.
  await expect
    .poll(() => lines(page))
    .toEqual([
      [2.5, 3.4, "Buenos días."],
      [5, 5.8, "Adiós"],
    ]);
  const call = await page.evaluate(() => (window as any).__speech.calls[0]);
  expect(call).toMatchObject({ model: "small", language: "es", samples: 6 * 16000 });
  expect(call.peak).toBeGreaterThan(0.1);

  await page.getByTestId("subs-delete-model").click();
  await expect(page.getByTestId("subs-download")).toBeVisible();
  expect(errors).toEqual([]);
});
