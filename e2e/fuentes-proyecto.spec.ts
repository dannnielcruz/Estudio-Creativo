import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createFromHome, DOC } from "./helpers";
import { installTauriMock } from "./tauri-mock";

// Una fuente que solo tiene el equipo de origen viaja dentro del proyecto.
const FILE = ["/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"].find(
  existsSync,
);
const FAMILY = "Fuente Del Socio";
const PATH = "/Users/socio/Cartel.estudio";

async function device(page: Page, font?: number[]) {
  await installTauriMock(page, []);
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).__studio);
  if (font) await page.evaluate(([k, b]) => (window as any).__fs.fonts.set(k, b), [`${FAMILY}|0|0`, font] as const);
}
const bytesOf = (page: Page, path: string) => page.evaluate((p) => (window as any).__fs.read(p) as number[], path);
async function open(page: Page, bytes: number[]) {
  await page.evaluate(([p, b]) => ((window as any).__fs.put(p, b), (window as any).__fs.openQueue.push(p)), [PATH, bytes] as const);
  await page.getByRole("button", { name: "Abrir", exact: true }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-workspace", "foto");
}
async function save(page: Page, path: string) {
  await page.evaluate((p) => (window as any).__fs.saveQueue.push(p), path);
  await page.locator("header.topbar").getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await bytesOf(page, path)).length).toBeGreaterThan(100);
  return bytesOf(page, path);
}
/** ¿El texto se dibuja con la fuente pedida y no con la de respaldo? */
const usesFont = (page: Page) =>
  page.evaluate((family) => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const width = (f: string) => ((ctx.font = `72px ${f}`), ctx.measureText("Cartel iiiWWW 123").width);
    return width(`"${family}", sans-serif`) !== width("sans-serif");
  }, FAMILY);

test("Las fuentes del proyecto llegan a otro equipo y siguen ahí al guardar y reabrir", async ({ browser, baseURL }) => {
  test.skip(!FILE, "No hay una tipografía de sistema para la prueba");
  const font = [...readFileSync(FILE!)];
  const fresh = async () => (await browser.newContext({ baseURL, viewport: { width: 1500, height: 950 } })).newPage();

  const origin = await fresh();
  await device(origin, font);
  await createFromHome(origin, "Foto");
  await origin.evaluate(
    async ([DOC, family]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      st.commit("Texto", (d: any) =>
        D.addLayer(d, D.newTextLayer({ x: 40, y: 60, text: "Cartel", fontFamily: `'${family}', sans-serif` }), null),
      );
    },
    [DOC, FAMILY] as const,
  );
  const sent = await save(origin, PATH);
  expect(sent.length).toBeGreaterThan(font.length);

  const other = await fresh();
  await device(other);
  expect(await usesFont(other)).toBe(false);
  await open(other, sent);
  expect(await usesFont(other)).toBe(true);
  // Guardar escribe sobre el mismo archivo que se abrió.
  await other.locator("header.topbar").getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(() => other.evaluate(() => (window as any).__fs.calls.includes("project_write"))).toBe(true);
  const back = await bytesOf(other, PATH);
  expect(back.length).toBeGreaterThan(font.length);

  // Tras cerrar y volver a abrir desde Recientes, la fuente sigue cargada.
  await other.reload();
  await other.waitForFunction(() => !!(window as any).__studio);
  await other.evaluate(async () => {
    const st = (window as any).__studio.useApp.getState();
    if (!st.doc) await st.openRecent(JSON.parse(localStorage.getItem("estudio.recents.v1")!)[0].id);
  });
  await expect.poll(() => usesFont(other)).toBe(true);

  const third = await fresh();
  await device(third);
  await open(third, back);
  expect(await usesFont(third)).toBe(true);
});
