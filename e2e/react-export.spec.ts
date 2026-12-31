import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { DOC, boot, createFromHome } from "./helpers";

// UI/Web → proyecto de React: el proyecto exportado compila y se ve igual que el lienzo de la app.
const APP = resolve(new URL("../apps/desktop", import.meta.url).pathname);
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

/** Descomprime, comprueba tipos y compila con las dependencias que ya trae el repositorio. */
function build(zip: string) {
  const dir = mkdtempSync(join(tmpdir(), "estudio-react-"));
  const files = unzipSync(new Uint8Array(readFileSync(zip)));
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
  symlinkSync(join(APP, "node_modules"), join(dir, "node_modules"), "junction");
  const run = (args: string[]) => {
    try {
      execFileSync(process.execPath, args, { cwd: dir, stdio: "pipe" });
    } catch (e: any) {
      throw new Error(`${args[0]}\n${e.stdout}\n${e.stderr}`);
    }
  };
  run([join(dir, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", "."]);
  run([join(dir, "node_modules/vite/bin/vite.js"), "build"]);
  return { dir, files };
}

async function serve(page: Page, dir: string) {
  await page.route("http://react.test/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const file = join(dir, "dist", path === "/" ? "index.html" : path);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] ?? "application/octet-stream" });
  });
}

/** La pantalla tal como la dibuja la app, con sus tipografías. */
async function appShot(page: Page, id: string) {
  const size = await page.evaluate(
    async ([DOC, id]) => {
      const D: any = await import(/* @vite-ignore */ DOC);
      const { uiActions, useApp } = (window as any).__studio;
      const doc = useApp.getState().doc;
      const r = D.renderFrameSvg(doc.ui, id, { assets: doc.assets, measurer: uiActions.measurer });
      document.getElementById("shot")?.remove();
      const el = document.createElement("div");
      el.id = "shot";
      el.style.cssText = `position:fixed;left:0;top:0;width:${r.width}px;height:${r.height}px;background:#fff;z-index:99999;line-height:0`;
      el.innerHTML = r.svg;
      document.body.appendChild(el);
      await document.fonts.ready;
      return { width: r.width, height: r.height };
    },
    [DOC, id] as const,
  );
  await page.setViewportSize(size);
  const png = await page.locator("#shot").screenshot();
  await page.evaluate(() => document.getElementById("shot")?.remove());
  return { png, ...size };
}

/** Parte de los píxeles que difieren a la vista, ignorando el suavizado de bordes. */
const difference = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async ([a, b]) => {
      const load = async (s: string) => {
        const img = new Image();
        img.src = "data:image/png;base64," + s;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, img.width, img.height);
      };
      const [x, y] = [await load(a), await load(b)];
      if (x.width !== y.width || x.height !== y.height) return 1;
      const near = (i: number, dx: number, dy: number) => {
        const j = i + (dy * y.width + dx) * 4;
        if (j < 0 || j >= y.data.length) return false;
        return [0, 1, 2].every((k) => Math.abs(x.data[i + k] - y.data[j + k]) < 40);
      };
      let bad = 0;
      for (let i = 0; i < x.data.length; i += 4) {
        // se tolera un desplazamiento de hasta 2 px: el navegador apoya el texto algo distinto que el SVG
        let same = false;
        for (let dy = -2; dy <= 2 && !same; dy++) for (let dx = -1; dx <= 1 && !same; dx++) same = near(i, dx, dy);
        if (!same) bad++;
      }
      return bad / (x.data.length / 4);
    },
    [a.toString("base64"), b.toString("base64")] as const,
  );

async function exportZip(page: Page, name: string) {
  await page.evaluate(() => {
    const { uiActions, useUi } = (window as any).__studio;
    const ui = uiActions.getUi();
    useUi.getState().setSel([ui.pages[0].roots.at(-1)]);
  });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-export="react"]').click()]);
  const path = join(mkdtempSync(join(tmpdir(), "estudio-zip-")), name);
  await dl.saveAs(path);
  return path;
}

