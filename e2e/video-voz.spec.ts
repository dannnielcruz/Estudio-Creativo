import { expect, test, type Page } from "@playwright/test";
import { boot, DOC } from "./helpers";

const state = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    const track = d.timeline.tracks.find((t: any) => t.voice);
    return {
      lines: d.voice?.lines ?? [],
      voices: d.voice?.voices ?? [],
      duck: d.timeline.duckDb,
      clips: (track?.clips ?? []).map((c: any) => ({
        start: c.start,
        duration: c.duration,
        mediaId: c.mediaId,
        cloned: !!c.speech?.cloned,
      })),
      calls: (window as any).__voiceCalls as string[],
    };
  });

/** WAV mudo de `seconds` para importar como grabación. */
function wav(seconds: number): Buffer {
  const rate = 8000,
    n = Math.round(rate * seconds),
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
  return b;
}

test("Video: guion, voz por frase sin regenerar las demás, permiso, ducking y subtítulos", async ({ page }) => {
  const errors = await boot(page);
  // Motor falso: un segundo de audio por llamada y la primera palabra con tiempos.
  await page.evaluate(async (DOC) => {
    (window as any).__voiceCalls = [];
    (window as any).__voiceEngine = {
      id: "prueba",
      generate: async (text: string) => {
        (window as any).__voiceCalls.push(text);
        return {
          samples: new Float32Array(8000),
          rate: 8000,
          words: text.split(" ").map((w, i, all) => ({ text: w, start: i / all.length, end: (i + 1) / all.length })),
        };
      },
    };
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1080, height: 1920 }), "video");
  }, DOC);
  await page.click('[data-testid="tab-voice"]');

  // Sin marcar la casilla no se puede registrar una voz.
  await page.click('[data-testid="voice-new"]');
  await page.fill('[data-testid="voice-person"]', "Dani");
  const ref = page.waitForEvent("filechooser");
  await page.click('[data-testid="voice-reference"]');
  await (await ref).setFiles({ name: "referencia.wav", mimeType: "audio/wav", buffer: wav(2) });
  await expect(page.locator('[data-testid="voice-save"]')).toBeDisabled();
  await page.check('[data-testid="voice-consent"]');
  await page.click('[data-testid="voice-save"]');
  await expect.poll(async () => (await state(page)).voices.length).toBe(1);

  const lines = page.locator('[data-testid="voice-line"]');
  for (const [i, text] of ["Hola a todos", "Hoy hay café [pausa 1] y pan", "Te espero"].entries()) {
    await page.click('[data-testid="voice-add-line"]');
    await lines.nth(i).locator('[data-testid="voice-text"]').fill(text);
    await lines.nth(i).locator('[data-testid="voice-text"]').blur();
  }
  await page.click('[data-testid="voice-generate-all"]');
  await expect.poll(async () => (await state(page)).clips.length).toBe(3);
  let s = await state(page);
  expect(s.calls).toEqual(["Hola a todos", "Hoy hay café", "y pan", "Te espero"]);
  expect(s.clips.map((c) => [c.start, c.duration])).toEqual([
    [0, 1],
    [1.4, 3],
    [4.8, 1],
  ]);
  expect(s.clips.every((c) => c.cloned)).toBe(true);
  expect(s.duck).toBe(12);

  // Solo la frase elegida se abre; las demás son una fila. La pista de voz queda a la vista.
  await expect(page.locator('[data-testid="voice-text"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="voice-done"]')).toBeVisible();
  await expect(page.locator('.tl-row[data-track="Voz"] .tl-head')).toBeInViewport({ ratio: 1 });

  // Cambiar una frase regenera solo esa.
  await lines.nth(0).locator("button").first().click();
  await lines.nth(0).locator('[data-testid="voice-text"]').fill("Qué tal");
  await lines.nth(0).locator('[data-testid="voice-text"]').blur();
  await expect(lines.nth(0).locator('[data-testid="voice-state"]')).toHaveText("Falta regenerar");
  const before = s.clips.map((c) => c.mediaId);
  await page.click('[data-testid="voice-generate-all"]');
  await expect.poll(async () => (await state(page)).calls.length).toBe(5);
  await expect(lines.nth(0).locator('[data-testid="voice-state"]')).toHaveText("Audio generado");
  s = await state(page);
  expect(s.clips.map((c) => c.mediaId).filter((id) => before.includes(id))).toHaveLength(2);

  // La pausa mueve los clips sin generar nada.
  await lines.nth(0).locator('[data-testid="voice-pause"]').fill("2");
  await lines.nth(0).locator('[data-testid="voice-pause"]').blur();
  await expect.poll(async () => (await state(page)).clips.map((c) => c.start)).toEqual([0, 3, 6.4]);
  expect((await state(page)).calls.length).toBe(5);

  // El tono pide regenerar solo esa frase y no cambia la duración.
  const pitch = lines.nth(0).locator('[data-testid="voice-pitch"]'),
    box = (await pitch.boundingBox())!;
  await pitch.click({ position: { x: box.width - 2, y: box.height / 2 } });
  await expect(lines.nth(0).locator('[data-testid="voice-state"]')).toHaveText("Falta regenerar");
  await page.click('[data-testid="voice-generate-all"]');
  await expect(lines.nth(0).locator('[data-testid="voice-state"]')).toHaveText("Audio generado");
  expect((await state(page)).calls.length).toBe(6);
  expect((await state(page)).clips[0].duration).toBe(1);

  // El aviso de contenido generado con IA aparece al exportar.
  await page.click('[data-testid="voice-subtitles"]');
  const subs = await page.evaluate(() =>
    (window as any).__studio.useApp
      .getState()
      .doc.timeline.tracks.find((t: any) => t.subtitles)
      ?.clips.map((c: any) => c.title.text)
      .join(" "),
  );
  expect(subs.replace(/\n/g, " ")).toBe("Qué tal Hoy hay café y pan Te espero");
  await page.evaluate(async () => {
    const m: any = await import(/* @vite-ignore */ "/src/video/videoStore.ts");
    m.useVideo.getState().set({ exportOpen: true });
  });
  await expect(page.locator('[data-testid="export-ai-voice"]')).toBeVisible();
  await expect(page.locator('[data-testid="export-normalize"]')).toBeChecked();

  // Una mezcla muy baja sale al nivel de las redes.
  const lufs = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const x: any = await import(/* @vite-ignore */ "/src/video/export.ts");
    const media: any = await import(/* @vite-ignore */ "/src/video/mediaStore.ts");
    const tone = Float32Array.from({ length: 48000 * 2 }, (_, i) => 0.02 * Math.sin((2 * Math.PI * 997 * i) / 48000));
    const item = await media.importMediaFile(new File([D.wavBytes(tone, 48000)], "tono.wav", { type: "audio/wav" }));
    const app = (window as any).__studio.useApp.getState();
    app.commit("tono", (doc: any) =>
      D.updateVideo(doc, (v: any) =>
        D.placeClip(
          { ...v, media: { ...v.media, [item.id]: item }, tracks: v.tracks.map((t: any) => ({ ...t, clips: [] })) },
          v.tracks.find((t: any) => t.voice).id,
          D.newMediaClip(item, 0),
        ),
      ),
    );
    const out = await x.exportVideo((window as any).__studio.useApp.getState().doc, {
      height: 0,
      quality: "media",
      audioOnly: true,
      normalize: true,
    });
    const buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await out.blob.arrayBuffer());
    return D.loudness(
      Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)),
      buf.sampleRate,
    );
  }, DOC);
  expect(lufs).toBeCloseTo(-14, 0);

  expect(errors).toEqual([]);
});

