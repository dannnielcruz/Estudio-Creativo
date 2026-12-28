import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { installTauriMock } from "./tauri-mock";
import { app, boot } from "./helpers";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADklEQVR4nGP4z8AARwwAI9AD/e1mz1MAAAAASUVORK5CYII=";
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect x="10" y="10" width="50" height="40" fill="#f00"/></svg>`;

const files: Record<string, number[]> = {
  "/Fotos/Cartel.psd": [...readFileSync(path.join(process.cwd(), "e2e", "fixtures", "prueba.psd"))],
  "/Fotos/playa.PNG": [...Buffer.from(PNG, "base64")],
  "/Fotos/logo.svg": [...Buffer.from(SVG)],
};

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { name: s.doc?.name, workspace: s.workspace, layers: s.doc?.layers.length ?? 0, id: s.doc?.id };
  });
const open = (page: Page, p: string) => page.evaluate((x) => (window as any).__openFromSystem([x]), p);
const seed = (page: Page) =>
  page.evaluate((all) => {
    for (const [p, bytes] of Object.entries(all)) (window as any).__fs.put(p, bytes);
  }, files);

test("doble clic con la app cerrada: el PSD se abre al arrancar, en Foto", async ({ page }) => {
  await installTauriMock(page, []);
  await page.addInitScript((bytes) => {
    const w = window as any;
    w.__fs.put("/Fotos/Cartel.psd", bytes);
    w.__opens = ["/Fotos/Cartel.psd"];
  }, files["/Fotos/Cartel.psd"]);
  const errors = await boot(page);
  await expect.poll(async () => (await state(page)).name).toBe("Cartel");
  const s = await state(page);
  expect(s.workspace).toBe("foto");
  expect(s.layers).toBeGreaterThanOrEqual(4);
  expect(errors).toEqual([]);
});

test("con la app abierta: cada archivo es un proyecto propio en su modo", async ({ page }) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await seed(page);

  await open(page, "/Fotos/playa.PNG");
  await expect.poll(async () => (await state(page)).name).toBe("playa");
  const photo = await state(page);
  expect(photo.workspace).toBe("foto");
  expect((await app(page)).layers).toBe(1);

  // El SVG no se mete en la foto abierta: es otro proyecto, en Vector.
  await open(page, "/Fotos/logo.svg");
  await expect.poll(async () => (await state(page)).name).toBe("logo");
  const vector = await state(page);
  expect(vector.workspace).toBe("vector");
  expect(vector.id).not.toBe(photo.id);
  await expect(page.getByTestId("doc-tab")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("el botón Abrir de escritorio abre una imagen leída del disco", async ({ page }) => {
  await installTauriMock(page, []);
  const errors = await boot(page);
  await seed(page);
  await page.evaluate(() => (window as any).__fs.openQueue.push("/Fotos/playa.PNG"));
  await page.getByRole("button", { name: /Abrir/ }).first().click();
  await expect.poll(async () => (await state(page)).name).toBe("playa");
  expect(errors).toEqual([]);
});
