import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { DOC, boot, createFromHome, switchTo } from "./helpers";
import { advance, click, compare, frame, hover, openRive } from "./rive-player";

type Page = import("@playwright/test").Page;

/** Dos pantallas enlazadas (fundido al ir, deslizamiento al volver) y un botón con estados al pasar y al hacer clic. */
const build = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const png = document.createElement("canvas");
    png.width = 60;
    png.height = 40;
    const g = png.getContext("2d")!;
    g.fillStyle = "#f59e0b";
    g.fillRect(0, 0, 60, 40);
    g.fillStyle = "#064e3b";
    g.fillRect(8, 8, 20, 20);
    let ui = D.createUiData();
    const add = (n: any, parent: string | null) => {
      ui = D.addNode(ui, n, parent);
      return n.id as string;
    };
    const one = add(D.newUiNode("frame", { name: "Inicio", x: 0, y: 0, w: 360, h: 640, fill: "#f8fafc", clip: true }), null);
    const two = add(D.newUiNode("frame", { name: "Detalle", x: 500, y: 0, w: 360, h: 640, fill: "#0f172a", clip: true }), null);
    add(
      D.newUiNode("text", {
        name: "Título",
        x: 24,
        y: 40,
        w: 312,
        h: 44,
        text: "Hola Rive",
        fontSize: 32,
        fontWeight: 700,
        fill: "#0f172a",
      }),
      one,
    );
    add(
      D.newUiNode("rect", {
        name: "Tarjeta",
        x: 24,
        y: 110,
        w: 312,
        h: 150,
        radius: 20,
        fill: "#ffffff",
        effects: [{ kind: "shadow", x: 0, y: 8, blur: 24, spread: 0, color: "rgba(15,23,42,0.25)", inner: false }],
      }),
      one,
    );
    add(
      D.newUiNode("ellipse", {
        name: "Punto",
        x: 40,
        y: 130,
        w: 60,
        h: 60,
        fill: {
          type: "linear",
          angle: 90,
          stops: [
            { offset: 0, color: "#22d3ee" },
            { offset: 1, color: "#1e3a8a" },
          ],
        },
      }),
      one,
    );
    add(D.newUiNode("image", { name: "Foto", x: 200, y: 130, w: 120, h: 100, radius: 12, assetId: "a1" }), one);
    const next = add(D.newUiNode("rect", { name: "Ver", x: 24, y: 560, w: 312, h: 52, radius: 26, fill: "#2563eb" }), one);
    add(
      D.newUiNode("text", {
        name: "Título 2",
        x: 24,
        y: 40,
        w: 312,
        h: 44,
        text: "Detalle",
        fontSize: 32,
        fontWeight: 400,
        fill: "#f8fafc",
        textAlign: "center",
      }),
      two,
    );
    const back = add(D.newUiNode("rect", { name: "Volver", x: 24, y: 560, w: 312, h: 52, radius: 26, fill: "#f43f5e" }), two);
    // Botón con tres variantes.
    const btn = add(D.newUiNode("frame", { name: "Botón", x: 800, y: 800, w: 200, h: 60, radius: 14, fill: "#334155" }), null);
    const made = D.makeComponent(ui, btn, "Botón");
    ui = made.ui;
    const variant = (name: string, fill: string) => {
      const v = D.addVariant(ui, made.id, { Estado: name });
      ui = v.ui;
      const root = ui.components[v.id].rootId;
      ui = { ...ui, nodes: { ...ui.nodes, [root]: { ...ui.nodes[root], fill } } };
    };
    variant("Encima", "#16a34a");
    variant("Activo", "#eab308");
    const inst = D.instantiate(ui, made.id, one, { x: 80, y: 340 });
    ui = inst.ui;
    const link = (node: string, i: any) => {
      ui = D.addInteraction(ui, node, i).ui;
    };
    link(inst.id, { trigger: "hover", action: "variant", variant: { Estado: "Encima" } });
    link(inst.id, { trigger: "click", action: "variant", variant: { Estado: "Activo" } });
    link(next, { trigger: "click", action: "navigate", target: two, transition: { type: "dissolve", duration: 300, easing: "linear" } });
    link(back, { trigger: "click", action: "back", transition: { type: "slide-left", duration: 300, easing: "ease-out" } });
    ui = D.setFlowStart(ui, one);
    (window as any).__studio.useApp
      .getState()
      .commit("Diseño", (d: any) => ({
        ...d,
        assets: { ...d.assets, a1: { id: "a1", mime: "image/png", src: png.toDataURL(), width: 60, height: 40 } },
        ui,
      }));
    return { one, two, inst: inst.id };
  }, DOC);