test("Video: sin motor de voz se escribe el guion y se importa la grabación", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1080, height: 1920 }), "video");
  }, DOC);
  await page.click('[data-testid="tab-voice"]');
  await expect(page.locator('[data-testid="voice-unavailable"]')).toBeVisible();
  await page.click('[data-testid="voice-add-line"]');
  const chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="voice-import"]');
  await (await chooser).setFiles({ name: "toma1.wav", mimeType: "audio/wav", buffer: wav(1.5) });
  await expect(page.locator('[data-testid="voice-state"]')).toHaveText("Audio importado");
  expect((await state(page)).clips).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Video: la voz se instala en el equipo, avisa si falta memoria y genera con ella", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    const w = window as any;
    const state = { installed: false, free: 1e9 };
    w.__state = state;
    w.__asked = [] as string[];
    w.__voiceBackend = {
      status: async () => ({
        supported: true,
        installed: state.installed,
        enoughMemory: state.free >= 1.5e9,
        lowMemory: state.free < 2.5e9,
        mode: "bf16",
        totalMemory: 8e9,
        availableMemory: state.free,
      }),
      install: async (progress: any) => {
        progress({ step: "modelo", bytes: 1.5e9 });
        state.installed = true;
      },
      reference: async () => {},
      generate: async (text: string) => {
        w.__asked.push(text);
        const D: any = await import(/* @vite-ignore */ DOC);
        return D.wavBytes(new Float32Array(24000).fill(0.2), 24000).buffer;
      },
      cancel: async () => {},
      release: async () => {},
      remove: async () => {
        state.installed = false;
      },
    };
    const D: any = await import(/* @vite-ignore */ DOC);
    await w.__studio.useApp.getState().openDocument(D.createDocument({ width: 1080, height: 1920 }), "video");
  }, DOC);
  await page.click('[data-testid="tab-voice"]');
  await expect(page.locator('[data-testid="voice-memory"]')).toContainText("1.0 GB");
  await expect(page.locator('[data-testid="voice-install-start"]')).toBeDisabled();

  await page.evaluate(() => {
    (window as any).__state.free = 2e9;
  });
  await page.click('[data-testid="tab-media"]');
  await page.click('[data-testid="tab-voice"]');
  await expect(page.locator('[data-testid="voice-low"]')).toContainText("más lento");
  await page.click('[data-testid="voice-install-start"]');
  await expect(page.locator('[data-testid="voice-install"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="voice-pace"]')).toContainText("se sabrá");
  await page.locator('[data-testid="voice-licenses"] summary').click();
  await expect(page.locator('[data-testid="voice-licenses"]')).toContainText("soxr");

  await page.click('[data-testid="voice-new"]');
  await page.fill('[data-testid="voice-person"]', "Dani");
  const ref = page.waitForEvent("filechooser");
  await page.click('[data-testid="voice-reference"]');
  await (await ref).setFiles({ name: "referencia.wav", mimeType: "audio/wav", buffer: wav(2) });
  await page.check('[data-testid="voice-consent"]');
  await page.click('[data-testid="voice-save"]');
  await page.click('[data-testid="voice-add-line"]');
  await page.locator('[data-testid="voice-text"]').fill("Hola a todos");
  await page.locator('[data-testid="voice-text"]').blur();
  await page.click('[data-testid="voice-generate-all"]');
  await expect(page.locator('[data-testid="voice-state"]')).toHaveText("Audio generado");
  expect(await page.evaluate(() => (window as any).__asked)).toEqual(["Hola a todos"]);
  const s = await state(page);
  expect(s.clips[0].cloned).toBe(true);
  expect(errors).toEqual([]);
});

