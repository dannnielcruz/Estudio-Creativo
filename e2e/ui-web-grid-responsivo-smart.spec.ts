import { expect, test } from "@playwright/test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { DOC, boot, createFromHome } from "./helpers";

// UI/Web: cuadrícula CSS, variantes responsivas, exportar HTML/sitio, Smart Animate y bibliotecas compartidas.
const DIR = mkdtempSync(join(tmpdir(), "estudio-uiweb-"));

test("UI: cuadrícula, responsivo y exportación HTML", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const ids = await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const f = uiActions.createNode("frame", null, {
      name: "Inicio",
      x: 0,
      y: 0,
      w: 400,
      h: 400,
      layout: { dir: "column", gap: 12, padT: 8, padR: 8, padB: 8, padL: 8, primary: "start", counter: "start" },
    });
    const kids = [1, 2, 3, 4].map((i) => uiActions.createNode("rect", f, { name: `Tarjeta ${i}`, w: 80, h: 60, sizeW: "fill" }));
    useUi.getState().setSel([f]);
    return { f, kids };
  });
  await page.getByTestId("al-grid").check();
  await page.getByTestId("al-cols").fill("2");
  const lay = await page.evaluate((f) => {
    const { uiActions, useUi } = (window as any).__studio;
    const ui = uiActions.getUi();
    const l = uiActions.layoutPage(ui, useUi.getState().pageId ?? ui.pages[0].id).find((r: any) => r.id === f);
    return l.children.map((c: any) => [Math.round(c.x), Math.round(c.y), Math.round(c.w)]);
  }, ids.f);
  expect(lay[0][1]).toBe(lay[1][1]); // misma fila
  expect(lay[2][1]).toBeGreaterThan(lay[0][1]); // la tercera baja
  expect(lay[1][0]).toBeGreaterThan(lay[0][0]);

  // versión responsiva
  await page.getByText("Responsivo", { exact: true }).first().click();
  await page.getByTestId("bp-desktop").click();
  const n = await page.evaluate(
    () => Object.values((window as any).__studio.uiActions.getUi().nodes).filter((x: any) => x.responsive).length,
  );
  expect(n).toBe(1);

  // exportar página HTML
  await page.evaluate((f) => (window as any).__studio.useUi.getState().setSel([f]), ids.f);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-export="html"]').click()]);
  const p = join(DIR, "pagina.html");
  await dl.saveAs(p);
  const html = readFileSync(p, "utf8");
  expect(html).toContain("display: grid");
  expect(html).toContain("<!doctype html>");

  const [dl2] = await Promise.all([page.waitForEvent("download"), page.locator('[data-export="site"]').click()]);
  const p2 = join(DIR, "sitio.zip");
  await dl2.saveAs(p2);
  const files = unzipSync(new Uint8Array(readFileSync(p2)));
  expect(Object.keys(files)).toContain("index.html");
  expect(errors).toEqual([]);
});

test("UI: Smart Animate en el prototipo y biblioteca compartida", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { uiActions, useUi } = (window as any).__studio;
    uiActions.ensureUi();
    const a = uiActions.createNode("frame", null, { name: "A", x: 0, y: 0, w: 300, h: 200 });
    const b = uiActions.createNode("frame", null, { name: "B", x: 400, y: 0, w: 300, h: 200 });
    uiActions.createNode("rect", a, { name: "Caja", x: 10, y: 10, w: 50, h: 50, fill: "#ff0000" });
    const btn = uiActions.createNode("rect", a, { name: "Ir", x: 100, y: 100, w: 80, h: 40 });
    uiActions.createNode("rect", b, { name: "Caja", x: 200, y: 100, w: 90, h: 50, fill: "#0000ff" });
    uiActions.commitUi("Flujo", (u: any) => D.setFlowStart(u, a));
    uiActions.commitUi(
      "Interacción",
      (u: any) =>
        D.addInteraction(u, btn, {
          trigger: "click",
          action: "navigate",
          target: b,
          transition: { type: "smart", duration: 1500, easing: "linear" },
        }).ui,
    );
    useUi.getState().setPlaying(true);
    return { a, b, btn };
  }, DOC);
  await expect(page.getByTestId("ui-player")).toBeVisible();
  await page.locator(`[data-hotspot="${ids.btn}"]`).click();
  await expect(page.getByTestId("smart-frame")).toBeVisible();
  await expect(page.getByTestId("smart-frame")).toBeHidden({ timeout: 5000 }); // termina y queda la pantalla destino
  await page.getByTestId("ui-player").locator("[data-act=close-player]").click();

  // biblioteca: publicar y volver a importar desde el archivo
  await page.evaluate((a) => {
    const { uiActions, useUi } = (window as any).__studio;
    useUi.getState().setSel([a]);
    uiActions.createComponentFromSelection();
  }, ids.a);
  await page.getByTestId("tab-assets").click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-act=lib-publish]").click()]);
  const p = join(DIR, "lib.estudio-lib");
  await dl.saveAs(p);
  const lib = JSON.parse(readFileSync(p, "utf8"));
  expect(lib.kind).toBe("estudio-library");
  expect(lib.components.length).toBe(1);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-act=lib-import]").click()]);
  await chooser.setFiles(p);
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__studio.uiActions.getUi().components).length)).toBe(2);
  const pages = await page.evaluate(() => (window as any).__studio.uiActions.getUi().pages.map((x: any) => x.name));
  expect(pages.some((n: string) => n.startsWith("Biblioteca"))).toBe(true);
  expect(errors).toEqual([]);
});
