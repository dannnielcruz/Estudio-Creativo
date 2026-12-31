import { expect, test, type Page } from "@playwright/test";
import { boot, DOC, createFromHome, switchTo } from "./helpers";

// Texto enlazado entre marcos (ADR 0093): lo que no cabe en un marco sigue en el siguiente.
const STORY = Array.from({ length: 80 }, (_, i) => `palabra${i}`).join(" ");
const texts = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp
      .getState()
      .doc.layers.filter((l: any) => l.kind === "text")
      .map((l: any) => ({ text: l.text, next: l.nextFrame ?? null, h: l.boxHeight ?? null, fontSize: l.fontSize })),
  );
const joined = async (page: Page) => (await texts(page)).map((t: any) => t.text).join("");

test("Foto: seguir en otro marco reparte el texto, agrandar lo recoge y borrar no pierde nada", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "Foto");
  await page.evaluate(
    async ([DOC, STORY]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      const t = D.newTextLayer({ x: 40, y: 40, text: STORY, fontSize: 32, color: "#000000", boxWidth: 360 });
      st.commit("Texto", (d: any) => D.addLayer(d, t, null));
      st.setActive(t.id);
    },
    [DOC, STORY],
  );
  await page.getByTestId("text-frame-new").click();
  let t = await texts(page);
  expect(t).toHaveLength(2);
  expect(t[0].next).toBeTruthy();
  expect(t[1].text.length).toBeGreaterThan(0);
  expect(await joined(page)).toBe(STORY);
  await expect(page.getByTestId("text-frame-position")).toHaveText("Marco 2 de 2 de la misma historia.");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/texto-enlazado.png" });

  // Un marco más alto en el primero recoge texto del segundo.
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setActive(s.doc.layers.find((l: any) => l.kind === "text").id);
  });
  const before = t[0].text.length;
  await page.getByTestId("text-box-h").fill("900");
  await page.getByTestId("text-box-h").press("Enter");
  t = await texts(page);
  expect(t[0].text.length).toBeGreaterThan(before);
  expect(await joined(page)).toBe(STORY);
  await page.keyboard.press("Control+z");
  expect((await texts(page))[0].text.length).toBe(before);

  // Guardar y volver a leer conserva los enlaces.
  const back = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    return D.validateDocument(JSON.parse(JSON.stringify(d)), D.FILE_VERSION)
      .layers.filter((l: any) => l.kind === "text")
      .map((l: any) => [l.boxHeight, !!l.nextFrame]);
  }, DOC);
  expect(back[0][1]).toBe(true);
  expect(back[1][0]).toBeGreaterThan(0);

  // Si el último marco se queda corto, se avisa.
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setActive(s.doc.layers.filter((l: any) => l.kind === "text")[1].id);
  });
  await page.getByTestId("text-box-h").fill("40");
  await page.getByTestId("text-box-h").press("Enter");
  await expect(page.getByTestId("text-overflow")).toBeVisible();
  expect(await joined(page)).toBe(STORY);

  // Borrar el segundo marco devuelve su texto al primero.
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setActive(s.doc.layers.filter((l: any) => l.kind === "text")[1].id);
    s.deleteActive();
  });
  expect(await joined(page)).toBe(STORY);
  expect((await texts(page))[0].next).toBeNull();
  expect(errors).toEqual([]);
});

test("Contenido > Documento: el texto sigue en la página siguiente", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Contenido");
  await page.getByTestId("content-kind").click();
  await page.getByTestId("tab-documento").click();
  await page.getByTestId("text-add").click();
  await page
    .getByTestId("book-text")
    .getByRole("textbox")
    .fill(Array.from({ length: 600 }, (_, i) => `frase${i}`).join(" "));
  await page.getByTestId("book-text").getByRole("textbox").blur();
  await page.getByTestId("book-flow-page").click();
  await expect(page.getByTestId("page-thumb")).toHaveCount(2);
  const t = await texts(page);
  expect(t).toHaveLength(2);
  expect(t[1].text).toContain("frase599");
  expect(await joined(page)).toBe(Array.from({ length: 600 }, (_, i) => `frase${i}`).join(" "));
  await page.screenshot({ path: "test-results/texto-enlazado-paginas.png" });
  expect(errors).toEqual([]);
});
