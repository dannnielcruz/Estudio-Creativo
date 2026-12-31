import { expect, test, type Page } from "@playwright/test";
import { boot, DOC } from "./helpers";

// Rotoscopía (ADR 0096): máscara dibujada a mano en fotogramas clave e interpolada entre ellos.
async function setup(page: Page) {
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 640, height: 360 }), "video");
  }, DOC);
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 360;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ff0000";
    x.fillRect(0, 0, 640, 360);
    return c.toDataURL("image/png").split(",")[1];
  });
  const chooser = page.waitForEvent("filechooser");
  await page.click('[data-testid="import"]');
  await (await chooser).setFiles({ name: "rojo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByRole("button", { name: "Añadir a la línea de tiempo en el cabezal" }).click();
  await expect.poll(() => clip(page).then((c) => c?.id)).toBeTruthy();
  await page.evaluate(() => {
    const id = (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0].id;
    (window as any).__video.useVideo.setState({ selected: [id] });
    (window as any).__video.player.seek(0.5);
  });
}
const clip = (page: Page) =>
  page.evaluate(() => (window as any).__studio.useApp.getState().doc.timeline.tracks.flatMap((t: any) => t.clips)[0]);
const red = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    async ([fx, fy]) => {
      await new Promise((r) => setTimeout(r, 300));
      const c = document.querySelector('[data-testid="video-canvas"]') as HTMLCanvasElement;
      return c.getContext("2d")!.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data[0];
    },
    [fx, fy],
  );
async function drag(page: Page, i: number, dx: number, dy: number) {
  const box = (await page.getByTestId("roto-point").nth(i).locator("circle").first().boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test("Rotoscopía: recorta, se anima entre claves, invierte y se guarda", async ({ page }) => {
  const errors = await boot(page);
  await setup(page);
  await page.getByRole("button", { name: "Rotoscopía" }).click();
  await page.getByTestId("roto-new").click();
  await expect(page.getByTestId("roto-point")).toHaveCount(8);
  // Dibujando, lo de fuera se ve atenuado; al terminar desaparece.
  await expect.poll(() => red(page, 0.05, 0.5)).toBeGreaterThan(40);
  expect(await red(page, 0.05, 0.5)).toBeLessThan(150);
  await page.getByTestId("roto-edit").click();
  await expect.poll(() => red(page, 0.05, 0.5)).toBe(0);
  expect(await red(page, 0.5, 0.5)).toBe(255);
  await page.getByTestId("roto-edit").click();

  // Segunda clave más adelante, arrastrando un vértice; en medio queda a medias.
  await page.evaluate(() => (window as any).__video.player.seek(2.5));
  const before = (await clip(page)).roto.keys[0].p;
  await drag(page, 0, 120, 0);
  let roto = (await clip(page)).roto;
  expect(roto.keys).toHaveLength(2);
  expect(roto.keys[1].p[0]).toBeGreaterThan(before[0] + 0.05);
  await expect(page.getByTestId("roto-keys")).toContainText("2 fotogramas clave");
  await page.screenshot({ path: "test-results/roto.png" });

  // Vértices: se añade en todas las claves y se quita con Supr.
  await page.getByTestId("roto-mid").nth(2).dispatchEvent("pointerdown", { button: 0 });
  roto = (await clip(page)).roto;
  expect(roto.keys.map((k: any) => k.p.length)).toEqual([18, 18]);
  await page.keyboard.press("Delete");
  await expect(page.getByTestId("roto-point")).toHaveCount(8);
  expect(await clip(page)).toBeTruthy(); // Supr no borró el clip

  await page.getByTestId("roto-prev").click();
  await page.getByTestId("roto-edit").click();
  await page.getByTestId("roto-invert").check();
  await expect.poll(() => red(page, 0.5, 0.5)).toBe(0);
  expect(await red(page, 0.05, 0.5)).toBe(255);

  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const v = D.validateDocument(JSON.parse(JSON.stringify(d)), D.FILE_VERSION);
    return v.timeline.tracks.flatMap((t: any) => t.clips)[0].roto;
  }, DOC);
  expect(back.keys).toHaveLength(2);
  expect(back.invert).toBe(true);
  await page.getByTestId("roto-remove").click();
  await expect.poll(() => red(page, 0.5, 0.5)).toBe(255);
  expect((await clip(page)).roto).toBeUndefined();
  expect(errors).toEqual([]);
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 1452, height: 924 }, hasTouch: true });
  test("Rotoscopía: un vértice se arrastra con el dedo sin mover la vista", async ({ page }) => {
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await setup(page);
    await page.getByRole("button", { name: "Rotoscopía" }).click();
    await page.getByTestId("roto-new").click();
    const before = (await clip(page)).roto.keys[0].p;
    const box = (await page.getByTestId("roto-point").nth(0).locator("circle").first().boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 4; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + i * 20, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await clip(page)).roto.keys[0].p[0]).toBeGreaterThan(before[0] + 0.05);
    await expect(page.getByTestId("video-screen")).toHaveAttribute("data-zoom", "1.00");
    expect(errors).toEqual([]);
  });
});

// La máscara se dibuja encima de la imagen: el cuadro debe conservar su proporción también en una ventana alta y estrecha.
test("Rotoscopía en vertical: el cuadro conserva la proporción del proyecto", async ({ page }) => {
  await boot(page);
  await setup(page);
  await page.setViewportSize({ width: 1048, height: 1678 });
  await expect
    .poll(async () => {
      const box = (await page.getByTestId("video-screen").boundingBox())!;
      return Math.abs(box.width / box.height - 640 / 360) < 0.05;
    })
    .toBe(true);
});
