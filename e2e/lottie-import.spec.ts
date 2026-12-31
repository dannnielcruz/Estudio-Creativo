import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

/** El reproductor oficial (lottie-web) es la referencia: lo importado debe verse como en él. */
const PLAYER = createRequire(import.meta.url).resolve("lottie-web/build/player/lottie.js");

const fixed = (k: unknown) => ({ a: 0, k });
const ease = { o: { x: [0.4], y: [0] }, i: { x: [0.2], y: [1] } };
const anim = (...keys: [number, unknown, object?][]) => ({
  a: 1,
  k: keys.map(([t, s, extra], i) => ({ t, s: Array.isArray(s) ? s : [s], ...(i < keys.length - 1 ? ease : {}), ...extra })),
});
const ks = (o: Record<string, unknown> = {}) => ({
  o: fixed(100),
  r: fixed(0),
  p: fixed([0, 0, 0]),
  a: fixed([0, 0, 0]),
  s: fixed([100, 100, 100]),
  ...o,
});
const layer = (ind: number, nm: string, ty: number, extra: object = {}) => ({
  ddd: 0,
  ind,
  nm,
  ty,
  sr: 1,
  ks: ks(),
  ip: 0,
  op: 60,
  st: 0,
  bm: 0,
  ...extra,
});
const tr = (o: Record<string, unknown> = {}) => ({
  ty: "tr",
  p: fixed([0, 0]),
  a: fixed([0, 0]),
  s: fixed([100, 100]),
  r: fixed(0),
  o: fixed(100),
  ...o,
});
const fill = (c: number[], o = 100) => ({ ty: "fl", c: fixed(c), o: fixed(o), r: 1 });
const stroke = (c: number[], w: number) => ({ ty: "st", c: fixed(c), o: fixed(100), w: fixed(w), lc: 2, lj: 2 });
const group = (it: object[], t: object = tr(), nm = "Grupo") => ({ ty: "gr", nm, it: [...it, t] });
const rect = (x: number, y: number, w: number, h: number, r = 0) => ({ ty: "rc", p: fixed([x, y]), s: fixed([w, h]), r: fixed(r) });
const ellipse = (x: number, y: number, w: number, h: number) => ({ ty: "el", p: fixed([x, y]), s: fixed([w, h]) });
const solid = (ind: number, nm: string, sc: string, sw: number, sh: number, extra: object = {}) =>
  layer(ind, nm, 1, { sc, sw, sh, ...extra });
// PNG de 2×2: cuatro colores.
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DwHwgZGP7/ZwACAB/uBfv1ZqJJAAAAAElFTkSuQmCC";

