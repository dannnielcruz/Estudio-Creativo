// Recorre los ocho modos de la app en un navegador y anota lo que parece roto: errores, controles
// fuera de la ventana, texto cortado sin puntos suspensivos y botones sin nombre.
// Uso: pnpm dev  (en otra terminal)  y  node tools/automatizacion/recorrido.mjs [salida]
// Variables: ESTUDIO_URL (por defecto http://127.0.0.1:1420/), PW_CHROMIUM (ruta del navegador).
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const url = process.env.ESTUDIO_URL ?? "http://127.0.0.1:1420/";
const out = process.argv[2] ?? "recorrido";
const MODES = ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"];
const SIZES = [
  { width: 1280, height: 800 },
  { width: 1024, height: 700 },
];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const rows = [];
for (const viewport of SIZES) {
  for (const mode of MODES) {
    const page = await browser.newPage({ viewport });
    const found = [];
    page.on("pageerror", (e) => found.push(`Error: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && found.push(`Consola: ${m.text()}`));
    await page.goto(url);
    await page.locator("button.card", { hasText: mode }).first().click();
    await page.waitForTimeout(1200);
    found.push(
      ...(await page.evaluate(() => {
        const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.dataset.tip || "").trim();
        const scrolls = (el) => {
          for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflow)) return true;
          return false;
        };
        const issues = [];
        for (const el of document.querySelectorAll("button, select, input, [role=menuitem]")) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.closest("[inert], [aria-hidden=true]")) continue;
          if (el.tagName === "BUTTON" && !name(el)) issues.push(`Botón sin nombre (${el.className || "sin clase"})`);
          if ((r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1) && !scrolls(el))
            issues.push(`Fuera de la ventana: ${name(el).slice(0, 40)}`);
        }
        for (const el of document.querySelectorAll("button, label, h2, h3")) {
          const s = getComputedStyle(el);
          if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && s.overflow !== "visible" && s.textOverflow !== "ellipsis")
            issues.push(`Texto cortado: ${name(el).slice(0, 40)}`);
        }
        return issues;
      })),
    );
    const shot = `${mode.split(" ")[0]}-${viewport.width}.png`;
    await page.screenshot({ path: `${out}/${shot}` });
    rows.push({ mode, width: viewport.width, found: [...new Set(found)], shot });
    await page.close();
  }
}
await browser.close();
const md = [
  "# Recorrido automático",
  "",
  ...rows.flatMap((r) => [
    `## ${r.mode} a ${r.width} px (${r.shot})`,
    "",
    ...(r.found.length ? r.found.map((f) => `- ${f}`) : ["Sin hallazgos."]),
    "",
  ]),
].join("\n");
writeFileSync(`${out}/reporte.md`, md);
console.log(`${rows.reduce((n, r) => n + r.found.length, 0)} hallazgos en ${out}/reporte.md`);