test("Video: en una Mac con Intel se explica que ahí no se genera voz", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(async (DOC) => {
    (window as any).__voiceBackend = {
      status: async () => ({ supported: false, installed: false, enoughMemory: true, totalMemory: 16e9, availableMemory: 8e9 }),
    };
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1080, height: 1920 }), "video");
  }, DOC);
  await page.click('[data-testid="tab-voice"]');
  await page.click('[data-testid="voice-add-line"]');
  await expect(page.locator('[data-testid="voice-unavailable"]')).toContainText("Mac con procesador Intel");
  await expect(page.locator('[data-testid="voice-install-start"], [data-testid="voice-generate"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="voice-import"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe("tablet", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 1280, height: 800 },
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  });
  test("Video: en la tablet no se ofrece generar voz, solo importar", async ({ page }) => {
    const errors = await boot(page);
    await page.evaluate(async (DOC) => {
      (window as any).__voiceEngine = { id: "prueba", generate: async () => ({ samples: new Float32Array(8000), rate: 8000 }) };
      const D: any = await import(/* @vite-ignore */ DOC);
      await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 1080, height: 1920 }), "video");
    }, DOC);
    await page.touchscreen.tap(14, 400); // abre el cajón izquierdo
    await page.locator('[data-testid="tab-voice"]').tap();
    await page.locator('[data-testid="voice-add-line"]').tap();
    await expect(page.locator('[data-testid="voice-unavailable"]')).toContainText("Mac o en Windows");
    await expect(page.locator('[data-testid="voice-generate"], [data-testid="voice-generate-all"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="voice-import"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
