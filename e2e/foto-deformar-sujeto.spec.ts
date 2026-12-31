import { expect, test } from "@playwright/test";
import { DOC, boot } from "./helpers";

/** Imagen de prueba: fondo gris liso con un disco rojo (el "sujeto") en una capa de pintura. */
async function openScene(page: import("@playwright/test").Page) {
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const R: any = await import(/* @vite-ignore */ "/src/raster.ts");
    const st = (window as any).__studio.useApp.getState();
    await st.openDocument(D.createDocument({ width: 240, height: 160 }), "foto");
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 160;
    const g = c.getContext("2d")!;
    g.fillStyle = "#c8c8cd";
    g.fillRect(0, 0, 240, 160);
    g.fillStyle = "#be1e28";
    g.beginPath();
    g.arc(120, 80, 45, 0, Math.PI * 2);
    g.fill();
    const asset = R.commitFull(null, c);
    const s = (window as any).__studio.useApp.getState();
    s.commit("Imagen", (d: any) => ({
      ...D.addAsset(d, asset),
      layers: [
        {
          id: "L1",
          kind: "raster",
          name: "Escena",
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: "normal",
          x: 0,
          y: 0,
          width: 240,
          height: 160,
          assetId: asset.id,
        },
      ],
    }));
    s.setActive("L1");
  }, DOC);
}
const layer = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers[0]);

test("Foto: sesgar y perspectiva, seleccionar sujeto, refinar borde y licuar", async ({ page }) => {
  const errors = await boot(page);
  await openScene(page);
  await expect.poll(async () => (await layer(page))?.width).toBe(240);

  // Sesgar: 45° horizontal ensancha la capa.
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/photoOps.ts")).usePhotoDialog.getState().open("skew");
  });
  await expect(page.getByTestId("skew-preview")).toBeVisible();
  await page.getByTestId("skew-x").fill("45");
  await page.getByTestId("photo-dialog-ok").click();
  await expect.poll(async () => (await layer(page)).width).toBe(240 + 160);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await layer(page)).width).toBe(240);

  // Seleccionar sujeto: el disco queda seleccionado y el fondo no.
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/warpOps.ts")).selectSubjectAuto();
  });
  const sel = () =>
    page.evaluate(() => {
      const m = (window as any).__studio.useApp.getState().selMask;
      return m
        ? { x: m.x, y: m.y, w: m.width, h: m.height, c: m.data[Math.floor(m.height / 2) * m.width + Math.floor(m.width / 2)] }
        : null;
    });
  await expect.poll(sel).not.toBeNull();
  const s1 = (await sel())!;
  expect(s1.c).toBeGreaterThan(200);
  expect(s1.w).toBeGreaterThan(70);
  expect(s1.w).toBeLessThan(120);

  // Refinar borde: desplazar 6 px amplía y cancelar lo deja como estaba.
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/photoOps.ts")).usePhotoDialog.getState().open("refineEdge");
  });
  await page.getByTestId("refine-shift").fill("6");
  await expect.poll(async () => (await sel())!.w).toBeGreaterThan(s1.w + 8);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect.poll(async () => (await sel())!.w).toBe(s1.w);
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/photoOps.ts")).usePhotoDialog.getState().open("refineEdge");
  });
  await page.getByTestId("refine-feather").fill("8");
  await page.getByTestId("photo-dialog-ok").click();
  const soft = await page.evaluate(() => (window as any).__studio.useApp.getState().selMask.data.some((v: number) => v > 0 && v < 255));
  expect(soft).toBe(true);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));

  // Licuar: arrastrar el pincel "Empujar" cambia los píxeles de la capa.
  const before = await layer(page);
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/photoOps.ts")).usePhotoDialog.getState().open("liquify");
  });
  const cv = page.getByTestId("liq-canvas");
  await expect(cv).toBeVisible();
  await page.getByTestId("liq-radius").fill("100");
  const b = (await cv.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.5, { steps: 12 });
  await page.mouse.up();
  await page.getByTestId("photo-dialog-ok").click();
  await expect.poll(async () => (await layer(page)).assetId).not.toBe(before.assetId);
  expect((await layer(page)).width).toBe(240);
  expect(errors).toEqual([]);
});

test("Foto: quitar fondo con un clic deja el sujeto con máscara y se puede deshacer", async ({ page }) => {
  const errors = await boot(page);
  await openScene(page);
  await expect.poll(async () => (await layer(page))?.width).toBe(240);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("quitar fondo");
  await page.keyboard.press("Enter");
  await expect.poll(async () => !!(await layer(page)).mask).toBe(true);
  // La esquina queda transparente y el centro del disco se conserva.
  const alpha = () =>
    page.evaluate(async () => {
      const R: any = await import(/* @vite-ignore */ "/src/render.ts");
      const d = (window as any).__studio.useApp.getState().doc;
      await R.ensureAssets(d);
      const c = document.createElement("canvas");
      c.width = d.width;
      c.height = d.height;
      const g = c.getContext("2d")!;
      R.renderLayers(g, d);
      return [g.getImageData(5, 5, 1, 1).data[3], g.getImageData(120, 80, 1, 1).data[3]];
    });
  await expect.poll(alpha).toEqual([0, 255]);
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().selection)).toBeNull();
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await layer(page)).mask).toBeUndefined();
  expect(errors).toEqual([]);
});

