import { expect, test, type Browser, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addRectLayer, boot, createFromHome, switchTo } from "./helpers";

// Comentarios y visto bueno dentro del proyecto (ADR 0120). Rutas temporales en ASCII para el selector de Chromium.
const DIR = mkdtempSync(join(tmpdir(), "estudio-com-"));

const comments = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.review?.comments ?? []);
const canvasBox = async (page: Page) => (await page.locator(".viewport .stage canvas").first().boundingBox())!;

async function sign(page: Page, name: string) {
  await page.getByTestId("review-button").click();
  await page.getByTestId("review-name").fill(name);
}
async function say(page: Page, text: string) {
  await page.getByTestId("comment-text").fill(text);
  await page.getByTestId("comment-send").click();
}
async function save(page: Page, file: string) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Guardar", exact: true }).click()]);
  await download.saveAs(join(DIR, file));
  return join(DIR, file);
}
async function otherComputer(browser: Browser, file: string) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = await boot(page);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await chooser.setFiles(file);
  await expect(page.locator("header.topbar .ws-tab.active")).toBeVisible();
  return { ctx, page, errors };
}
async function exportPng(page: Page) {
  return page.evaluate(async () => {
    const st = (window as any).__studio.useApp.getState();
    const R: any = await import(/* @vite-ignore */ "/src/render.ts");
    const blob: Blob = await R.exportBlob(st.doc, "image/png");
    return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
  });
}

test("comentar en el proyecto, una capa y un punto; responder, resolver; deshacer no los borra y no se exportan", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await addRectLayer(page);
  const before = await exportPng(page);
  await sign(page, "Dani");
  await say(page, "Sube el logo");

  await page.getByTestId("anchor-layer").check();
  await say(page, "Este rectángulo en azul");

  await page.getByTestId("anchor-point").click();
  const box = await canvasBox(page);
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.25);
  await say(page, "Aquí va el precio");
  const list = await comments(page);
  expect(list).toHaveLength(3);
  const doc = await page.evaluate(() => (window as any).__studio.useApp.getState().doc);
  expect(Math.abs(list[2].anchor.x - doc.width * 0.75)).toBeLessThan(4);
  expect(Math.abs(list[2].anchor.y - doc.height * 0.25)).toBeLessThan(4);
  const pin = (await page.getByTestId("comment-pin").boundingBox())!;
  expect(Math.abs(pin.x - (box.x + box.width * 0.75))).toBeLessThan(4);
  expect(Math.abs(pin.y + pin.height - (box.y + box.height * 0.25))).toBeLessThan(4);
  await expect(page.getByTestId("review-count")).toHaveText("3");

  const first = page.getByTestId("comment").first();
  await first.getByTestId("comment-reply").click();
  await first.getByTestId("reply-text").fill("Listo");
  await first.getByTestId("reply-send").click();
  await first.getByTestId("comment-resolve").click();
  await expect(page.getByTestId("comment")).toHaveCount(2);
  await page.getByTestId("review-done").click();
  await expect(page.getByTestId("comment")).toContainText("Listo");
  await page.getByTestId("review-open").click();

  // Deshacer quita la forma, no lo comentado.
  await page.getByRole("button", { name: "Deshacer" }).click();
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length)).toBe(0);
  expect(await comments(page)).toHaveLength(3);
  await page.getByRole("button", { name: "Rehacer" }).click();
  expect(await comments(page)).toHaveLength(3);
  expect(await exportPng(page)).toBe(before);

  // Borrar el propio pide confirmar.
  const erase = page.getByTestId("comment").last().getByTestId("comment-erase");
  await erase.click();
  await erase.click();
  await expect(page.getByTestId("comment")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("dos personas comentan copias distintas y se juntan sin perder nada; el visto bueno avisa si el diseño cambió", async ({
  page,
  browser,
}) => {
  const errors = await boot(page);
  await createFromHome(page);
  await addRectLayer(page);
  await sign(page, "Dani");
  await say(page, "Primera versión");
  const sent = await save(page, "menu.estudio");

  const jesus = await otherComputer(browser, sent);
  await sign(jesus.page, "Jesús");
  await expect(jesus.page.getByTestId("comment")).toContainText("Primera versión");
  await jesus.page.getByTestId("comment-reply").click();
  await jesus.page.getByTestId("reply-text").fill("Me gusta");
  await jesus.page.getByTestId("reply-send").click();
  await say(jesus.page, "Cambia la tipografía");
  await jesus.page.getByTestId("approve").click();
  await expect(jesus.page.getByTestId("approval")).toContainText("Jesús dio el visto bueno");
  await expect(jesus.page.getByTestId("approval")).not.toContainText("cambió después");
  const back = await save(jesus.page, "menu-jesus.estudio");

  await say(page, "Falta el teléfono");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("review-merge").click()]);
  await chooser.setFiles(back);
  await expect(page.getByTestId("comment")).toHaveCount(3);
  const all = await comments(page);
  expect(all.map((c: any) => [c.author, c.text, c.replies.length])).toEqual([
    ["Dani", "Primera versión", 1],
    ["Jesús", "Cambia la tipografía", 0],
    ["Dani", "Falta el teléfono", 0],
  ]);
  await expect(page.getByTestId("approval")).toContainText("Jesús dio el visto bueno");
  await expect(page.getByTestId("approval")).not.toContainText("cambió después");
  await addRectLayer(page);
  await expect(page.getByTestId("approval")).toContainText("cambió después");

  // Abrir la copia de Jesús aquí conserva lo que solo estaba en este equipo.
  const [again] = await Promise.all([
    page.waitForEvent("filechooser"),
    page
      .evaluate(() => (window as any).__studio.useApp.getState().goHome())
      .then(() => page.getByRole("button", { name: /Abrir/ }).first().click()),
  ]);
  await again.setFiles(back);
  await expect.poll(async () => (await comments(page)).length).toBe(3);
  expect(errors).toEqual([]);
  expect(jesus.errors).toEqual([]);
  await jesus.ctx.close();
});

