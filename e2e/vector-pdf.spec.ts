import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { DOC, boot, createFromHome } from "./helpers";

test("Vector: el PDF exportado lleva curvas reales y rasteriza solo lo que no es vector", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const a = D.newPathLayer({
      x: 100,
      y: 100,
      subpaths: D.ellipsePath(240, 160),
      fill: "#ff0000",
      stroke: "#0000ff",
      strokeWidth: 6,
      name: "Elipse",
    });
    const b = D.newPathLayer({
      x: 60,
      y: 60,
      subpaths: D.rectPath(200, 100),
      fill: {
        type: "linear",
        angle: 0,
        stops: [
          { offset: 0, color: "#00ff00" },
          { offset: 1, color: "#0000ff" },
        ],
      },
      stroke: null,
      strokeWidth: 0,
      name: "Degradado",
    });
    const t = D.newTextLayer({ x: 40, y: 300, text: "Hola", fontSize: 48 });
    s.commit("Capas", (d: any) => D.addLayer(D.addLayer(D.addLayer(d, a, null), b, null), t, null));
  }, DOC);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByTestId("vector-file-menu")
      .click()
      .then(() => page.getByTestId("vopt-export-pdf").click()),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  const buf = await readFile((await download.path())!);
  const s = buf.toString("latin1");
  expect(s.startsWith("%PDF-")).toBe(true);
  expect(s).toContain("/ShadingType 2");
  expect(s).toContain("/SMask"); // el texto va como imagen con transparencia
  expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
  await expect(page.getByText(/2 capas vectoriales y 1 como imagen/)).toBeVisible();
  expect(errors).toEqual([]);
});