test("Revelado: el botón Recortar lleva al recorte con proporción", async ({ page }) => {
  const errors = await boot(page);
  await openScene(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().switchWorkspace("revelado"));
  await page.getByTestId("reveal-crop").click();
  await page.getByLabel("Proporción").selectOption("3:2");
  const s = await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    return [st.wsUi.foto.tool, st.options.cropRatio];
  });
  expect(s).toEqual(["crop", "3:2"]);
  // Al arrastrar, el marco respeta la proporción.
  const box = (await page.locator(".viewport canvas").first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2 - 30);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 30, { steps: 4 });
  await page.mouse.up();
  const r = await page.evaluate(() => (window as any).__studio.useApp.getState().cropRect);
  expect(r.width / r.height).toBeCloseTo(1.5, 1);
  expect(errors).toEqual([]);
});

test("Foto: un trazado se convierte en selección", async ({ page }) => {
  const errors = await boot(page);
  await openScene(page);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const nodes = [
      [20, 20],
      [100, 20],
      [100, 70],
      [20, 70],
    ].map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 }));
    const path = D.newPathLayer({ subpaths: [{ closed: true, nodes }], fill: null, stroke: "#000000", strokeWidth: 2 });
    st.commit("Trazado", (d: any) => D.addLayer(d, path));
    (window as any).__studio.useApp.getState().setActive(path.id);
  }, DOC);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("trazado a seleccion");
  await page.getByRole("option", { name: /Selección desde la capa o trazado/ }).click();
  const read = () => page.evaluate(() => (window as any).__studio.useApp.getState().selection);
  await expect.poll(async () => !!(await read())).toBe(true);
  const sel = await read();
  expect(sel.x).toBeGreaterThanOrEqual(19);
  expect(sel.width).toBeLessThanOrEqual(83);
  expect(sel.width).toBeGreaterThanOrEqual(79);
  expect(sel.height).toBeGreaterThanOrEqual(49);
  expect(errors).toEqual([]);
});

test("Foto: deformar con malla mueve un punto, usa una forma, deforma la máscara y se deshace", async ({ page }) => {
  const errors = await boot(page);
  await openScene(page);
  await expect.poll(async () => (await layer(page))?.width).toBe(240);
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/maskOps.ts")).addMask("reveal");
  });
  const before = await layer(page);

  // Arrastrar la esquina superior izquierda hacia fuera agranda la capa y la máscara con ella.
  await page.keyboard.press("Control+k");
  await page.keyboard.type("deformar con malla");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("mesh-preview")).toBeVisible();
  const p = page.getByTestId("mesh-point-0").locator("circle").first();
  const b = (await p.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x - 30, b.y - 20, { steps: 5 });
  await page.mouse.up();
  await page.getByTestId("photo-dialog-ok").click();
  await expect.poll(async () => (await layer(page)).assetId).not.toBe(before.assetId);
  const after = await layer(page);
  expect(after.width).toBeGreaterThan(260);
  expect(after.x).toBeLessThan(0);
  expect(after.mask.assetId).not.toBe(before.mask.assetId);
  expect([after.mask.width, after.mask.height]).toEqual([after.width, after.height]);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await layer(page)).assetId).toBe(before.assetId);

  // Una forma prediseñada con su curvatura también se aplica.
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/photoOps.ts")).usePhotoDialog.getState().open("meshWarp");
  });
  await page.getByTestId("mesh-shape").selectOption("arch");
  await page.getByTestId("mesh-bend").fill("60");
  await page.getByTestId("photo-dialog-ok").click();
  await expect.poll(async () => (await layer(page)).height).toBeGreaterThan(190);
  expect(errors).toEqual([]);
});

test("Foto: marioneta clava chinchetas, mueve una parte, deforma la máscara y se deshace", async ({ page }) => {
  const errors = await boot(page);
  await openScene(page);
  await expect.poll(async () => (await layer(page))?.width).toBe(240);
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/maskOps.ts")).addMask("reveal");
  });
  const before = await layer(page);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("marioneta");
  await page.keyboard.press("Enter");
  const canvas = page.getByTestId("puppet-preview");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const at = (u: number, v: number) => [box.x + box.width * u, box.y + box.height * v] as const;
  // Dos chinchetas fijas a la izquierda y una a la derecha que se estira hacia fuera.
  for (const [u, v] of [
    [0.3, 0.3],
    [0.3, 0.7],
    [0.75, 0.5],
  ])
    await page.mouse.click(...at(u, v));
  await expect(page.getByTestId("puppet-pin-2")).toBeVisible();
  const [x, y] = at(0.75, 0.5);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y - 40, { steps: 6 });
  await page.mouse.up();
  await page.screenshot({ path: "test-results/marioneta.png" });
  await page.getByTestId("photo-dialog-ok").click();
  await expect.poll(async () => (await layer(page)).assetId).not.toBe(before.assetId);
  const after = await layer(page);
  expect(after.width).toBeGreaterThan(before.width + 20);
  expect(after.mask.assetId).not.toBe(before.mask.assetId);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await layer(page)).assetId).toBe(before.assetId);

  // Una chincheta se quita con su botón.
  await page.evaluate(async () => {
    (await import(/* @vite-ignore */ "/src/photoOps.ts")).usePhotoDialog.getState().open("puppet");
  });
  // El diálogo entra animado: pulsar sobre el lienzo espera a que esté quieto y usa su posición actual.
  await page.getByTestId("puppet-area").click();
  await page.getByTestId("puppet-remove").click();
  await expect(page.getByTestId("puppet-pin-0")).toHaveCount(0);
  expect(errors).toEqual([]);
});
