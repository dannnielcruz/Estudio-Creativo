import { expect, test, type Page } from "@playwright/test";
import { DOC, boot } from "./helpers";

const rect = (id: string, x: number, y: number, width: number, height: number, fill: string) => ({
  id,
  kind: "shape",
  shape: "rect",
  name: id,
  visible: true,
  locked: false,
  opacity: 1,
  blendMode: "normal",
  x,
  y,
  width,
  height,
  fill,
  stroke: null,
  strokeWidth: 0,
  radius: 0,
});

async function open(page: Page) {
  const errors = await boot(page);
  await page.evaluate(
    async ([DOC, layers]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const app = (window as any).__studio.useApp;
      await app.getState().openDocument(D.createDocument({ width: 640, height: 360, background: "#ffffff" }), "motion");
      app.getState().commit("Capas", (d: any) => ({ ...d, layers }));
      app.getState().setActive(null);
    },
    [DOC, [rect("Brazo", 200, 165, 240, 30, "#d0342c"), rect("Mano", 430, 160, 40, 40, "#1d5fd6")]] as const,
  );
  // En la tablet vertical los paneles son pestañas de la hoja inferior.
  const tab = page.getByRole("tab", { name: "Huesos" }).or(page.locator(".bsheet button", { hasText: /^Huesos$/ }));
  if (page.viewportSize()!.width === 1048) {
    await page.waitForTimeout(1200);
    await tab.first().tap();
  } else await page.locator(".side-section", { hasText: "Huesos" }).locator(".side-toggle").click();
  return errors;
}

/** Punto del documento en coordenadas de pantalla. */
async function at(page: Page, x: number, y: number) {
  const box = (await page.locator(".mo-svg").boundingBox())!;
  return { x: box.x + (x / 640) * box.width, y: box.y + (y / 360) * box.height };
}
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from),
    b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
}

/** Color del fotograma exportado (el mismo dibujante que usan video, GIF y PNG). */
const pixel = (page: Page, t: number, x: number, y: number) =>
  page.evaluate(
    async ([DOC, t, x, y]) => {
      const D: any = await import(/* @vite-ignore */ DOC as string);
      const M: any = await import(/* @vite-ignore */ "/src/motion/motionRender.ts" as string);
      const doc = (window as any).__studio.useApp.getState().doc;
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 360;
      const ctx = c.getContext("2d")!;
      M.renderMotionFrame(ctx, doc, D.activeComp(D.getMotion(doc)), t);
      const d = ctx.getImageData(x as number, y as number, 1, 1).data;
      return d[0]! > 150 && d[1]! < 100 ? "rojo" : d[2]! > 150 && d[0]! < 100 ? "azul" : d[1]! > 200 ? "blanco" : "otro";
    },
    [DOC, t, x, y] as const,
  );

/** El mismo punto en el lienzo de la vista previa. */
const previewPixel = (page: Page, x: number, y: number) =>
  page.locator(".mo-stage canvas").evaluate(
    (c: HTMLCanvasElement, [x, y]) => {
      const d = c.getContext("2d")!.getImageData((x! / 640) * c.width, (y! / 360) * c.height, 1, 1).data;
      return d[0]! > 150 && d[1]! < 100 ? "rojo" : d[2]! > 150 && d[0]! < 100 ? "azul" : "otro";
    },
    [x, y],
  );

const comp = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    return D.activeComp(D.getMotion((window as any).__studio.useApp.getState().doc));
  }, DOC);

const setTime = (page: Page, t: number) => page.evaluate((t) => (window as any).__studio.useMotion.getState().setT(t), t);
const select = (page: Page, id: string) => page.evaluate((id) => (window as any).__studio.useApp.getState().setActive(id), id);

