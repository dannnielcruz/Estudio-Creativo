import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, switchTo } from "./helpers";

const fixture = (n: string) => new URL(`fixtures/${n}`, import.meta.url).pathname;

async function openPhoto(page: Page, name: string) {
  await createFromHome(page, "Foto");
  await switchTo(page, "Revelado");
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".film-add").click();
  await (await chooser).setFiles(fixture(name));
  await expect(page.getByTestId("reveal-after")).toBeVisible();
}

const mask = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return (s.doc.layers.find((l: any) => l.id === s.activeLayerId)?.local ?? []).map((l: any) => ({ subject: l.subject, kind: l.kind }));
  });

/** Color del revelado en un punto (fracciones de la foto). */
const pixel = (page: Page, fx: number, fy: number) =>
  page
    .getByTestId("reveal-after")
    .evaluate(
      (c: HTMLCanvasElement, [x, y]) =>
        Array.from(c.getContext("2d")!.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data),
      [fx, fy],
    );

for (const [kind, button, file, inside, outside] of [
  ["sky", "sky", "cielo.jpg", [0.12, 0.1], [0.52, 0.97]],
  ["person", "person", "persona.jpg", [0.45, 0.82], [0.95, 0.05]],
] as const) {
  test(`Revelado selecciona ${kind} con el modelo local y ajusta solo esa zona`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page);
    const external: string[] = [];
    page.on("request", (r) => {
      if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) external.push(r.url());
    });
    await openPhoto(page, file);
    const before = { in: await pixel(page, ...inside), out: await pixel(page, ...outside) };
    await page.locator(`[data-auto-mask="${button}"]`).click();
    await expect.poll(() => mask(page), { timeout: 60_000 }).toEqual([{ subject: kind, kind: "mask" }]);
    await expect(page.getByTestId("mask-tint")).toBeVisible();
    await page.locator("[data-local-editor] input[type=range][aria-label=Exposición]").fill("-2");
    await page.locator("[data-local-editor] input[type=range][aria-label=Exposición]").press("ArrowLeft");
    await expect
      .poll(async () => (await pixel(page, ...inside)).slice(0, 3).reduce((a, b) => a + b, 0))
      .toBeLessThan(before.in.slice(0, 3).reduce((a, b) => a + b, 0) * 0.75);
    const out = await pixel(page, ...outside);
    for (let i = 0; i < 3; i++) expect(Math.abs(out[i] - before.out[i])).toBeLessThan(12);
    expect(external).toEqual([]);
    expect(errors.filter((e) => !e.startsWith("INFO: "))).toEqual([]); // MediaPipe anota sus avisos como error
  });
}

const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:Exposure2012="+1.00" crs:ParametricLights="+10">
<crs:Name><rdf:Alt><rdf:li>Mi Lightroom</rdf:li></rdf:Alt></crs:Name></rdf:Description></rdf:RDF></x:xmpmeta>`;

test("importa un preajuste .xmp, avisa lo que no traduce y lo aplica", async ({ page }) => {
  const errors = await boot(page);
  await openPhoto(page, "persona.jpg");
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-act="import-xmp"]').click();
  await (
    await chooser
  ).setFiles([
    { name: "a.xmp", mimeType: "application/rdf+xml", buffer: Buffer.from(XMP) },
    { name: "roto.xmp", mimeType: "application/rdf+xml", buffer: Buffer.from("nada") },
  ]);
  const report = page.getByTestId("xmp-report");
  await expect(report).toContainText("no se pudo traducir Curva paramétrica");
  await expect(report).toContainText("No es un preajuste de Lightroom");
  await page.getByRole("button", { name: "Mi Lightroom", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = (window as any).__studio.useApp.getState();
        return s.doc.layers.find((l: any) => l.id === s.activeLayerId)?.adjustments?.exposure;
      }),
    )
    .toBe(1);
  expect(errors).toEqual([]);
});