const fixture = {
  v: "5.9.0",
  fr: 30,
  ip: 0,
  op: 60,
  w: 400,
  h: 300,
  nm: "Prueba",
  assets: [
    { id: "img", w: 40, h: 40, u: "", p: PNG, e: 1 },
    { id: "fuera", w: 10, h: 10, u: "https://ejemplo.invalid/", p: "rastreo.png", e: 0 },
    { id: "pre", layers: [solid(1, "Dentro", "#8844cc", 30, 20, { ks: ks({ p: anim([0, [0, 0]], [30, [40, 30]]) }) })] },
  ],
  layers: [
    layer(1, "Control", 3, { ks: ks({ p: fixed([90, 80, 0]), r: anim([0, 0], [40, 70]) }) }),
    layer(2, "Cuadro", 4, {
      parent: 1,
      shapes: [
        group([rect(0, 0, 60, 40, 8), stroke([0, 0, 0], 4), fill([0.9, 0.2, 0.2])], tr({ p: anim([10, [0, 0]], [50, [30, 10]]) }), "Caja"),
      ],
    }),
    layer(3, "Dos figuras", 4, {
      ks: ks({
        p: {
          a: 1,
          k: [
            { t: 0, s: [200, 60, 0], to: [40, 60, 0], ti: [-40, 60, 0], ...ease },
            { t: 45, s: [320, 70, 0] },
          ],
        },
        s: anim([0, [100, 100, 100]], [30, [140, 80, 100]]),
        o: anim([0, 100], [60, 30]),
      }),
      shapes: [
        group([ellipse(-30, 0, 40, 40), fill([0.1, 0.5, 0.9])]),
        group(
          [
            { ty: "sr", sy: 1, pt: fixed(5), p: fixed([25, 0]), or: fixed(26), ir: fixed(11), r: fixed(15), os: fixed(0), is: fixed(0) },
            fill([0.95, 0.7, 0.1]),
          ],
          tr({ o: fixed(60) }),
        ),
      ],
    }),
    layer(4, "Recorte", 4, {
      shapes: [
        group([
          {
            ty: "sh",
            ks: fixed({
              c: false,
              v: [
                [20, 270],
                [120, 200],
                [220, 270],
              ],
              i: [
                [0, 0],
                [-40, 0],
                [0, 0],
              ],
              o: [
                [0, 0],
                [40, 0],
                [0, 0],
              ],
            }),
          },
          { ty: "tm", s: fixed(0), e: anim([0, 10], [40, 100]), o: fixed(0), m: 1 },
          stroke([0.1, 0.6, 0.3], 8),
        ]),
      ],
    }),
    layer(5, "Precomposición", 0, { refId: "pre", st: 10, ip: 10, w: 400, h: 300, ks: ks({ p: fixed([250, 130, 0]) }) }),
    layer(6, "Silueta", 4, { td: 1, shapes: [group([ellipse(330, 200, 70, 70), fill([0, 0, 0])])] }),
    solid(7, "Recortada", "#cc2277", 100, 60, { tt: 1, ks: ks({ p: anim([0, [270, 170]], [40, [320, 180]]) }) }),
    solid(8, "Con máscara", "#227799", 120, 80, {
      ks: ks({ p: fixed([20, 120, 0]), r: fixed(-8) }),
      hasMask: true,
      masksProperties: [
        {
          mode: "a",
          inv: false,
          o: fixed(100),
          x: fixed(0),
          pt: fixed({
            c: true,
            v: [
              [10, 10],
              [110, 20],
              [60, 75],
            ],
            i: [
              [0, 0],
              [0, 0],
              [0, 0],
            ],
            o: [
              [0, 0],
              [0, 0],
              [0, 0],
            ],
          }),
        },
      ],
    }),
    layer(9, "Foto", 2, { refId: "img", ks: ks({ p: fixed([180, 210, 0]), a: fixed([20, 20, 0]), r: anim([0, 0], [60, 90]) }) }),
    layer(10, "Degradado", 4, {
      shapes: [
        group([
          rect(200, 265, 120, 40),
          {
            ty: "gf",
            t: 1,
            o: fixed(100),
            r: 1,
            s: fixed([140, 265]),
            e: fixed([260, 265]),
            g: { p: 2, k: fixed([0, 1, 0, 0, 1, 0, 0, 1]) },
          },
        ]),
      ],
    }),
    layer(11, "Ajena", 2, { refId: "fuera" }),
    layer(12, "Con expresión", 3, { ks: ks({ p: { a: 0, k: [1, 2, 0], x: "window.__ejecutada = true; var $bm_rt = value;" } }) }),
  ],
};

async function official(page: Page, json: unknown, frames: number[]) {
  await page.addScriptTag({ path: PLAYER });
  return page.evaluate(
    async ([json, frames]) => {
      const lottie = (window as any).lottie;
      const data = json as any;
      const box = document.createElement("div");
      box.style.cssText = `position:fixed;left:0;top:0;width:${data.w}px;height:${data.h}px;opacity:0;pointer-events:none`;
      document.body.append(box);
      const a = lottie.loadAnimation({
        container: box,
        renderer: "canvas",
        loop: false,
        autoplay: false,
        animationData: structuredClone(data),
        rendererSettings: { dpr: 1 },
      });
      await new Promise<void>((done) => (a.isLoaded ? done() : a.addEventListener("DOMLoaded", () => done())));
      await new Promise((r) => setTimeout(r, 300)); // imágenes
      const out = (frames as number[]).map((f) => {
        // El reproductor no vuelve a pintar el fotograma en el que ya está.
        a.goToAndStop(f + 1, true);
        a.goToAndStop(f, true);
        const c = document.createElement("canvas");
        c.width = data.w;
        c.height = data.h;
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(box.querySelector("canvas")!, 0, 0, c.width, c.height);
        return c.toDataURL();
      });
      a.destroy();
      box.remove();
      return out;
    },
    [json, frames] as const,
  );
}

