import { expect, test } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/** Lo nuevo pide la Inter de la app; lo guardado no cambia hasta que la persona lo pide, y se puede deshacer. */
for (const [name, url] of [
  ["escritorio", "/"],
  ["tablet", "/?tablet=1"],
] as const) {
  test(`Inter de la app (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: 1480, height: 924 });
    const errors = await boot(page);
    await page.goto(url);
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Vector");
    await page.evaluate(async (DOC) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const st = (window as any).__studio;
      const old = D.newTextLayer({ x: 100, y: 100, text: "De antes", fontFamily: "Inter, system-ui, sans-serif" });
      const fresh = D.newTextLayer({ x: 100, y: 300, text: "Nuevo" });
      st.useApp.getState().commit("Texto", (d: any) => D.addLayer(D.addLayer(d, old, null), fresh, null));
      st.useVector.getState().setSel([old.id]);
    }, DOC);
    const families = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => l.fontFamily));
    const APP = "'Inter Variable', Inter, system-ui, sans-serif";
    const OLD = "Inter, system-ui, sans-serif";
    expect(await families()).toEqual([OLD, APP]);
    // Las caras de la app ya están cargadas antes de dibujar, también la cursiva.
    expect(
      await page.evaluate(() =>
        [...document.fonts].filter((f) => f.family.replace(/["']/g, "") === "Inter Variable" && f.status === "loaded").map((f) => f.style),
      ),
    ).toContain("italic");

    await page.keyboard.press("Control+k");
    await page.keyboard.type("Inter de la app");
    await page.keyboard.press("Enter");
    await expect.poll(families).toEqual([APP, APP]);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await families()).toEqual([OLD, APP]);
    expect(errors).toEqual([]);
  });
}
