import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome, DOC, switchTo } from "./helpers";

/** Las mismas teclas y gestos en todos los modos (ADR 0069). */
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const v = (window as any).__studio.useVector?.getState();
    return {
      layers: s.doc.layers.map((l: any) => ({
        id: l.id,
        x: l.x,
        y: l.y,
        w: l.width,
        opacity: l.opacity,
        locked: !!l.locked,
        visible: l.visible,
        group: l.groupId ?? null,
      })),
      active: s.activeLayerId,
      sel: s.layerSel as string[],
      vsel: (v?.sel ?? []) as string[],
    };
  });

/** Dos rectángulos separados en un lienzo de Foto, con la herramienta Mover. */
async function twoRects(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await addRectLayer(page);
  await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    st.commit("Separar", (d: any) => ({
      ...d,
      layers: d.layers.map((l: any, i: number) => ({ ...l, x: 100 + i * 400, y: 100, width: 200, height: 160 })),
    }));
    st.setActive(null);
    st.setTool("move");
  });
  return errors;
}

/** Punto de la pantalla que corresponde a un punto del documento en el lienzo de Foto. */
async function at(page: Page, x: number, y: number) {
  const box = (await page.locator(".ws .stage canvas").first().boundingBox())!;
  const w = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.width);
  const k = box.width / w;
  return { x: box.x + x * k, y: box.y + y * k };
}

async function click(page: Page, x: number, y: number, keys: string[] = []) {
  const p = await at(page, x, y);
  for (const k of keys) await page.keyboard.down(k);
  await page.mouse.click(p.x, p.y);
  for (const k of keys) await page.keyboard.up(k);
}

