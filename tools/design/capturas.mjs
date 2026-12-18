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
for (const theme of ["light", "dark"]) {
  for (const w of [1280, 1600]) {
    const mk = async () => {
      const p = await browser.newPage({ viewport: { width: w, height: Math.round(w * 0.625) }, deviceScaleFactor: 1 });
      await p.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
      await p.goto(BASE);
      await p.waitForFunction(() => !!window.__studio);
      return p;
    };
    let p = await mk();
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/inicio-${theme}-${w}.png` });
    await p.close();
    for (const [id, label] of SPACES) {
      p = await mk();
      if (id === "revelado") {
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
          g.fillStyle = "rgba(255,240,200,.85)";
          g.beginPath();
          g.arc(860, 250, 90, 0, 7);
          g.fill();
          g.fillStyle = "#1c1b2e";
          g.beginPath();
          g.moveTo(0, 800);
          g.lineTo(0, 560);
          g.lineTo(300, 420);
          g.lineTo(560, 600);
          g.lineTo(840, 380);
          g.lineTo(1200, 620);
          g.lineTo(1200, 800);
          g.fill();
          const blob = await new Promise((r) => c.toBlob(r, "image/png"));
          const D = null;
          void D;
          const st = window.__studio.useApp.getState();
          await st.openFile(new File([blob], "atardecer.png", { type: "image/png" }));
        });
        await p.waitForTimeout(300);
        await p.locator("nav.switcher button.ws-tab", { hasText: label }).click();
      } else {
        await seed(p, id);
        if (id === "ui") {
          await p
            .locator('[data-act="demo"]')
            .click()
            .catch(() => {});
        }
        if (id === "marca")
          await p
            .locator('input[type="color"]')
            .first()
            .fill("#7a5cf0")
            .catch(() => {});
        if (id === "video") {
          await p
            .locator('[data-testid="tab-titles"]')
            .click()
            .catch(() => {});
          await p
            .locator('[data-testid="title-preset"]')
            .first()
            .click()
            .catch(() => {});
        }
      }
      await p.waitForTimeout(900);
      await p.mouse.move(0, 0);
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${out}/${id}-${theme}-${w}.png` });
      await p.close();
    }
  }
}
await browser.close();