/** La pantalla tal como la pinta la app, con la variante pedida en el botón. */
const appScreen = (page: Page, id: string, inst?: { id: string; state: string }) =>
  page
    .evaluate(
      async ([DOC, id, inst]: any) => {
        const D: any = await import(/* @vite-ignore */ DOC);
        const A: any = await import(/* @vite-ignore */ "/src/uiActions.ts" as string);
        const doc = (window as any).__studio.useApp.getState().doc;
        const ui = inst ? D.statefulUi(doc.ui, { [inst.id]: { Estado: inst.state } }) : doc.ui;
        const r = D.renderFrameSvg(ui, id, { assets: doc.assets, measurer: A.measurer });
        // En el lienzo de la app las fuentes del SVG son las de la página: se dibuja el SVG en el propio documento y se captura.
        const host = document.createElement("div");
        host.id = "rive-ref";
        host.style.cssText = "position:fixed;left:0;top:0;z-index:99999;background:#888;line-height:0";
        host.innerHTML = r.svg;
        document.getElementById("rive-ref")?.remove();
        document.body.appendChild(host);
      },
      [DOC, id, inst] as const,
    )
    .then(async () => {
      const shot = await page.locator("#rive-ref svg").screenshot();
      await page.evaluate(() => document.getElementById("rive-ref")?.remove());
      return `data:image/png;base64,${shot.toString("base64")}`;
    });

test("UI/Web a Rive: pantallas, transiciones, atrás y estados de un botón en el reproductor oficial", async ({ page, context }, info) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "UI / Web");
  const ids = await build(page);
  const download = page.waitForEvent("download");
  await page.locator('[data-act="export-rive"]').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.riv$/);
  const riv = readFileSync(await file.path());
  writeFileSync(info.outputPath("ui.riv"), riv);
  const player = await openRive(context, riv);
  expect(player.info).toMatchObject({ width: 360, height: 640, machines: 1 });
  const p = player.page;
  const check = async (name: string, ours: string) => {
    await advance(p, 0.05);
    const theirs = await frame(p);
    for (const [who, url] of [
      ["app", ours],
      ["rive", theirs],
    ])
      writeFileSync(info.outputPath(`${name}-${who}.png`), Buffer.from(url.split(",")[1], "base64"));
    expect.soft(await compare(p, ours, theirs), name).toBeLessThan(0.015);
  };
  await check("inicio", await appScreen(page, ids.one));
  await hover(p, 180, 370);
  await check("cursor", await appScreen(page, ids.one, { id: ids.inst, state: "Encima" }));
  await hover(p, 5, 5);
  await check("fuera", await appScreen(page, ids.one));
  await hover(p, 180, 370);
  await click(p, 180, 370);
  await advance(p, 0.05);
  await hover(p, 5, 5);
  await check("activo", await appScreen(page, ids.one, { id: ids.inst, state: "Activo" }));
  await click(p, 180, 586);
  await advance(p, 0.5);
  await check("detalle", await appScreen(page, ids.two));
  await click(p, 180, 586);
  await advance(p, 0.5);
  await check("de-vuelta", await appScreen(page, ids.one, { id: ids.inst, state: "Activo" }));
  console.log(await page.getByTestId("export-warnings").allTextContents());
  expect(errors).toEqual([]);
});

test("UI/Web a Rive: «después de un tiempo» navega y cambia el estado solo; «al presionar» dura lo que la presión", async ({
  page,
  context,
}) => {
  const errors = await boot(page);
  await createFromHome(page);
  await switchTo(page, "UI / Web");
  const ids = await build(page);
  await page.evaluate(
    async ([DOC, ids]: any) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      (window as any).__studio.useApp.getState().commit("Tiempos", (d: any) => {
        let ui = d.ui;
        ui = { ...ui, nodes: { ...ui.nodes, [ids.inst]: { ...ui.nodes[ids.inst], interactions: [] } } };
        ui = D.addInteraction(ui, ids.inst, { trigger: "press", action: "variant", variant: { Estado: "Encima" } }).ui;
        ui = D.addInteraction(ui, ids.one, {
          trigger: "after",
          delay: 800,
          action: "navigate",
          target: ids.two,
          transition: { type: "slide-left", duration: 200, easing: "linear" },
        }).ui;
        return { ...d, ui };
      });
    },
    [DOC, ids] as const,
  );
  const download = page.waitForEvent("download");
  await page.locator('[data-act="export-rive"]').click();
  const player = await openRive(context, readFileSync(await (await download).path()));
  const p = player.page;
  await advance(p, 0.1);
  const rest = await frame(p);
  await p.evaluate(() => (window as any).pointer("Down", 180, 370));
  await advance(p, 0.05);
  expect(await compare(p, await appScreen(page, ids.one, { id: ids.inst, state: "Encima" }), await frame(p))).toBeLessThan(0.015);
  await p.evaluate(() => (window as any).pointer("Up", 180, 370));
  await advance(p, 0.05);
  expect(await compare(p, rest, await frame(p))).toBeLessThan(0.002);
  await advance(p, 0.3);
  expect(await compare(p, rest, await frame(p)), "todavía no").toBeLessThan(0.002);
  await advance(p, 0.9);
  expect(await compare(p, await appScreen(page, ids.two), await frame(p))).toBeLessThan(0.015);
  expect(errors).toEqual([]);
});
