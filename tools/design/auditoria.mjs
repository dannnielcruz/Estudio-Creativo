// Capturas de "Tinta y luz": Inicio y los 7 espacios, claro y oscuro, a 1280 y 1600 px.
// Uso (con `pnpm dev` corriendo):  PW_CHROMIUM=/ruta/chromium node tools/design/capturas.mjs <carpeta-salida>
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const out = process.argv[2] ?? "capturas";
mkdirSync(out, { recursive: true });
const BASE = "http://127.0.0.1:1420/";
const DOC = "/@fs" + new URL("../../packages/document/src/index.ts", import.meta.url).pathname;
const SPACES = [
  ["foto", "Foto"],
  ["vector", "Vector"],
  ["revelado", "Revelado"],
  ["video", "Video"],
  ["motion", "Motion"],
  ["ui", "UI / Web"],
  ["marca", "Marca"],
];

/** Proyecto de muestra con contenido real para que las capturas no sean lienzos vacíos. */
async function seed(page, id) {
  await page.evaluate(
    async ({ DOC, id }) => {
      const D = await import(/* @vite-ignore */ DOC);
      const st = window.__studio.useApp.getState();
      const doc = D.createDocument({ width: 1600, height: 1000, name: "Campaña otoño" });
      await st.openDocument(doc, id === "ui" ? "ui" : id);
      const s = window.__studio.useApp.getState();
      const add = (l) =>
        s.commit("Añadir " + ({ shape: "forma", text: "texto", path: "trazado" }[l.kind] ?? "capa") + " «" + (l.name ?? "") + "»", (d) =>
          D.addLayer(d, l, null),
        );
      if (["foto", "motion", "marca", "video"].includes(id)) {
        add(D.newShapeLayer({ x: 140, y: 140, shape: "rect", width: 900, height: 620, fill: "#7a5cf0", radius: 48 }));
        add(D.newShapeLayer({ x: 760, y: 420, shape: "ellipse", width: 520, height: 520, fill: "#e0559f" }));
        add(D.newTextLayer({ x: 200, y: 260, text: "Otoño 24", fontSize: 150, color: "#ffffff", bold: true }));
      }
      if (id === "vector") {
        add(D.newShapeFromDrag("rect", 200, 200, 700, 560, { fill: "#7a5cf0" }));
        add(D.newShapeFromDrag("ellipse", 600, 380, 1000, 780, { fill: "#e0559f" }));
      }
    },
    { DOC, id },
  );
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
const errs = [];
for (const theme of ["light", "dark"])
  for (const [w, h] of [
    [1280, 800],
    [1100, 700],
  ]) {
    const tag = `${theme}-${w}`;
    const mk = async () => {
      const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      p.on("pageerror", (e) => errs.push(tag + " " + e.message));
      await p.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
      await p.goto(BASE);
      await p.waitForFunction(() => !!window.__studio);
      return p;
    };
    let p = await mk();
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/inicio-${tag}.png` });
    await p.close();
    for (const [id, label] of SPACES) {
      if (id === "revelado") continue;
      p = await mk();
      await seed(p, id);
      if (id === "ui")
        await p
          .locator('[data-act="demo"]')
          .click()
          .catch(() => {});
      await p.waitForTimeout(500);
      await p.screenshot({ path: `${out}/${id}-${tag}.png` });
      if (id === "foto") {
        // texto
        await p.keyboard.press("t");
        await p.waitForTimeout(300);
        await p.screenshot({ path: `${out}/foto-texto-${tag}.png` });
        // transformacion libre
        await p.keyboard.press("Escape");
        await p.keyboard.press("v");
        await p.mouse.click(Math.round(w * 0.4), Math.round(h * 0.45));
        await p.keyboard.press("Control+t");
        await p.waitForTimeout(300);
        await p.screenshot({ path: `${out}/foto-transformar-${tag}.png` });
        await p.keyboard.press("Escape");
        // menus
        const menus = await p.locator("header button, .menubar button, [role=menubar] button").all();
        for (const [i, name] of ["Editar", "Capa", "Filtro", "Vista"].entries()) {
          const b = p.getByRole("button", { name: new RegExp("^" + name) }).first();
          if (await b.count()) {
            await b.click().catch(() => {});
            await p.waitForTimeout(250);
            await p.screenshot({ path: `${out}/foto-menu-${name.toLowerCase()}-${tag}.png` });
            await p.keyboard.press("Escape");
          }
        }
      }
      await p.close();
    }
    // revelado
    p = await mk();
    await p.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 1200;
      c.height = 800;
      const g = c.getContext("2d");
      const gr = g.createLinearGradient(0, 0, 1200, 800);
      gr.addColorStop(0, "#f6b26b");
      gr.addColorStop(0.5, "#c0627a");
      gr.addColorStop(1, "#2f3a6b");
      g.fillStyle = gr;
      g.fillRect(0, 0, 1200, 800);
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      await window.__studio.useApp.getState().openFile(new File([blob], "atardecer.png", { type: "image/png" }));
    });
    await p.waitForTimeout(300);
    await p.locator("nav.switcher button.ws-tab", { hasText: "Revelado" }).click();
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/revelado-${tag}.png` });
    await p.close();
  }
console.log("errors:", errs);
await browser.close();