test("juntar un archivo de otro proyecto pregunta antes", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await sign(page, "Dani");
  await say(page, "Del primero");
  const file = await save(page, "otro.estudio");
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await createFromHome(page);
  await page.getByTestId("review-button").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("review-merge").click()]);
  await chooser.setFiles(file);
  await expect(page.getByTestId("review-other")).toBeVisible();
  await page.getByTestId("review-other").getByRole("button", { name: "Cancelar" }).click();
  expect(await comments(page)).toHaveLength(0);
  expect(errors).toEqual([]);
  expect(readFileSync(file).length).toBeGreaterThan(0);
});

test("señalar un punto en Vector, UI / Web, Motion y Video; el comentario lleva a su modo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await sign(page, "Dani");
  for (const [mode, canvas] of [
    ["Vector", "vector-overlay"],
    ["UI / Web", "ui-canvas"],
    ["Motion", ""],
    ["Video", "video-canvas"],
  ] as const) {
    await switchTo(page, mode);
    await page.getByTestId("anchor-point").click();
    const target = canvas ? page.getByTestId(canvas) : page.locator(".mo-frame canvas").first();
    const box = (await target.boundingBox())!;
    const at = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 };
    await page.mouse.click(at.x, at.y);
    await expect(page.getByTestId("comment-pin-draft")).toHaveCount(1);
    await say(page, `En ${mode}`);
    const pin = page.getByTestId("comment-pin").last();
    const b = (await pin.boundingBox())!;
    expect(Math.abs(b.x - at.x), mode).toBeLessThan(5);
    expect(Math.abs(b.y + b.height - at.y), mode).toBeLessThan(5);
  }
  const list = await comments(page);
  expect(list.map((c: any) => c.anchor.space)).toEqual(["vector", "ui", "motion", "video"]);
  await page.getByTestId("comment").first().locator(".cm-about").click();
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
  expect(errors).toEqual([]);
});

test.describe("tablet en vertical", () => {
  test.use({ viewport: { width: 1048, height: 1678 }, hasTouch: true });
  test("comentar y señalar con el dedo, en oscuro, alto contraste e interfaz grande", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("estudio.theme", "dark");
      localStorage.setItem("estudio.prefs.v1", JSON.stringify({ uiScale: 1.3, highContrast: true }));
    });
    const errors = await boot(page);
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page);
    await page.getByTestId("menu-open").click();
    await page.getByTestId("sheet-review").click();
    await page.getByTestId("review-name").fill("Dani");
    await page.getByTestId("anchor-point").tap();
    const box = await canvasBox(page);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 4);
    await say(page, "Desde la tablet");
    await expect(page.getByTestId("comment-pin")).toHaveCount(1);
    const panel = (await page.getByTestId("review-panel").boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(1048.5);
    expect(panel.y + panel.height).toBeLessThanOrEqual(1678.5);
    for (const id of ["approve", "review-merge", "comment-send"]) await expect(page.getByTestId(id)).toBeInViewport();
    await page.screenshot({ path: "test-results/comentarios-tablet.png" });
    expect(errors).toEqual([]);
  });
});
