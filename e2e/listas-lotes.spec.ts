import { expect, test } from "@playwright/test";
import path from "node:path";
import { readFileSync } from "node:fs";
import { boot, DOC } from "./helpers";

test("Lote: varias fotos reducidas y convertidas en un .zip", async ({ page }) => {
  const errors = await boot(page);
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 800;
    c.getContext("2d")!.fillRect(0, 0, 800, 800);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.evaluate(async () => {
    const m: any = await import("/src/components/BatchDialog.tsx");
    m.useBatch.getState().show(true);
  });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("batch-pick").click()]);
  const buffer = Buffer.from(png, "base64");
  await chooser.setFiles([
    { name: "a.png", mimeType: "image/png", buffer },
    { name: "a.jpg", mimeType: "image/png", buffer },
  ]);
  await expect(page.getByTestId("batch-count")).toHaveText("2 fotos");
  await page.getByTestId("batch-max").selectOption("720");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Aplicar|Aceptar/ }).click()]);
  const out = path.join(test.info().outputDir, "fotos.zip");
  await dl.saveAs(out);
  const zip = readFileSync(out).toString("latin1");
  expect(zip.startsWith("PK")).toBe(true);
  expect(zip).toContain("a.jpg");
  expect(zip).toContain("a-2.jpg");
  expect(errors).toEqual([]);
});

test("Texto: viñetas y números en la capa", async ({ page }) => {
  await boot(page);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await chooser.setFiles(path.join(process.cwd(), "e2e", "fixtures", "prueba.dng"));
  await page.getByTestId("raw-open").click();
  await page.getByTestId("reveal-heal").click();
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const t = D.newTextLayer({ x: 10, y: 10, text: "uno\ndos" });
    st.commit("Texto", (d: any) => D.addLayer(d, t, null));
    st.setActive(t.id);
  }, DOC);
  const text = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.find((l: any) => l.kind === "text").text);
  await page.getByTestId("text-bullets").click();
  expect(await text()).toBe("• uno\n• dos");
  await page.getByTestId("text-numbers").click();
  expect(await text()).toBe("1. uno\n2. dos");
});

test("Lote con una acción: se aplica a cada foto y el proyecto abierto no cambia", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("estudio.macros.v1", JSON.stringify([{ id: "m1", name: "Espejo", steps: ["imagen.voltear-h"] }])),
  );
  const errors = await boot(page);
  // mitad izquierda roja
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 20;
    const g = c.getContext("2d")!;
    g.fillStyle = "#0000ff";
    g.fillRect(0, 0, 40, 20);
    g.fillStyle = "#ff0000";
    g.fillRect(0, 0, 20, 20);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.evaluate(async () => {
    const m: any = await import("/src/components/BatchDialog.tsx");
    m.useBatch.getState().show(true);
  });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("batch-pick").click()]);
  await chooser.setFiles([{ name: "a.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") }]);
  await page.getByTestId("batch-action").selectOption("m1");
  await page.getByTestId("batch-format").selectOption("png");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Aplicar|Aceptar/ }).click()]);
  const out = path.join(test.info().outputDir, "a.png");
  await dl.saveAs(out);
  const left = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    return Array.from(g.getImageData(5, 5, 1, 1).data);
  }, readFileSync(out).toString("base64"));
  expect(left).toEqual([0, 0, 255, 255]);
  const state = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { doc: s.doc, recents: s.recents.length };
  });
  expect(state).toEqual({ doc: null, recents: 0 });
  expect(errors).toEqual([]);
});
