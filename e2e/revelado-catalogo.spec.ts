import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome, switchTo } from "./helpers";

async function addPhotos(page: Page, n: number) {
  await page.evaluate(async (n) => {
    const st = (window as any).__studio.useApp.getState();
    for (let i = 0; i < n; i++) {
      const c = document.createElement("canvas");
      c.width = 60;
      c.height = 40;
      const g = c.getContext("2d")!;
      g.fillStyle = ["#c33", "#3c3", "#33c"][i % 3];
      g.fillRect(0, 0, 60, 40);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
      await (window as any).__studio.useApp.getState().importImage(new File([blob], `Foto ${i + 1}.png`, { type: "image/png" }));
    }
    void st;
  }, n);
}
const layers = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp
      .getState()
      .doc.layers.map((l: any) => ({ id: l.id, name: l.name, meta: l.meta ?? null, adj: l.adjustments ?? null })),
  );

test.describe("Revelado: catálogo de fotos", () => {
  test("valorar, marcar, filtrar y sincronizar ajustes en lote", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addPhotos(page, 3);
    await switchTo(page, "Revelado");
    await expect(page.locator(".film-thumb")).toHaveCount(3);
    const catalog = page.getByTestId("catalog-panel");
    await expect(catalog).toBeVisible();

    // valorar la foto activa con la tecla 4 y marcarla como elegida con P
    await page.locator(".film-thumb").nth(0).click();
    await page.keyboard.press("4");
    await page.keyboard.press("p");
    // la segunda con las estrellas del panel y etiqueta
    await page.locator(".film-thumb").nth(1).click();
    await catalog.locator('[data-rating="2"]').click();
    await catalog.locator('[data-label="green"]').click();
    await page.getByTestId("cat-tag-input").fill("Playa");
    await page.keyboard.press("Enter");
    let ls = await layers(page);
    expect(ls[0].meta).toMatchObject({ rating: 4, flag: "pick" });
    expect(ls[1].meta).toMatchObject({ rating: 2, label: "green", tags: ["playa"] });
    await expect(page.locator('.film-thumb[data-rating="4"]')).toHaveCount(1);

    // filtro: solo 3 estrellas o más → queda una (más la activa)
    await page.getByTestId("cat-f-rating").selectOption("3");
    await page.locator(".film-thumb").nth(0).click(); // activa la elegida para que el filtro no la "ancle" fuera
    await expect(page.locator(".film-thumb")).toHaveCount(1);
    await page.getByRole("button", { name: "Quitar filtros" }).click();
    await expect(page.locator(".film-thumb")).toHaveCount(3);

    // ajustes en lote: exposición y saturación a la foto 1; sincronizar solo «Luz» con la selección (fotos 1, 2 y 3)
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      st.commit("Ajustes", (d: any) =>
        D.setLayerAdjustments(d, d.layers[0].id, { ...D.defaultAdjustments(), exposure: 1.5, saturation: 40 }),
      );
    }, DOC);
    await page.locator(".film-thumb").nth(0).click();
    await page
      .locator(".film-thumb")
      .nth(1)
      .click({ modifiers: ["Shift"] });
    await page
      .locator(".film-thumb")
      .nth(2)
      .click({ modifiers: ["Shift"] });
    await expect(page.locator(".film-thumb.sel")).toHaveCount(3);
    // activa la primera como fuente y sincroniza solo Luz
    await page.evaluate(() =>
      (window as any).__studio.useApp.setState({ activeLayerId: (window as any).__studio.useApp.getState().doc.layers[0].id }),
    );
    const groups = page.getByTestId("cat-groups");
    for (const name of ["Color", "Curvas", "Mezclador de color", "Detalle", "Graduación de color", "Grano y viñeta", "Corrección de lente"])
      await groups.getByLabel(name, { exact: true }).uncheck();
    await catalog.getByRole("button", { name: "Sincronizar con la selección" }).click();
    ls = await layers(page);
    expect(ls[1].adj.exposure).toBe(1.5);
    expect(ls[2].adj.exposure).toBe(1.5);
    expect(ls[1].adj.saturation).toBe(0); // «Color» no se copió
    // restablecer la selección (solo Luz) deja la foto 1 sin exposición pero conserva su saturación
    await catalog.getByRole("button", { name: "Restablecer selección" }).click();
    ls = await layers(page);
    expect(ls[0].adj.exposure).toBe(0);
    expect(ls[0].adj.saturation).toBe(40);
    expect(ls[1].adj).toBeNull();
    expect(errors.filter((e) => !/favicon|WebGL|GPU/i.test(e))).toEqual([]);
  });

  test("el catálogo se guarda y se abre (v35)", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await addPhotos(page, 1);
    await switchTo(page, "Revelado");
    await page.locator(".film-thumb").nth(0).click();
    await page.keyboard.press("5");
    await page.keyboard.press("x");
    const back = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = (window as any).__studio.useApp.getState().doc;
      return D.parseDocument(D.serializeDocument(doc)).layers[0].meta;
    }, DOC);
    expect(back).toEqual({ rating: 5, flag: "reject" });
    expect(errors.filter((e) => !/favicon|WebGL|GPU/i.test(e))).toEqual([]);
  });
});
