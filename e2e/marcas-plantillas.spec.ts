import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boot, createFromHome, DOC, switchTo } from "./helpers";

/* Marcas guardadas, plantillas de presentación y de video, y elementos listos (ADR 0123 a 0125). */
const DIR = mkdtempSync(join(tmpdir(), "estudio-marcas-"));
const SHOTS = process.env.CAPTURAS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const state = <T>(page: Page, fn: string) =>
  page.evaluate(`(()=>{const s=window.__studio.useApp.getState();const d=s.doc;return (${fn})})()`) as Promise<T>;

/** Guarda el proyecto como .estudio y lo vuelve a abrir: lo que no lea el validador se pierde aquí. */
const roundtrip = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const back = (await D.openProject((await D.writeProjectPackage(d)).bytes)).doc;
    return {
      brand: back.brand,
      decks: back.content?.decks ?? [],
      plates: back.timeline.tracks.flatMap((t: any) => t.clips).filter((c: any) => c.title?.plate).length,
      layers: back.layers.length,
    };
  }, DOC);

const openKit = async (page: Page) => {
  await switchTo(page, "Marca");
  await page.getByTestId("brand-tab-kit").click();
};
const newProject = (page: Page, name: string) =>
  page.evaluate(
    (name) => (window as any).__studio.useApp.getState().newProject({ name, width: 1080, height: 1080, background: "#ffffff" }, "marca"),
    name,
  );

test("Marcas: guardar, usar en otro proyecto, avisar del cambio y pasarla por archivo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Marca");
  await openKit(page);
  await page.getByTestId("kit-name").fill("Panadería Sol");
  await page.getByTestId("brand-save").click();
  await expect(page.getByTestId("brand-row")).toHaveCount(1);
  await expect(page.getByTestId("brand-active")).toBeVisible();

  // Otro proyecto la toma y un tercero la cambia.
  await newProject(page, "Dos");
  await openKit(page);
  await page.getByTestId("brand-apply").click();
  await expect(page.getByTestId("kit-name")).toHaveValue("Panadería Sol");
  const before = await state<string>(page, "d.brand.source.hash");
  const second = await state<string>(page, "d.id");
  await shot(page, "marcas-guardadas");

  await newProject(page, "Tres");
  await openKit(page);
  await page.getByTestId("brand-apply").click();
  await page.getByTestId("kit-add-color").click();
  await expect(page.getByTestId("brand-local")).toBeVisible();
  await page.getByTestId("brand-update").click();
  await expect(page.getByTestId("brand-local")).toHaveCount(0);

  // El segundo proyecto sigue igual hasta aceptarlo.
  await page.evaluate((id) => (window as any).__studio.useApp.getState().openRecent(id), second);
  await expect.poll(() => state<string>(page, "d.id")).toBe(second);
  await openKit(page);
  await expect(page.getByTestId("brand-changed")).toBeVisible();
  expect(await state<number>(page, "d.brand.colors.length")).toBe(5);
  await shot(page, "marcas-cambio");
  await page.getByTestId("brand-keep").click();
  await expect(page.getByTestId("brand-changed")).toHaveCount(0);
  expect((await roundtrip(page)).brand.source).toMatchObject({ hash: before });
  await page.keyboard.press("Control+z");
  await page.getByTestId("brand-accept").click();
  expect(await state<number>(page, "d.brand.colors.length")).toBe(6);

  // Archivo: exportar, borrar y volver a importar.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("brand-export").click()]);
  expect(dl.suggestedFilename()).toBe("Panadería Sol.estudio-marca");
  const file = join(DIR, "sol.estudio-marca");
  await dl.saveAs(file);
  await page.getByTestId("brand-remove").click();
  await page.getByTestId("brand-remove").click();
  await expect(page.getByTestId("brand-row")).toHaveCount(0);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("brand-import").click()]);
  await chooser.setFiles(file);
  await expect(page.getByTestId("brand-row")).toHaveCount(1);
  await page.getByTestId("brand-apply").click();
  await expect(page.getByTestId("brand-active")).toBeVisible();
  expect(errors).toEqual([]);
});

test("Plantilla de presentación: se crea con la marca, se edita y sobrevive al archivo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Contenido");
  await page.getByTestId("content-kind").click();
  await page.getByTestId("tab-presentacion").click();
  await page.getByTestId("deck-empty-templates").click();
  await expect(page.locator("[data-testid^='deck-template-']")).toHaveCount(6);
  await shot(page, "plantillas-presentacion");
  await page.getByTestId("deck-template-pitch").click();
  await expect(page.getByTestId("slide-thumb")).toHaveCount(7);
  await page.getByTestId("slide-text").first().fill("Mi idea");
  await page.getByTestId("slide-text").first().blur();
  await shot(page, "presentacion-pitch");
  const back = await roundtrip(page);
  expect(back.decks[0].slides).toHaveLength(7);
  expect(errors).toEqual([]);
});

