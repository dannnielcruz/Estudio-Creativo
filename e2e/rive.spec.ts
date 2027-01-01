import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";
import { advance, click, compare, frame, openRive } from "./rive-player";

/** Composición con formas, degradado, trazado recortado, texto, imagen, máscara, padre, mate y estados. */
async function build(page: import("@playwright/test").Page) {
  return page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const png = document.createElement("canvas");
    png.width = 80;
    png.height = 60;
    const g = png.getContext("2d")!;
    g.fillStyle = "#ffaa00";
    g.fillRect(0, 0, 80, 60);
    g.fillStyle = "#3300ff";
    g.fillRect(10, 10, 30, 30);
    const rect = D.newShapeLayer({
      x: 60,
      y: 60,
      width: 200,
      height: 140,
      fill: "#e11d48",
      stroke: "#ffffff",
      strokeWidth: 10,
      radius: 24,
      name: "Caja",
    });
    const ell = D.newPathLayer({
      x: 700,
      y: 80,
      subpaths: D.ellipsePath(180, 180),
      fill: {
        type: "linear",
        angle: 90,
        stops: [
          { offset: 0, color: "#22d3ee" },
          { offset: 1, color: "#1e3a8a" },
        ],
      },
      name: "Disco",
    });
    const path = D.newPathLayer({
      x: 420,
      y: 420,
      fill: null,
      stroke: "#facc15",
      strokeWidth: 16,
      cap: "round",
      subpaths: D.linePath(360, 120),
    });
    const text = D.newTextLayer({ x: 80, y: 600, text: "Hola Rive", fontSize: 130, color: "#111827" });
    const photo = { ...D.newRasterLayer({ width: 1000, height: 800 }, "Foto", "a1", { width: 240, height: 180 }), x: 700, y: 560 };
    s.commit("Capas", (d: any) => {
      let x = {
        ...d,
        width: 1000,
        height: 800,
        background: "#dbeafe",
        layers: [],
        assets: { a1: { id: "a1", mime: "image/png", src: png.toDataURL(), width: 80, height: 60 } },
      };
      for (const l of [rect, ell, path, text, photo]) x = D.addLayer(x, l, null);
      x = D.toggleAnimated(x, null, rect.id, "x", 0);
      x = D.setPropValue(x, null, rect.id, "x", 260, 2);
      x = D.toggleAnimated(x, null, rect.id, "rotation", 0);
      x = D.setPropValue(x, null, rect.id, "rotation", 90, 2);
      x = D.toggleAnimated(x, null, ell.id, "opacity", 0);
      x = D.setPropValue(x, null, ell.id, "opacity", 30, 2);
      x = D.toggleAnimated(x, null, path.id, "trimEnd", 0);
      x = D.setPropValue(x, null, path.id, "trimEnd", 20, 2);
      x = D.toggleAnimated(x, null, text.id, "y", 0);
      x = D.setPropValue(x, null, text.id, "y", -60, 2);
      x = D.setParent(x, null, photo.id, ell.id);
      x = D.toggleAnimated(x, null, ell.id, "scaleX", 0);
      x = D.setPropValue(x, null, ell.id, "scaleX", 60, 2);
      return x;
    });
    await (await import(/* @vite-ignore */ "/src/render.ts" as string)).ensureAssets((window as any).__studio.useApp.getState().doc);
  }, DOC);
}

/** El fotograma que pinta la app en el instante `t`. */
const appFrame = (page: import("@playwright/test").Page, t: number) =>
  page.evaluate(async (t) => {
    const R: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts" as string);
    const doc = (window as any).__studio.useApp.getState().doc;
    const comp = doc.timeline.comps.find((c: any) => c.id === doc.timeline.activeComp) ?? doc.timeline.comps[0];
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    R.renderMotionFrame(c.getContext("2d")!, doc, comp, t, { transparent: false });
    return c.toDataURL();
  }, t);

async function exportRiv(page: import("@playwright/test").Page) {
  await page
    .locator("select")
    .filter({ has: page.locator('option[value="riv"]') })
    .selectOption("riv");
  const download = page.waitForEvent("download");
  await page.locator('[data-act="export-motion"]').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.riv$/);
  return readFileSync(await file.path());
}