/** Parte de los píxeles que no coincide (se perdona 1 px de borde) y, si hay, una imagen de la diferencia. */
const diff = (page: Page, frames: number[], reference: string[]) =>
  page.evaluate(
    async ([DOC, frames, reference]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const M: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts" as string);
      const doc = (window as any).__studio.useApp.getState().doc;
      const out: { part: number; ours: string; theirs: string }[] = [];
      for (const [i, f] of (frames as number[]).entries()) {
        const comp = D.activeComp(D.getMotion(doc));
        const make = () => {
          const k = document.createElement("canvas");
          k.width = doc.width;
          k.height = doc.height;
          return k;
        };
        const drawn = make(),
          c = make();
        M.renderMotionFrame(drawn.getContext("2d")!, doc, comp, f / comp.fps, { transparent: true });
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(drawn, 0, 0);
        const img = new Image();
        img.src = (reference as string[])[i]!;
        await img.decode();
        const r = document.createElement("canvas");
        r.width = doc.width;
        r.height = doc.height;
        r.getContext("2d")!.drawImage(img, 0, 0);
        const a = g.getImageData(0, 0, c.width, c.height).data,
          b = r.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        const far = (p: Uint8ClampedArray, q: Uint8ClampedArray, x: number, y: number) => {
          const at = (y * c.width + x) * 4;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const to = ((y + dy) * c.width + x + dx) * 4;
              if (Math.abs(p[at]! - q[to]!) < 48 && Math.abs(p[at + 1]! - q[to + 1]!) < 48 && Math.abs(p[at + 2]! - q[to + 2]!) < 48)
                return false;
            }
          return true;
        };
        let bad = 0;
        for (let y = 1; y < c.height - 1; y++) for (let x = 1; x < c.width - 1; x++) if (far(a, b, x, y) || far(b, a, x, y)) bad++;
        out.push({ part: bad / (c.width * c.height), ours: c.toDataURL(), theirs: r.toDataURL() });
      }
      return out;
    },
    [DOC, frames, reference] as const,
  );

async function check(page: Page, frames: number[], reference: string[], name: string, max: number) {
  const out = await diff(page, frames, reference);
  const shots = process.env.CAPTURAS;
  if (shots) {
    const { writeFileSync } = await import("node:fs");
    out.forEach((o, i) => {
      writeFileSync(`${shots}/${name}-${frames[i]}-nuestro.png`, Buffer.from(o.ours.split(",")[1]!, "base64"));
      writeFileSync(`${shots}/${name}-${frames[i]}-oficial.png`, Buffer.from(o.theirs.split(",")[1]!, "base64"));
    });
  }
  for (const [i, o] of out.entries()) expect.soft(o.part, `${name}, fotograma ${frames[i]}`).toBeLessThan(max);
}

async function importFile(page: Page, data: unknown) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-act="import-lottie"]').click();
  await (
    await chooser
  ).setFiles({
    name: "prueba.json",
    mimeType: "application/json",
    buffer: Buffer.from(typeof data === "string" ? data : JSON.stringify(data)),
  });
}

const state = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const comp = D.activeComp(D.getMotion(doc));
    return {
      width: doc.width,
      height: doc.height,
      fps: comp.fps,
      duration: comp.duration,
      names: doc.layers.map((l: any) => l.name),
      kinds: [...new Set(doc.layers.map((l: any) => l.kind))],
    };
  }, DOC);

