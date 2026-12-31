import { expect, test, type Page } from "@playwright/test";
import { boot, DOC } from "./helpers";

// Cortes automáticos en Video: quitar silencios (ADR 0100), vertical automático (0101) y rotoscopía automática (0102).
// MediaPipe escribe sus avisos informativos por console.error.
const real = (errors: string[]) => errors.filter((e) => !e.startsWith("INFO:"));
async function open(page: Page) {
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 960, height: 540 }), "video");
  }, DOC);
}
async function add(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="import"]');
  await (await chooser).setFiles(file);
  await page.getByRole("button", { name: "Añadir a la línea de tiempo en el cabezal" }).click();
  await expect.poll(() => clips(page).then((c) => c.length)).toBe(1);
  await page.evaluate(() => {
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
    (window as any).__video.useVideo.setState({ selected: [id] });
  });
}
const clips = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips));
const size = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return [d.width, d.height];
  });
const undo = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().undo());

/** 6 s de WAV: tono en 0–1,5 s y 3–4,5 s; silencio en el resto. */
function wav() {
  const rate = 8000,
    n = rate * 6;
  const b = Buffer.alloc(44 + n * 2);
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
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      loud = t < 1.5 || (t >= 3 && t < 4.5);
    b.writeInt16LE(Math.round(Math.sin(i * 0.3) * (loud ? 12000 : 20)), 44 + i * 2);
  }
  return { name: "voz.wav", mimeType: "audio/wav", buffer: b };
}

async function silences(page: Page) {
  await add(page, wav());
  await page.getByTestId("silence-auto").click();
  await expect(page.getByTestId("silence-dialog")).toBeVisible();
  await expect(page.getByTestId("silence-summary")).toContainText("2 de 2 cortes");
}

test("Quitar silencios: muestra los cortes, deja elegir, corta y se deshace", async ({ page }) => {
  const errors = await boot(page);
  await open(page);
  await silences(page);
  expect((await clips(page)).length).toBe(1); // nada se corta sin aceptar
  await page.screenshot({ path: "test-results/silencios.png" });
  await page.getByTestId("silence-min").fill("2");
  await expect(page.getByTestId("silence-summary")).toContainText("No encontré");
  await page.getByTestId("silence-min").fill("0.6");
  await page.getByTestId("silence-cut-1").uncheck();
  await expect(page.getByTestId("silence-summary")).toContainText("1 de 2 cortes");
  await page.getByTestId("silence-cut-1").check();
  await page.getByTestId("silence-apply").click();
  const cut = await clips(page);
  expect(cut).toHaveLength(2);
  expect(cut[0].start).toBe(0);
  expect(cut[0].duration).toBeCloseTo(1.62, 1);
  expect(cut[1].start).toBeCloseTo(cut[0].duration, 2);
  expect(cut[1].in).toBeCloseTo(2.88, 1);
  await undo(page);
  expect(await clips(page)).toHaveLength(1);
  expect(real(errors)).toEqual([]);
});

test("Vertical automático: pasa a 9:16 y sigue a la persona; se corrige y se deshace", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await boot(page);
  await open(page);
  await add(page, "e2e/fixtures/persona.webm");
  await page.getByTestId("vertical-auto").click();
  await expect.poll(() => size(page), { timeout: 90_000 }).toEqual([1080, 1920]);
  const c = (await clips(page))[0];
  expect(c.scale).toBeGreaterThan(3);
  // La persona cruza de izquierda a derecha: la imagen se desplaza al revés para mantenerla en el centro.
  const xs = c.keys.x.map((k: any) => k.v);
  expect(xs[0] - xs[xs.length - 1]).toBeGreaterThan(400);
  await page.evaluate(() => (window as any).__video.player.seek(2));
  await page.screenshot({ path: "test-results/vertical.png" });
  await page.getByRole("button", { name: "Vertical automático" }).last().click();
  await page.getByTestId("vertical-nudge").fill("-120");
  await page.getByTestId("vertical-nudge").dispatchEvent("pointerup");
  expect((await clips(page))[0].keys.x[0].v).toBeCloseTo(xs[0] - 120, 0);
  await undo(page);
  await undo(page);
  expect(await size(page)).toEqual([960, 540]);
  expect((await clips(page))[0].keys).toBeUndefined();
  expect(real(errors)).toEqual([]);
});

test("Rotoscopía automática: recorta a la persona con claves que se corrigen a mano", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await boot(page);
  await open(page);
  await add(page, "e2e/fixtures/persona.webm");
  await page.getByRole("button", { name: "Rotoscopía" }).click();
  await page.getByTestId("roto-auto").click();
  await expect(page.getByTestId("auto-job")).toBeVisible();
  await expect.poll(async () => (await clips(page))[0].roto?.keys.length ?? 0, { timeout: 150_000 }).toBeGreaterThan(1);
  const roto = (await clips(page))[0].roto;
  expect(roto.keys[0].p).toHaveLength(96);
  const center = (p: number[]) => p.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) / 48;
  expect(center(roto.keys.at(-1).p) - center(roto.keys[0].p)).toBeGreaterThan(0.2);
  await expect(page.getByTestId("roto-point")).toHaveCount(48); // lista para corregir
  await page.evaluate(() => (window as any).__video.player.seek(2));
  await page.screenshot({ path: "test-results/roto-auto.png" });
  await page.getByTestId("roto-edit").click();
  await page.screenshot({ path: "test-results/roto-auto-recorte.png" });
  await undo(page);
  expect((await clips(page))[0].roto).toBeUndefined();
  expect(real(errors)).toEqual([]);
});

test("Cancelar el análisis no cambia nada", async ({ page }) => {
  const errors = await boot(page);
  await open(page);
  await add(page, "e2e/fixtures/persona.webm");
  await page.getByTestId("vertical-auto").click();
  await page.getByTestId("auto-cancel").click();
  await expect(page.getByTestId("auto-job")).toBeHidden();
  expect(await size(page)).toEqual([960, 540]);
  expect(real(errors)).toEqual([]);
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 1452, height: 924 }, hasTouch: true });
  test("Quitar silencios en tablet vertical: la ventana cabe y corta", async ({ page }) => {
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await open(page);
    await add(page, wav());
    await page.setViewportSize({ width: 1048, height: 1678 });
    await page.getByTestId("silence-auto").tap();
    await expect(page.getByTestId("silence-summary")).toContainText("2 de 2 cortes");
    await page.screenshot({ path: "test-results/silencios-tablet.png" });
    const box = (await page.getByTestId("silence-dialog").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1048);
    await page.getByTestId("silence-apply").tap();
    expect(await clips(page)).toHaveLength(2);
    expect(real(errors)).toEqual([]);
  });
});