test("Motion: esqueleto, capa en malla y pegada, cinemática directa e inversa y exportación", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await open(page);

  // Dos huesos encadenados sobre el brazo, dibujados en el lienzo.
  await page.locator('[data-rig-mode="draw"]').click();
  await drag(page, [210, 180], [320, 180]);
  await drag(page, [321, 181], [430, 182]);
  let c = await comp(page);
  expect(c.rig.bones).toHaveLength(2);
  expect(c.rig.bones[1].parentId).toBe(c.rig.bones[0].id);

  // El brazo se dobla con los huesos; la mano va pegada al segundo.
  await select(page, "Brazo");
  await page.getByTestId("rig-bind").selectOption("mesh");
  await select(page, "Mano");
  await page.getByTestId("rig-bind").selectOption("rigid:" + c.rig.bones[1].id);

  // Cinemática directa con fotogramas: girar el primer hueso hacia abajo en t=1.
  await page.locator('[data-rig-mode="pose"]').click();
  await page.locator('[data-act="rig-key"]').click();
  await setTime(page, 1);
  await drag(page, [265, 180], [265, 232]);
  c = await comp(page);
  const [a, b] = c.rig.bones;
  const rot = c.anims[a.id].tracks.rotation;
  expect(rot.map((k: any) => k.t)).toEqual([0, 1]);
  expect(rot[1].v).toBeGreaterThan(30);

  // En reposo la mano está a la derecha; posada, ha bajado con el brazo. Igual en vista previa y exportación.
  expect(await pixel(page, 0, 455, 180)).toBe("azul");
  expect(await pixel(page, 1, 455, 180)).toBe("blanco");
  const ang = (rot[1].v * Math.PI) / 180;
  const along = (d: number): [number, number] => [Math.round(210 + d * Math.cos(ang)), Math.round(180 + d * Math.sin(ang))];
  expect(await pixel(page, 1, ...along(245))).toBe("azul");
  expect(await pixel(page, 1, ...along(60))).toBe("rojo");
  await expect.poll(() => previewPixel(page, ...along(245))).toBe("azul");
  await expect.poll(() => previewPixel(page, ...along(60))).toBe("rojo");
  const shots = process.env.CAPTURAS;
  if (shots) {
    await page.screenshot({ path: `${shots}/huesos-claro.png` });
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      document.documentElement.setAttribute("data-contrast", "high");
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${shots}/huesos-oscuro-contraste.png` });
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "light");
      document.documentElement.removeAttribute("data-contrast");
    });
  }
  // La línea de tiempo muestra las filas de los huesos.
  await expect(page.getByTestId("bone-row")).toHaveCount(2);

  // Cinemática inversa en el segundo hueso: arrastrar el objetivo mueve la punta.
  await setTime(page, 0);
  await page.locator(".mo-bones button", { hasText: b.name }).first().click();
  await page.locator('[data-act="rig-ik"]').click();
  await setTime(page, 1.5);
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const app = (window as any).__studio.useApp;
    // En t=1,5 se parte del reposo para que el objetivo sea lo único que mueve el brazo.
    app.getState().commit("Reposo", (d: any) => {
      const c = D.activeComp(D.getMotion(d));
      return D.setPropValue(d, null, c.rig.bones[0].id, "rotation", 0, 1.5);
    });
  }, DOC);
  await drag(page, [430, 182], [360, 90]);
  const tip = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const d = (window as any).__studio.useApp.getState().doc;
    const c = D.activeComp(D.getMotion(d));
    return D.solveRig(c, 1.5).bones.get(c.rig.bones[1].id).tail;
  }, DOC);
  expect(Math.hypot(tip.x - 360, tip.y - 90)).toBeLessThan(4);

  // Guardar y volver a abrir conserva el esqueleto, y Lottie/Rive avisan de lo que no llevan.
  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const P: any = await import(/* @vite-ignore */ "/src/project.ts" as string);
    const d = (window as any).__studio.useApp.getState().doc;
    const bytes = new Uint8Array(await (await P.buildProjectFile(d)).blob.arrayBuffer());
    const back = (await D.openProject(bytes)).doc;
    const c = D.activeComp(D.getMotion(d));
    const lottie = D.exportLottie(d, c);
    const riv = await D.exportRiveMotion(d, c);
    const hand = lottie.json.layers.find((l: any) => l.nm === "Mano");
    return {
      same: JSON.stringify(D.activeComp(D.getMotion(back)).rig) === JSON.stringify(c.rig),
      anims: Object.keys(D.activeComp(D.getMotion(back)).anims).length === Object.keys(c.anims).length,
      lottie: lottie.warnings,
      rive: riv.warnings,
      keys: hand.ks.r.k.length,
    };
  }, DOC);
  expect(out.same).toBe(true);
  expect(out.anims).toBe(true);
  expect(out.lottie.join(" ")).toContain("Brazo");
  expect(out.rive.join(" ")).toContain("Brazo");
  expect(out.lottie.join(" ")).not.toContain("Mano");
  expect(out.keys).toBeGreaterThan(30);
  expect(errors).toEqual([]);
});

test.describe("tablet vertical", () => {
  test.use({
    viewport: { width: 1048, height: 1678 },
    hasTouch: true,
    isMobile: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36",
  });
  test("Motion: dibujar y posar huesos con el dedo", async ({ page }) => {
    await open(page);
    await page.locator('[data-rig-mode="draw"]').tap();
    const cdp = await page.context().newCDPSession(page);
    const touch = async (from: [number, number], to: [number, number]) => {
      const a = await at(page, ...from),
        b = await at(page, ...to);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
      for (const f of [0.5, 1])
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }],
        });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    // Con «el dedo mueve la vista» se dibuja con el S Pen; con el dedo, al cambiarlo a herramienta.
    await page.evaluate(async () => {
      const T: any = await import(/* @vite-ignore */ "/src/touch/touchStore.ts" as string);
      T.useTouch.setState({ fingerMode: "tool" });
    });
    await touch([210, 180], [430, 180]);
    await expect.poll(async () => (await comp(page)).rig?.bones.length).toBe(1);
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/huesos-tablet.png` });
    await page.locator('[data-rig-mode="pose"]').tap();
    // Posar no necesita ese cambio: los tiradores de los huesos atienden al dedo siempre.
    await page.evaluate(async () => {
      const T: any = await import(/* @vite-ignore */ "/src/touch/touchStore.ts" as string);
      T.useTouch.setState({ fingerMode: "pan" });
    });
    await touch([320, 180], [320, 280]);
    const c = await comp(page);
    expect(Math.abs(c.anims[c.rig.bones[0].id].values.rotation)).toBeGreaterThan(20);
  });
});
