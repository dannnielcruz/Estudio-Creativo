import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const layers = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp.getState().doc.layers.map((l: any) => ({
      id: l.id,
      name: l.name,
      x: l.x,
      y: l.y,
      fill: l.fill,
      symbol: l.symbol ?? null,
      groupId: l.groupId ?? null,
      nodes: l.subpaths?.[0]?.nodes?.length,
    })),
  );

test.describe("Vector: símbolos", () => {
  test("crear, insertar, actualizar todas las instancias, separar y guardar", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Vector");
    // dos trazados: un círculo y un cuadrado formando un ícono
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio.useApp.getState();
      st.commit("Ícono", (d: any) => {
        let x = D.addLayer(d, D.newPathLayer({ subpaths: D.ellipsePath(40, 40), x: 100, y: 100, fill: "#ef4444", name: "Círculo" }), null);
        x = D.addLayer(x, D.newPathLayer({ subpaths: D.rectPath(20, 20), x: 110, y: 110, fill: "#ffffff", name: "Cuadro" }), null);
        return x;
      });
      const ids = (window as any).__studio.useApp.getState().doc.layers.map((l: any) => l.id);
      (window as any).__studio.useVector.getState().setSel(ids);
    }, DOC);
    await page.getByTestId("symbol-name").fill("Ícono rojo");
    await page.getByRole("button", { name: /Crear/ }).click();
    await expect(page.getByTestId("symbol-list").locator("li[data-symbol]")).toHaveCount(1);
    await expect(page.getByTestId("symbol-list")).toContainText("Ícono rojo");

    // insertar dos instancias más
    await page.locator('[data-act="place-symbol"]').click();
    await page.locator('[data-act="place-symbol"]').click();
    let ls = await layers(page);
    expect(ls).toHaveLength(6);
    expect(ls.filter((l: any) => l.symbol).length).toBe(6);
    expect(new Set(ls.map((l: any) => l.groupId)).size).toBe(3);

    // cambiar el color del círculo de la primera instancia y actualizar el símbolo
    await page.evaluate(() => {
      const st = (window as any).__studio;
      const first = st.useApp.getState().doc.layers[0];
      st.useApp
        .getState()
        .commit("Color", (d: any) => ({ ...d, layers: d.layers.map((l: any) => (l.id === first.id ? { ...l, fill: "#2563eb" } : l)) }));
      const ids = st.useApp
        .getState()
        .doc.layers.filter((l: any) => l.groupId === first.groupId)
        .map((l: any) => l.id);
      st.useVector.getState().setSel(ids);
    });
    await page.getByRole("button", { name: "Actualizar símbolo" }).click();
    ls = await layers(page);
    expect(ls.filter((l: any) => l.name === "Círculo").every((l: any) => l.fill === "#2563eb")).toBe(true);
    expect(ls.filter((l: any) => l.name === "Círculo")).toHaveLength(3);

    // separar la primera: una nueva actualización ya no la toca
    await page.getByRole("button", { name: "Separar" }).click();
    ls = await layers(page);
    expect(ls.filter((l: any) => l.symbol)).toHaveLength(4);

    // guardar y abrir conserva símbolos e instancias
    const back = await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const doc = D.parseDocument(D.serializeDocument((window as any).__studio.useApp.getState().doc));
      return { symbols: doc.symbols?.map((s: any) => s.name), inst: doc.layers.filter((l: any) => l.symbol).length };
    }, DOC);
    expect(back).toEqual({ symbols: ["Ícono rojo"], inst: 4 });

    // eliminar el símbolo deja las capas como dibujo normal
    await page.getByRole("button", { name: /Eliminar Ícono rojo/ }).click();
    ls = await layers(page);
    expect(ls.filter((l: any) => l.symbol)).toHaveLength(0);
    expect(ls).toHaveLength(6);
    expect(errors.filter((e) => !/favicon|WebGL|GPU/i.test(e))).toEqual([]);
  });
});