test("Plantilla de video: clips con placa editables, con deshacer y en el archivo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  await page.getByTestId("tab-titles").click();
  await expect(page.locator("[data-testid^='video-template-']")).toHaveCount(8);
  await shot(page, "plantillas-video");
  await page.getByTestId("video-template-rotulo").click();
  const clips = () => state<number>(page, "d.timeline.tracks.reduce((n,t)=>n+t.clips.length,0)");
  await expect.poll(clips).toBe(4);
  await page.getByTestId("video-template-cierre").click();
  await expect.poll(clips).toBeGreaterThan(4);
  // Dos plantillas en el mismo instante no se pisan.
  expect(
    await state<boolean>(
      page,
      "d.timeline.tracks.every(t=>t.clips.every((a,i)=>t.clips.every((b,j)=>i===j||a.start>=b.start+b.duration-0.01||b.start>=a.start+a.duration-0.01)))",
    ),
  ).toBe(true);
  expect((await roundtrip(page)).plates).toBeGreaterThan(4);
  await page.evaluate(async () => {
    const st = (window as any).__studio.useApp.getState();
    const clip = st.doc.timeline.tracks.flatMap((t: any) => t.clips).find((c: any) => c.title?.plate && !c.title.text);
    const v: any = await import("/src/video/videoStore.ts");
    v.useVideo.setState({ selected: [clip.id] });
  });
  await expect(page.getByLabel("Ancho de la placa")).toBeVisible();
  await shot(page, "video-placa");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect.poll(clips).toBe(0);
  expect(errors).toEqual([]);
});

test("Elementos: se insertan como capas agrupadas en Foto y Vector", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "Foto");
  await page.getByTestId("layers-library").click();
  await page.getByTestId("library-tab-listos").click();
  await shot(page, "elementos");
  await page.getByTestId("element-medalla").click();
  expect(await state<number>(page, "d.layers.filter(l=>l.groupId).length")).toBe(5);
  await switchTo(page, "Vector");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("elementos listos");
  await page.keyboard.press("Enter");
  await page.getByTestId("element-boton").click();
  expect(await state<number>(page, "new Set(d.layers.map(l=>l.groupId).filter(Boolean)).size")).toBe(2);
  expect((await roundtrip(page)).layers).toBeGreaterThanOrEqual(7);
  await shot(page, "elementos-en-lienzo");
  expect(errors).toEqual([]);
});

/* Tablet vertical, oscuro, alto contraste e interfaz al máximo: los tres diálogos caben y se pueden tocar. */
test.describe("tablet vertical", () => {
  test.use({
    userAgent: "Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 Chrome/130 Safari/537.36",
    hasTouch: true,
    viewport: { width: 1048, height: 1678 },
  });
  for (const look of [
    { dark: false, contrast: false, scale: 1 },
    { dark: true, contrast: true, scale: 1.3 },
  ]) {
    test(`marca, plantillas y elementos ${look.dark ? "oscuro, alto contraste y grande" : "claro"}`, async ({ page }) => {
      const tag = look.dark ? "tablet-oscuro" : "tablet-claro";
      await page.emulateMedia({ colorScheme: look.dark ? "dark" : "light" });
      const errors = await boot(page);
      await page.evaluate(async (look) => {
        const m: any = await import("/src/appearanceStore.ts");
        m.useAppearance.getState().set({ highContrast: look.contrast, uiScale: look.scale });
      }, look);
      await createFromHome(page, "Contenido");
      const fits = async (selector: string) => {
        const bad = await page.locator(selector).evaluateAll((els) =>
          els
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
            })
            .map((e) => e.getAttribute("data-testid")),
        );
        expect(bad).toEqual([]);
      };
      await page.evaluate(async () => ((await import("/src/content/deckTemplateStore.ts" as string)) as any).openDeckTemplates());
      await expect(page.getByTestId("deck-template-taller")).toBeAttached();
      await fits("[data-testid^='deck-template-']");
      await shot(page, `${tag}-plantillas`);
      await page.getByTestId("deck-template-taller").tap();
      await expect(page.getByTestId("slide-thumb")).toHaveCount(6);
      await page.evaluate(async () =>
        ((await import("/src/elementLibrary.ts" as string)) as any).useLibrary.getState().show(true, "listos"),
      );
      await fits("[data-testid^='element-']");
      await shot(page, `${tag}-elementos`);
      await page.getByTestId("element-sello-nuevo").tap();
      await page.evaluate(async () => {
        const g: any = await import("/src/brandLibraryStore.ts" as string);
        (window as any).__studio.useApp.getState().switchWorkspace("marca");
        g.useBrandTab.getState().open("kit");
      });
      await page.getByTestId("brand-save").tap();
      await fits("[data-testid='brand-row'] button");
      await expect(page.getByTestId("brand-row").locator("strong")).toBeVisible();
      expect((await page.getByTestId("brand-row").locator("strong").boundingBox())!.width).toBeGreaterThan(40);
      await shot(page, `${tag}-marcas`);
      await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("video"));
      await page.getByTestId("tab-titles").tap();
      await page.getByTestId("video-template-intro").tap();
      await fits("[data-testid^='video-template-']");
      await shot(page, `${tag}-video`);
      expect(errors).toEqual([]);
    });
  }
});