test("Importar Lottie: capas editables que se ven como en el reproductor oficial", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await boot(page);
  const outside: string[] = [];
  page.on("request", (r) => r.url().includes("ejemplo.invalid") && outside.push(r.url()));
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp
      .getState()
      .openDocument(D.createDocument({ width: 400, height: 300, background: null }), "motion");
  }, DOC);

  await importFile(page, "{ esto no es json");
  await expect(page.getByText("No es un archivo Lottie válido.")).toBeVisible();

  await importFile(page, fixture);
  const notes = page.getByTestId("lottie-warnings");
  await expect(notes).toContainText("expresiones: no se ejecutan");
  await expect(notes).toContainText("no se descarga nada");
  const s = await state(page);
  expect([s.width, s.height, s.fps, s.duration]).toEqual([400, 300, 30, 2]);
  expect(s.kinds).toEqual(expect.arrayContaining(["path", "raster", "shape"]));
  expect(s.names).toEqual(expect.arrayContaining(["Cuadro", "Dos figuras", "Recorte", "Dentro", "Recortada", "Con máscara", "Foto"]));
  expect(await page.evaluate(() => (window as any).__ejecutada)).toBeUndefined();
  expect(outside).toEqual([]);
  await notes.getByRole("button", { name: "Entendido" }).click();

  const frames = [0, 12, 27, 41, 59];
  await check(page, frames, await official(page, fixture, frames), "importado", 0.01);

  // Es una sola operación que se puede deshacer.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await state(page)).names).toEqual([]);
  // La imagen externa solo la pide el reproductor de referencia (aquí sin red); la app, nunca.
  expect(errors.filter((e) => !e.includes("ERR_TUNNEL") && !e.includes("Failed to load resource"))).toEqual([]);
});

test("Lottie propio: lo que exporta la app (huesos incluidos) se ve igual en el reproductor y al volver a importarlo", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const json = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const app = (window as any).__studio.useApp;
    await app.getState().openDocument(D.createDocument({ width: 400, height: 300, background: null }), "motion");
    const arm = D.newShapeLayer({ x: 100, y: 140, width: 150, height: 24, fill: "#d0342c", name: "Brazo" });
    const hand = D.newShapeLayer({ shape: "ellipse", x: 236, y: 132, width: 40, height: 40, fill: "#1d5fd6", name: "Mano" });
    app.getState().commit("Escena", (d: any) => {
      let x = D.addLayer(D.addLayer(d, arm, null), hand, null);
      x = D.withComp(x, null, (c: any) => {
        const a = D.newBone(D.rigOf(c), { x: 110, y: 152 }, { x: 180, y: 152 }, null);
        c = D.addBone(c, a);
        const b = D.newBone(D.rigOf(c), { x: 180, y: 152 }, { x: 250, y: 153 }, a.id);
        c = D.addBone(c, b);
        c = D.setBind(c, arm.id, { mode: "rigid", boneId: a.id });
        c = D.setBind(c, hand.id, { mode: "rigid", boneId: b.id });
        return { ...c, duration: 2 };
      });
      const c = D.activeComp(D.getMotion(x));
      x = D.toggleAnimated(x, null, c.rig.bones[0].id, "rotation", 0);
      x = D.setPropValue(x, null, c.rig.bones[0].id, "rotation", 50, 1.5);
      x = D.toggleAnimated(x, null, c.rig.bones[1].id, "rotation", 0);
      return D.setPropValue(x, null, c.rig.bones[1].id, "rotation", -70, 1.5);
    });
    const d = app.getState().doc;
    return D.exportLottie(d, D.activeComp(D.getMotion(d))).json;
  }, DOC);
  const frames = [0, 15, 30, 45, 59];
  const reference = await official(page, json, frames);
  await check(page, frames, reference, "huesos", 0.006);

  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    await (window as any).__studio.useApp
      .getState()
      .openDocument(D.createDocument({ width: 400, height: 300, background: null }), "motion");
  }, DOC);
  await importFile(page, json);
  await expect.poll(async () => (await state(page)).names.length).toBe(2);
  await check(page, frames, reference, "vuelta", 0.006);
  expect(errors).toEqual([]);
});
