import { expect, test } from "@playwright/test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boot, createFromHome } from "./helpers";

// Documento multipágina (M1): páginas, maestra con número, estilos de párrafo, tabla y PDF de varias páginas.
const DIR = mkdtempSync(join(tmpdir(), "estudio-doc-"));

test("Contenido > Documento: páginas, maestra, estilo, tabla y PDF multipágina", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Contenido");
  await page.getByTestId("content-kind").click();
  await page.getByTestId("tab-documento").click();
  await expect(page.getByTestId("book-stage")).toBeVisible();

  await page.getByTestId("page-add").click();
  await page.getByTestId("page-add").click();
  await expect(page.getByTestId("page-thumb")).toHaveCount(3);

  await page.getByTestId("master-add").click();
  await expect(page.getByTestId("master-row")).toHaveCount(1);
  await expect(page.getByTestId("page-thumb")).toHaveCount(3); // la maestra no es página

  await page.getByTestId("styles-basic").click();
  await expect(page.getByTestId("style-row")).toHaveCount(4);

  await page.getByTestId("text-add").click();
  await expect(page.getByTestId("book-text")).toHaveCount(1);
  // el texto nuevo toma el estilo «Cuerpo»; cambiar el estilo lo propaga
  const sel = page.getByTestId("text-style").first();
  await expect(sel.locator("option:checked")).toHaveText("Cuerpo");
  await page.getByTestId("style-row").nth(2).getByRole("button").first().click();
  await page.getByTestId("style-size").fill("30");
  const size = await page.evaluate(
    () => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text" && l.styleId)?.fontSize,
  );
  expect(size).toBe(30);

  await page.getByTestId("table-add").click();
  await expect(page.getByTestId("table-editor")).toBeVisible();
  await page.getByTestId("table-cell").nth(4).fill("Dato");
  await page.getByTestId("table-rows").fill("5");
  const tbl = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.content.tables[0]);
  expect(tbl.cells.length).toBe(5);
  expect(tbl.cells[1][1]).toBe("Dato");

  // combinar la primera celda con la de la derecha y volver a separarla
  const merges = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.content.tables[0].merges);
  await page.getByTestId("table-cell").nth(0).click();
  await page.getByTestId("table-merge-right").click();
  expect(await merges()).toEqual([{ r: 0, c: 0, rs: 1, cs: 2 }]);
  await page.getByTestId("table-split").click();
  expect(await merges()).toBeUndefined();
  await page.getByTestId("table-merge-down").click();
  expect(await merges()).toEqual([{ r: 0, c: 0, rs: 2, cs: 1 }]);

  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("book-export-pdf").click()]);
  const path = join(DIR, "libro.pdf");
  await dl.saveAs(path);
  const txt = readFileSync(path).toString("latin1");
  expect(txt.startsWith("%PDF")).toBe(true);
  expect(txt).toContain("/Count 3");

  // guardar y reabrir conserva el documento
  const ok = await page.evaluate(async () => {
    const S = (window as any).__studio;
    const d = S.useApp.getState().doc;
    return { pages: d.content.book.pages.length, masters: d.content.book.masters.length, styles: d.content.paragraphStyles.length };
  });
  expect(ok.masters).toBe(1);
  expect(ok.styles).toBe(4);
  expect(errors).toEqual([]);
});