test("Motion a Rive: abre en el reproductor oficial y se ve como en la app", async ({ page, context }, info) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  await build(page);
  const riv = await exportRiv(page);
  writeFileSync(info.outputPath("motion.riv"), riv);
  const player = await openRive(context, riv);
  expect(player.info).toMatchObject({ width: 1000, height: 800, machines: 1, animations: 1 });
  let at = 0;
  for (const t of [0, 1, 1.9]) {
    await advance(player.page, t - at);
    at = t;
    const [ours, theirs] = [await appFrame(page, t), await frame(player.page)];
    for (const [name, url] of [
      ["app", ours],
      ["rive", theirs],
    ])
      writeFileSync(info.outputPath(`${name}-${t}.png`), Buffer.from(url.split(",")[1], "base64"));
    expect(await compare(player.page, ours, theirs), `fotograma ${t}s`).toBeLessThan(0.015);
  }
  await expect(page.getByTestId("export-warnings")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Motion a Rive: los estados responden al clic en el reproductor y lo no traducible se avisa", async ({ page, context }) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  await build(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    s.commit("Estados", (d: any) => {
      const rect = d.layers.find((l: any) => l.name === "Caja");
      let x = D.toggleAnimated(d, null, rect.id, "blur", 0);
      x = D.setPropValue(x, null, rect.id, "blur", 12, 2);
      const comp = D.activeComp(D.getMotion(x));
      return D.updateComposition(x, comp.id, {
        states: [
          { id: "a", name: "Quieto", start: 0, end: 0.1, loop: true, on: { click: "b" } },
          { id: "b", name: "Final", start: 1.9, end: 2, loop: true, on: { click: "a" } },
        ],
      });
    });
  }, DOC);
  const riv = await exportRiv(page);
  const player = await openRive(context, riv);
  await advance(player.page, 0.05);
  const rest = await frame(player.page);
  await click(player.page, 500, 400);
  await advance(player.page, 0.3);
  const end = await frame(player.page);
  expect(await compare(player.page, rest, end)).toBeGreaterThan(0.03);
  await click(player.page, 500, 400);
  await advance(player.page, 0.05);
  expect(await compare(player.page, rest, await frame(player.page))).toBeLessThan(0.005);
  await expect(page.getByTestId("export-warnings")).toContainText("Caja");
  expect(errors).toEqual([]);
});

test("Motion a Rive: máquina de escribir, mate, cámara 2.5D, guiones y máscara se ven como en la app", async ({ page, context }, info) => {
  const errors = await boot(page);
  await createFromHome(page, "Motion");
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio.useApp.getState();
    const text = D.newTextLayer({ x: 60, y: 80, text: "Escribe\ndos líneas", fontSize: 110, color: "#0f172a", align: "center" });
    const card = D.newShapeLayer({ x: 560, y: 80, width: 340, height: 260, fill: "#10b981" });
    const hole = D.newShapeLayer({ x: 640, y: 120, width: 200, height: 200, shape: "ellipse", fill: "#000000" });
    const dashed = D.newPathLayer({
      x: 80,
      y: 420,
      fill: "#f472b6",
      stroke: "#1f2937",
      strokeWidth: 10,
      dash: [30, 18],
      subpaths: D.ellipsePath(300, 240),
    });
    const masked = D.newShapeLayer({
      x: 560,
      y: 440,
      width: 300,
      height: 220,
      fill: "#7c3aed",
      name: "Con sombra",
      fx: { shadow: { enabled: true, color: "#000000", dx: 14, dy: 18, blur: 20, opacity: 0.5 } },
    });
    s.commit("Capas", (d: any) => {
      let x = { ...d, width: 1000, height: 800, background: "#ffffff", layers: [] };
      for (const l of [text, hole, card, dashed, masked]) x = D.addLayer(x, l, null);
      x = D.toggleAnimated(x, null, text.id, "reveal", 0);
      x = D.setPropValue(x, null, text.id, "reveal", 0, 0);
      x = D.setPropValue(D.toggleKeyframe(x, null, text.id, "reveal", 2), null, text.id, "reveal", 100, 2);
      x = D.setMatte(x, null, card.id, { layerId: hole.id, mode: "alpha" });
      x = D.toggleAnimated(x, null, masked.id, "z", 0);
      x = D.setPropValue(x, null, masked.id, "z", 600, 2);
      x = D.toggleAnimated(x, null, dashed.id, "scaleY", 0);
      x = D.setPropValue(x, null, dashed.id, "scaleY", 140, 2);
      return x;
    });
  }, DOC);
  const riv = await exportRiv(page);
  const player = await openRive(context, riv);
  let at = 0;
  for (const t of [0, 1.02, 1.9]) {
    await advance(player.page, t - at);
    at = t;
    const [ours, theirs] = [await appFrame(page, t), await frame(player.page)];
    for (const [name, url] of [
      ["app", ours],
      ["rive", theirs],
    ])
      writeFileSync(info.outputPath(`${name}-${t}.png`), Buffer.from(url.split(",")[1], "base64"));
    expect.soft(await compare(player.page, ours, theirs), `fotograma ${t}s`).toBeLessThan(0.02);
  }
  console.log(await page.getByTestId("export-warnings").allTextContents());
  expect(errors).toEqual([]);
});