const screensOf = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { useApp, uiActions } = (window as any).__studio;
    const doc = useApp.getState().doc;
    return D.reactProject(doc.ui, { measurer: uiActions.measurer, asset: (id: string) => doc.assets[id]?.src }).screens as {
      route: string;
      id: string;
      name: string;
    }[];
  }, DOC);

async function compareAll(page: Page, dir: string, limit: number) {
  const screens = await screensOf(page);
  const shots = [];
  for (const s of screens) shots.push({ ...s, app: await appShot(page, s.id) });
  const react = await page.context().newPage();
  const errors: string[] = [];
  react.on("pageerror", (e) => errors.push(e.message));
  react.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await serve(react, dir);
  const out: Record<string, number> = {};
  for (const s of shots) {
    await react.setViewportSize({ width: s.app.width, height: s.app.height });
    await react.goto(`http://react.test/#/${s.route}`);
    await react.reload();
    await react.evaluate(() => document.fonts.ready);
    const png = await react.screenshot();
    if (process.env.REACT_SHOTS) {
      writeFileSync(join(process.env.REACT_SHOTS, `${s.route}-app.png`), s.app.png);
      writeFileSync(join(process.env.REACT_SHOTS, `${s.route}-react.png`), png);
    }
    out[s.route] = await difference(page, s.app.png, png);
  }
  console.log("diferencia con el lienzo:", out);
  for (const [route, d] of Object.entries(out)) expect(d, `${route} se ve distinto`).toBeLessThan(limit);
  expect(errors).toEqual([]);
  return { react, errors };
}

test.setTimeout(180_000);

test("UI: el diseño de ejemplo exportado a React compila, se ve igual y navega", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  await page.evaluate(() => (window as any).__studio.uiActions.loadDemo());
  const { dir, files } = build(await exportZip(page, "demo.zip"));
  expect(Object.keys(files)).toEqual(
    expect.arrayContaining(["package.json", "src/components/Boton.tsx", "src/screens/Bienvenida.tsx", "src/tokens.css"]),
  );
  const button = new TextDecoder().decode(files["src/components/Boton.tsx"]);
  expect(button).toContain('estilo?: "Predeterminado" | "Secundario"');

  const { react } = await compareAll(page, dir, 0.02);
  // enlaces del prototipo
  await react.setViewportSize({ width: 402, height: 874 });
  await react.goto("http://react.test/#/bienvenida");
  await react.reload();
  await react.getByRole("link").filter({ hasText: "Comenzar" }).click();
  await expect(react.getByText("Tus proyectos")).toBeVisible();
  await react.getByText("Rediseño de app bancaria").click();
  await react.getByRole("link").filter({ hasText: "Volver al inicio" }).click();
  await expect(react.getByText("Tus proyectos")).toBeVisible();
  expect(errors).toEqual([]);
});

