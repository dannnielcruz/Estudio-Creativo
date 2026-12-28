import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, createFromHome, DOC } from "./helpers";
import { installTauriMock } from "./tauri-mock";

// Un proyecto viaja: se crea en Windows, se abre y se guarda en la tablet y vuelve a Windows.
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36 Edg/130";
const PC_PATH = "C:/Users/socio/Documentos/Cartel.estudio";
const URI = "content://com.android.providers.downloads.documents/document/7";

async function device(page: Page, userAgent: string, url: string) {
  await page.addInitScript((ua) => Object.defineProperty(navigator, "userAgent", { get: () => ua }), userAgent);
  await installTauriMock(page, []);
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__studio);
}
const bytesOf = (page: Page, path: string) => page.evaluate((p) => (window as any).__fs.read(p) as number[], path);
const put = (page: Page, path: string, bytes: number[], name?: string) =>
  page.evaluate(
    ([p, b, n]) => {
      const fs = (window as any).__fs;
      fs.put(p, b);
      if (n) fs.names.set(p, n);
      fs.openQueue.push(p);
    },
    [path, bytes, name ?? ""] as const,
  );
/** Todo lo que debe sobrevivir al viaje: el documento y los píxeles de cada capa pintada. */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const { useApp, getBitmap } = (window as any).__studio;
    const doc = useApp.getState().doc;
    const pixels = doc.layers.filter((l: any) => l.type === "paint").map((l: any) => getBitmap(l.id)?.toDataURL() ?? "");
    const { updatedAt: _, ...rest } = doc;
    return { doc: JSON.parse(JSON.stringify(rest)), pixels };
  });
const tabletSheet = async (page: Page, item: string) => {
  await page.getByTestId("menu-open").tap();
  await page.getByTestId("menu-sheet").getByRole("menuitem", { name: item, exact: true }).tap();
};

test("Un proyecto de Windows se edita en la tablet y vuelve a Windows sin pérdidas", async ({ browser, baseURL }) => {
  const pc = await (await browser.newContext({ baseURL, viewport: { width: 1600, height: 950 } })).newPage();
  await device(pc, WINDOWS, "/");
  await createFromHome(pc, "Foto");
  await addRectLayer(pc);
  await pc.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const text = D.newTextLayer({ x: 40, y: 60, text: "Hecho en Windows", fontFamily: "Segoe UI" });
    st.commit("Texto", (d: any) => D.addLayer(d, text, null));
  }, DOC);
  await pc.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  const original = await snapshot(pc);
  await pc.evaluate((p) => (window as any).__fs.saveQueue.push(p), PC_PATH);
  await pc.locator("header.topbar").getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await bytesOf(pc, PC_PATH)).length).toBeGreaterThan(100);

  const ctx = await browser.newContext({ baseURL, viewport: { width: 1480, height: 924 }, hasTouch: true });
  const tablet = await ctx.newPage();
  await device(tablet, ANDROID, "/?tablet=1");
  // El nombre llega sin `.estudio`, como pasa con algunos adjuntos.
  await put(tablet, URI, await bytesOf(pc, PC_PATH), "Cartel");
  await tablet.getByRole("button", { name: "Abrir", exact: true }).tap();
  await expect(tablet.locator(".app")).toHaveAttribute("data-workspace", "foto");
  expect(await snapshot(tablet)).toEqual(original);
  await expect(tablet.getByText("versión más nueva")).toHaveCount(0);

  await addRectLayer(tablet);
  const edited = await snapshot(tablet);
  await tablet.evaluate((p) => (window as any).__fs.saveQueue.push(p), `${URI}-nuevo`);
  await tabletSheet(tablet, "Guardar");
  await expect.poll(async () => (await bytesOf(tablet, `${URI}-nuevo`)).length).toBeGreaterThan(100);

  await pc.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  await put(pc, "C:/Users/socio/Documentos/Vuelta.estudio", await bytesOf(tablet, `${URI}-nuevo`));
  await pc.getByRole("button", { name: "Abrir", exact: true }).click();
  await expect.poll(() => pc.evaluate(() => (window as any).__studio.useApp.getState().doc?.layers.length)).toBe(edited.doc.layers.length);
  expect(await snapshot(pc)).toEqual(edited);
});