test.describe("Órdenes universales", () => {
  test("Foto: Mayús y ⌘+Mayús + clic eligen varias capas en el lienzo y se mueven juntas", async ({ page }) => {
    const errors = await twoRects(page);
    await click(page, 200, 180);
    expect((await state(page)).sel).toHaveLength(1);
    await click(page, 600, 180, ["Control", "Shift"]);
    expect((await state(page)).sel).toHaveLength(2);
    await expect(page.getByTestId("bounds-extra")).toHaveCount(1);
    // Mayús + clic sobre una ya elegida la quita; otra vez, la devuelve.
    await click(page, 600, 180, ["Shift"]);
    expect((await state(page)).sel).toHaveLength(1);
    await click(page, 600, 180, ["Shift"]);
    expect((await state(page)).sel).toHaveLength(2);

    const before = (await state(page)).layers;
    await page.keyboard.press("Shift+ArrowRight");
    const after = (await state(page)).layers;
    expect(after.map((l: any, i: number) => l.x - before[i].x)).toEqual([10, 10]);

    await page.keyboard.press("5");
    expect((await state(page)).layers.map((l: any) => l.opacity)).toEqual([0.5, 0.5]);
    await page.keyboard.press("Control+g");
    const grouped = (await state(page)).layers;
    expect(grouped[0].group).toBeTruthy();
    expect(grouped[0].group).toBe(grouped[1].group);
    await page.keyboard.press("Control+Shift+g");
    expect((await state(page)).layers.every((l: any) => !l.group)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("Foto: recuadro desde el hueco, duplicar, copiar, pegar, ordenar, bloquear, ocultar y borrar", async ({ page }) => {
    const errors = await twoRects(page);
    const a = await at(page, 40, 40);
    const b = await at(page, 700, 320);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    expect((await state(page)).sel).toHaveLength(2);

    await page.keyboard.press("Control+j");
    expect((await state(page)).layers).toHaveLength(4);
    expect((await state(page)).sel).toHaveLength(2);
    await page.keyboard.press("Delete");
    expect((await state(page)).layers).toHaveLength(2);

    await page.keyboard.press("Control+Alt+a");
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect.poll(async () => (await state(page)).layers.length).toBe(4);

    const top = (await state(page)).sel;
    await page.keyboard.press("Control+Shift+BracketLeft");
    expect((await state(page)).layers.slice(0, 2).map((l: any) => l.id)).toEqual(top);
    await page.keyboard.press("Control+Shift+l");
    expect((await state(page)).layers.filter((l: any) => l.locked)).toHaveLength(2);
    await page.keyboard.press("Control+Shift+l");
    await page.keyboard.press("Control+Shift+h");
    expect((await state(page)).layers.filter((l: any) => !l.visible)).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  test("Foto: la transformación libre abarca todas las capas elegidas", async ({ page }) => {
    const errors = await twoRects(page);
    await page.keyboard.press("Control+Alt+a");
    await page.keyboard.press("Control+t");
    await expect(page.getByTestId("free-transform")).toBeVisible();
    const from = (await page.locator('[data-handle="1,1"]').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x - 80, from.y - 30, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.press("Enter");
    const after = (await state(page)).layers;
    expect(after[0].w).toBeLessThan(200);
    expect(after[1].w).toBeCloseTo(after[0].w, 3);
    expect(errors).toEqual([]);
  });

  test("Vector: las mismas teclas; UI: copiar, pegar, seleccionar todo y ordenar", async ({ page }) => {
    const errors = await twoRects(page);
    await switchTo(page, "Vector");
    await page.keyboard.press("Control+a");
    expect((await state(page)).vsel).toHaveLength(2);
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect.poll(async () => (await state(page)).layers.length).toBe(4);
    await page.keyboard.press("Control+j");
    expect((await state(page)).layers).toHaveLength(6);
    await page.keyboard.press("Delete");
    expect((await state(page)).layers).toHaveLength(4);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+Shift+a");
    expect((await state(page)).vsel).toHaveLength(0);

    await switchTo(page, "UI / Web");
    await expect(page.locator(".ws-ui .ui-loading")).toHaveCount(0);
    const nodes = () => page.evaluate(() => Object.keys((window as any).__studio.useApp.getState().doc.ui.nodes).length);
    const n = await nodes();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    expect(await nodes()).toBe(n * 2);
    await page.keyboard.press("Control+j");
    expect(await nodes()).toBe(n * 3);
    await page.keyboard.press("Control+x");
    expect(await nodes()).toBe(n * 2);
    expect(errors).toEqual([]);
  });
});

test("Video: copiar, cortar y pegar clips en el cabezal", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Video");
  const clips = () =>
    page.evaluate(() =>
      (window as any).__studio.useApp
        .getState()
        .doc.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => ({ id: c.id, start: c.start, track: t.id }))),
    );
  await page.getByTestId("tab-titles").click();
  await page.getByTestId("title-preset").first().click();
  await expect.poll(async () => (await clips()).length).toBe(1);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  let now = await clips();
  expect(now).toHaveLength(2);
  expect(now[1].track).toBe(now[0].track);
  expect(now[1].start).toBeGreaterThan(now[0].start);
  await page.keyboard.press("Control+x");
  expect(await clips()).toHaveLength(1);
  await page.keyboard.press("Control+v");
  now = await clips();
  expect(now).toHaveLength(2);
  expect(errors).toEqual([]);
});

test("Motion: copiar fotogramas clave y capas animadas", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  await switchTo(page, "Motion");
  await page.evaluate(() => {
    const st = (window as any).__studio.useApp.getState();
    st.setActive(st.doc.layers.at(-1).id);
  });
  const motion = () =>
    page.evaluate(() => {
      const d = (window as any).__studio.useApp.getState().doc;
      const comp = d.timeline.comps.find((c: any) => c.id === d.timeline.activeComp) ?? d.timeline.comps[0];
      return { layers: d.layers.length, xs: d.layers.map((l: any) => comp?.anims[l.id]?.tracks.x?.length ?? 0) };
    });
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const m = (window as any).__studio.useMotion;
    const st = (window as any).__studio.useApp.getState();
    const id = st.activeLayerId;
    st.commit("Clave", (d: any) => {
      const comps = d.timeline.comps.length ? d.timeline.comps : [{ id: "c1", name: "C", fps: 30, duration: 5, anims: {} }];
      const anim = {
        values: {},
        tracks: { x: [{ ...D.newKeyframe(0, 40), id: "k1" }] },
        parentId: null,
        pathLayerId: null,
        autoOrient: false,
        inT: 0,
        outT: null,
      };
      return { ...d, timeline: { ...d.timeline, activeComp: comps[0].id, comps: [{ ...comps[0], anims: { [id]: anim } }] } };
    });
    m.getState().setSelKeys([{ layerId: id, prop: "x", id: "k1" }]);
    m.getState().setT(1);
  }, DOC);
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  expect((await motion()).xs).toEqual([2]);
  await page.keyboard.press("Control+Shift+a");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await expect.poll(async () => (await motion()).layers).toBe(2);
  expect((await motion()).xs).toEqual([2, 2]);
  await page.keyboard.press("Control+j");
  expect((await motion()).xs).toEqual([2, 2, 2]);
  await page.keyboard.press("Delete");
  expect((await motion()).layers).toBe(2);
  expect(errors).toEqual([]);
});