test("UI: formas, imagen, componentes anidados, estados, modos y versión adaptable se exportan igual", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI / Web");
  const ids = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const { uiActions, useApp } = (window as any).__studio;
    uiActions.ensureUi();
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 20;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#e0533d";
    g.fillRect(0, 0, 20, 20);
    g.fillStyle = "#2b9a66";
    g.fillRect(20, 0, 20, 20);
    const src = canvas.toDataURL("image/png");
    useApp
      .getState()
      .commit("Imagen", (d: any) => ({
        ...d,
        assets: { ...d.assets, foto: { id: "foto", name: "Foto", type: "image/png", width: 40, height: 20, src } },
      }));

    let ui = D.createUiData();
    const pg = ui.pages[0].id;
    const add = (type: string, parent: string | null, p: any) => {
      const n = D.newUiNode(type, p);
      ui = D.addNode(ui, n, parent, { pageId: pg });
      return n.id as string;
    };
    const dark = D.addMode(ui, "Oscuro");
    ui = dark.ui;
    const color = D.addColorStyle(ui, "Fondo / Panel", "#e8ecff");
    ui = color.ui;
    ui = D.setColorInMode(ui, color.id, dark.id, "#20243a");

    // componente pequeño que va dentro de otro
    const chip = add("frame", null, { name: "Etiqueta", x: -600, y: 0, w: 90, h: 28, radius: 8, fill: "#ffd966" });
    const chipText = add("text", chip, { name: "Rótulo", text: "Nuevo", x: 12, y: 5, fontSize: 13 });
    const mk1 = D.makeComponent(ui, chip, "Etiqueta")!;
    ui = mk1.ui;

    // botón con estado al pasar el cursor
    const btn = add("frame", null, {
      name: "Control",
      x: -600,
      y: 100,
      w: 200,
      h: 56,
      radius: 12,
      fill: "#3b5bdb",
      layout: { dir: "row", gap: 10, padT: 12, padR: 16, padB: 12, padL: 16, primary: "center", counter: "center" },
    });
    const label = add("text", btn, { name: "Texto", text: "Enviar", fill: "#ffffff", fontWeight: 600 });
    const inner = D.instantiate(ui, mk1.id, btn, {})!;
    ui = inner.ui;
    const mk2 = D.makeComponent(ui, btn, "Control")!;
    ui = mk2.ui;
    const v = D.addVariant(ui, mk2.id, { Estado: "Encima" })!;
    ui = v.ui;
    ui = D.updateNode(ui, ui.components[v.id].rootId, { fill: "#c2255c" });
    ui = D.addInteraction(ui, ui.components[mk2.id].rootId, { trigger: "hover", action: "variant", variant: { Estado: "Encima" } }).ui;
    const bool = D.addComponentProp(ui, mk2.id, "bool", inner.id, "Mostrar etiqueta")!;
    ui = bool.ui;

    const s1 = add("frame", null, { name: "Galería", x: 0, y: 0, w: 390, h: 760, fill: "#ffffff", flowStart: true });
    const panel = add("frame", s1, { name: "Panel", x: 20, y: 20, w: 350, h: 90, radius: 16, constraints: { h: "leftright", v: "top" } });
    ui = D.applyStyle(ui, panel, "fill", color.id);
    add("rect", s1, {
      name: "Estrella",
      x: 30,
      y: 130,
      w: 80,
      h: 80,
      fill: "#f08c00",
      shape: { kind: "star", points: 5, ratio: 0.5 },
      stroke: "#1a1b2a",
      strokeWidth: 2,
    });
    add("rect", s1, {
      name: "Radial",
      x: 130,
      y: 130,
      w: 100,
      h: 80,
      fill: {
        type: "radial",
        angle: 0,
        stops: [
          { offset: 0, color: "#ffffff" },
          { offset: 1, color: "#1c7ed6" },
        ],
      },
    });
    add("ellipse", s1, {
      name: "Cónico",
      x: 250,
      y: 130,
      w: 80,
      h: 80,
      fill: {
        type: "conic",
        angle: 30,
        stops: [
          { offset: 0, color: "#ff6b6b" },
          { offset: 1, color: "#845ef7" },
        ],
      },
      stroke: "#222222",
      strokeWidth: 4,
    });
    add("image", s1, { name: "Foto", x: 30, y: 230, w: 150, h: 120, radius: 20, assetId: "foto" });
    add("rect", s1, {
      name: "Esquinas",
      x: 200,
      y: 230,
      w: 150,
      h: 120,
      fill: "#12b886",
      corners: [40, 0, 24, 8],
      effects: [{ kind: "shadow", x: 6, y: 8, blur: 14, spread: 2, color: "#00000055" }],
      opacity: 0.8,
    });
    const rich = add("text", s1, {
      name: "Destacado",
      x: 30,
      y: 370,
      w: 330,
      sizeW: "fixed",
      text: "Texto con una palabra en color y otra en negrita para comprobar el ajuste de línea.",
      runs: [
        { start: 14, end: 21, color: "#e03131" },
        { start: 36, end: 40, bold: true },
      ],
    });
    const a = D.instantiate(ui, mk2.id, s1, { x: 30, y: 440 })!;
    ui = a.ui;
    const b = D.instantiate(ui, mk2.id, s1, { x: 30, y: 520 })!;
    ui = b.ui;
    ui = D.setOverride(ui, b.id, label, { text: "Guardar borrador" });
    ui = D.setOverride(ui, b.id, `${inner.id}/${chipText}`, { text: "Gratis" });
    ui = D.updateNode(ui, b.id, { w: 320, sizeW: "fixed" });
    const c = D.instantiate(ui, mk2.id, s1, { x: 30, y: 600 })!;
    ui = c.ui;
    ui = D.setInstanceProp(ui, c.id, bool.id, false);
    add("rect", s1, { name: "Pegado abajo", x: 270, y: 690, w: 100, h: 50, fill: "#495057", constraints: { h: "right", v: "bottom" } });

    // versión ancha y una segunda pantalla en modo oscuro
    const wide = D.addResponsiveVariant(ui, s1, 768)!;
    ui = wide.ui;
    ui = D.updateNode(ui, ui.nodes[wide.id].children[1], { fill: "#862e9c" });
    const s2 = add("frame", null, { name: "Noche", x: 1400, y: 0, w: 390, h: 400, fill: "#101113", mode: dark.id });
    const panel2 = add("frame", s2, { name: "Panel", x: 20, y: 20, w: 350, h: 90, radius: 16 });
    ui = D.applyStyle(ui, panel2, "fill", color.id);
    const go = add("rect", s1, { name: "Ir de noche", x: 30, y: 690, w: 120, h: 44, fill: "#228be6", radius: 10 });
    ui = D.addInteraction(ui, go, { action: "navigate", target: s2 }).ui;
    uiActions.commitUi("Armar", () => ui);
    void rich;
    return { s1, s2 };
  }, DOC);

  const zip = await exportZip(page, "galeria.zip");
  const { dir, files } = build(zip);
  const control = new TextDecoder().decode(files["src/components/Control.tsx"]);
  expect(control).toContain('estado?: "Predeterminado" | "Encima"');
  expect(control).toContain("mostrarEtiqueta?: boolean");
  expect(control).toContain("texto?: string");
  expect(new TextDecoder().decode(files["src/screens/Galeria.css"])).toContain("@media (min-width: 768px)");
  expect(Object.keys(files).some((f) => /^src\/assets\/foto\.png$/.test(f))).toBe(true);
  expect(ids.s1).toBeTruthy();

  const { react } = await compareAll(page, dir, 0.02);
  await react.setViewportSize({ width: 390, height: 760 });
  await react.goto("http://react.test/#/galeria");
  await react.reload();
  // estado al pasar el cursor
  const first = react.locator(".control").first();
  await expect(first).toHaveCSS("background-color", "rgb(59, 91, 219)");
  await first.hover();
  await expect(first).toHaveCSS("background-color", "rgb(194, 37, 92)");
  // el texto y la etiqueta propios de cada uso
  await expect(react.getByText("Gratis")).toBeVisible();
  await expect(react.getByText("Nuevo")).toHaveCount(1);
  await expect(react.locator(".galeria__estrella polygon")).toHaveCSS("fill", "rgb(240, 140, 0)");
  // restricciones: al ensanchar, lo pegado a la derecha la acompaña y el panel se estira
  await react.setViewportSize({ width: 700, height: 760 });
  expect((await react.locator(".galeria__panel").boundingBox())!.width).toBe(660);
  expect((await react.locator(".galeria__pegado-abajo").boundingBox())!.x).toBe(580);
  // desde 768 px cambia lo que cambia la versión ancha; lo que ella no tiene se oculta
  await react.setViewportSize({ width: 800, height: 760 });
  await expect(react.locator(".galeria__ir-de-noche")).toBeHidden();
  await react.setViewportSize({ width: 390, height: 760 });
  await react.locator(".galeria__ir-de-noche").click();
  await expect(react.locator(".noche__panel")).toHaveCSS("background-color", "rgb(32, 36, 58)");
  expect(errors).toEqual([]);
});
