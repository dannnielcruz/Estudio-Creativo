#!/usr/bin/env node
// Prueba de estrés reproducible: foto de 6000×4000, 20 capas, 100 trazos de pincel, zoom/pan,
// cambio de espacio y autoguardado. Mide tiempo por trazo y memoria (RSS del navegador + bitmaps).
//
// Uso:  pnpm perf [--label base] [--size 6000x4000] [--layers 20] [--strokes 100] [--check]
// Requiere `pnpm dev` activo o lo levanta solo. En local sin navegadores: PW_CHROMIUM=/ruta/a/chrome.
import { chromium } from "@playwright/test";
import { spawn, execSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const arg = (k, d) => {
  const i = process.argv.indexOf("--" + k);
  return i < 0 ? d : process.argv[i + 1]?.startsWith("--") || process.argv[i + 1] === undefined ? true : process.argv[i + 1];
};
const [W, H] = String(arg("size", "6000x4000")).split("x").map(Number);
const LAYERS = +arg("layers", 20),
  STROKES = +arg("strokes", 100),
  LABEL = String(arg("label", "run"));
const BASE = "http://127.0.0.1:1420/";
const DOC = "/@fs" + new URL("../packages/document/src/index.ts", import.meta.url).pathname;

async function up() {
  try {
    return (await fetch(BASE)).ok;
  } catch {
    return false;
  }
}
let server;
if (!(await up())) {
  server = spawn("pnpm", ["dev"], { stdio: "ignore", detached: true });
  for (let i = 0; i < 120 && !(await up()); i++) await sleep(500);
}

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--enable-precise-memory-info", "--js-flags=--expose-gc"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

// RSS (MB) de todos los procesos del navegador (Linux/macOS), vía CDP SystemInfo + ps.
const cdp = await browser.newBrowserCDPSession();
async function rssMB() {
  try {
    const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
    const pids = processInfo.map((p) => p.id).join(",");
    const out = execSync(`ps -o rss= -p ${pids}`, { encoding: "utf8" });
    return Math.round(
      out
        .trim()
        .split("\n")
        .reduce((a, l) => a + (+l || 0), 0) / 1024,
    );
  } catch {
    return -1;
  }
}
const heap = () =>
  page.evaluate(() => {
    (window.gc ?? (() => {}))();
    return {
      jsHeapMB: Math.round(performance.memory.usedJSHeapSize / 1048576),
      ...(() => {
        const b = window.__perf.bitmapStats();
        return { bitmaps: b.count, bitmapMB: Math.round(b.bytes / 1048576) };
      })(),
    };
  });
const mem = async (label) => ({ label, rssMB: await rssMB(), ...(await heap()) });

const pct = (a, p) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1);
};
const stats = (a) => ({
  n: a.length,
  mean: +(a.reduce((x, y) => x + y, 0) / (a.length || 1)).toFixed(1),
  p50: pct(a, 50),
  p95: pct(a, 95),
  max: pct(a, 100),
});

await page.goto(BASE);
await page.waitForFunction(() => !!window.__studio);
const memory = [await mem("inicio")];

// ---- 1. Proyecto y capas ----
const tSetup = Date.now();
await page.evaluate(
  ({ W, H }) => window.__studio.useApp.getState().newProject({ name: "Estrés", width: W, height: H, background: "#ffffff" }, "foto"),
  { W, H },
);
// Foto de fondo: ruido de color realista, codificada como JPEG e importada como lo haría una persona.
await page.evaluate(
  async ({ W, H }) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#2b5876");
    g.addColorStop(0.5, "#e8c39e");
    g.addColorStop(1, "#4e4376");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    let s = 1234567;
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 2500; i++) {
      x.fillStyle = `hsla(${rnd() * 360},60%,${30 + rnd() * 50}%,${0.15 + rnd() * 0.4})`;
      x.beginPath();
      x.arc(rnd() * W, rnd() * H, 20 + rnd() * 400, 0, 7);
      x.fill();
    }
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    await window.__studio.useApp.getState().importImage(new File([blob], "foto.jpg", { type: "image/jpeg" }));
  },
  { W, H },
);
// Resto de capas: 9 de pintura (a tamaño completo), texto y formas hasta LAYERS.
const paintIds = await page.evaluate(
  async ({ DOC, LAYERS }) => {
    const D = await import(DOC);
    const st = window.__studio.useApp.getState();
    const ids = [];
    const paint = Math.min(9, LAYERS - 1);
    for (let i = 0; i < paint; i++) ids.push(window.__studio.useApp.getState().addPaintLayer());
    for (let i = 0; i < LAYERS - 1 - paint; i++) {
      const cur = window.__studio.useApp.getState();
      const l =
        i % 2
          ? D.newTextLayer({ x: 200 + i * 40, y: 200 + i * 60, text: "Capa de texto " + i, fontSize: 140 })
          : D.newShapeLayer({
              x: 400 + i * 80,
              y: 300 + i * 50,
              shape: i % 4 ? "rect" : "ellipse",
              width: 600,
              height: 400,
              fill: `hsl(${i * 37},70%,60%)`,
            });
      cur.commit("Capa", (d) => D.addLayer(d, l, cur.activeLayerId));
    }
    return ids;
  },
  { DOC, LAYERS },
);
const layerCount = await page.evaluate(() => window.__studio.useApp.getState().doc.layers.length);
memory.push(await mem(`tras crear ${layerCount} capas`));
const setupMs = Date.now() - tSetup;

// ---- 2. 100 trazos con el ratón real ----
await page.evaluate(() => {
  const s = window.__studio.useApp.getState();
  s.setTool("brush");
  s.setOptions({ brushSize: 60, brushHardness: 70, brushOpacity: 100 });
});
await page.waitForTimeout(500);
const cv = await page.evaluate(() => {
  const r = document.querySelector("canvas").getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
const toScreen = (x, y) => [cv.x + (x / W) * cv.w, cv.y + (y / H) * cv.h];
page.evaluate(() => window.__perf.clear());
const wall = [],
  perStrokeMove = [],
  spaceSwitch = [],
  zoomPan = [];
let seed = 42;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
for (let n = 0; n < STROKES; n++) {
  await page.evaluate((id) => window.__studio.useApp.getState().setActive(id), paintIds[n % paintIds.length]);
  const sx = 400 + rnd() * (W - 1200),
    sy = 400 + rnd() * (H - 1200);
  const t0 = performance.now();
  const [px, py] = toScreen(sx, sy);
  await page.mouse.move(px, py);
  await page.mouse.down();
  for (let k = 1; k <= 14; k++) {
    const [x, y] = toScreen(sx + k * 70 + Math.sin(k / 2) * 120, sy + Math.cos(k / 3) * 160 + k * 20);
    await page.mouse.move(x, y);
  }
  await page.mouse.up();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  wall.push(performance.now() - t0);
  if ((n + 1) % 25 === 0) {
    memory.push(await mem(`tras ${n + 1} trazos`));
    // zoom y pan (rueda: Ctrl = zoom) y cambio de espacio
    const t1 = performance.now();
    await page.keyboard.down("Control");
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -120);
    await page.keyboard.up("Control");
    for (let i = 0; i < 6; i++) await page.mouse.wheel(60, 40);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    zoomPan.push(performance.now() - t1);
    for (const ws of ["Vector", "Foto"]) {
      const t2 = performance.now();
      await page.locator("nav.switcher button.ws-tab", { hasText: ws }).click();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      spaceSwitch.push(performance.now() - t2);
    }
    await page.evaluate(() => window.__studio.useApp.getState().setView({ fitted: true }));
    await page.waitForTimeout(300);
  }
}
const samples = await page.evaluate(() => window.__perf.samples());
const by = (name) => samples.filter((s) => s.name === name).map((s) => s.ms);
// suma de movimientos por trazo = (moves entre un down y el siguiente)
{
  let acc = 0;
  for (const s of samples) {
    if (s.name === "stroke:down") {
      acc = 0;
    } else if (s.name === "stroke:move") acc += s.ms;
    else if (s.name === "stroke:up") perStrokeMove.push(acc);
  }
}

// ---- 3. Autoguardado: esperar a que termine y medir ----
const tSave = Date.now();
await page.waitForFunction(() => !window.__studio.useApp.getState().dirty, undefined, { timeout: 120_000 }).catch(() => {});
const settleMs = Date.now() - tSave;
const final = await page.evaluate(async (DOC) => {
  const D = await import(DOC);
  const st = window.__studio.useApp.getState();
  return {
    dirty: st.dirty,
    assets: Object.keys(st.doc.assets).length,
    histEntries: st.histLabels.length,
    serializedMB: +(D.serializeDocument(st.doc).length / 1048576).toFixed(1),
  };
}, DOC);
const all = await page.evaluate(() => window.__perf.samples());
const auto = (n) => all.filter((s) => s.name === n).map((s) => s.ms);
memory.push(await mem("final (tras autoguardado)"));

const result = {
  label: LABEL,
  when: new Date().toISOString(),
  size: `${W}x${H}`,
  layers: layerCount,
  strokes: STROKES,
  setupMs,
  strokeWallMs: stats(wall),
  strokeMoveSumMs: stats(perStrokeMove),
  strokeDownMs: stats(by("stroke:down")),
  strokeUpMs: stats(by("stroke:up")),
  strokeMoveMs: stats(by("stroke:move")),
  zoomPanMs: stats(zoomPan),
  spaceSwitchMs: stats(spaceSwitch),
  autosave: {
    saves: auto("autosave:save").length,
    serializeMs: stats(auto("autosave:serialize")),
    writeMs: stats(auto("autosave:save")),
    thumbMs: stats(auto("autosave:thumb")),
    settleMs,
  },
  memory,
  final,
  errors: errors.slice(0, 5),
};
mkdirSync("perf/results", { recursive: true });
writeFileSync(`perf/results/${LABEL}.json`, JSON.stringify(result, null, 2));
const row = (n, s) =>
  `${n.padEnd(34)} n=${String(s.n).padStart(3)}  media ${String(s.mean).padStart(8)}  p50 ${String(s.p50).padStart(8)}  p95 ${String(s.p95).padStart(8)}  máx ${String(s.max).padStart(8)}`;
console.log(`\n== ${LABEL}: ${W}×${H}, ${layerCount} capas, ${STROKES} trazos ==`);
console.log(row("trazo completo (ms, reloj)", result.strokeWallMs));
console.log(row("  suma de movimientos (ms)", result.strokeMoveSumMs));
console.log(row("  inicio de trazo (ms)", result.strokeDownMs));
console.log(row("  cierre de trazo (ms)", result.strokeUpMs));
console.log(row("zoom+pan ×12 (ms)", result.zoomPanMs));
console.log(row("cambio de espacio (ms)", result.spaceSwitchMs));
console.log(row("autoguardado: serializar (ms)", result.autosave.serializeMs));
console.log(row("autoguardado: escribir (ms)", result.autosave.writeMs));
console.log(row("autoguardado: miniatura (ms)", result.autosave.thumbMs));
console.table(memory);
console.log("final:", final, "errores:", errors.length);

// Presupuestos (solo con --check): fallan si algo se dispara.
let bad = 0;
if (arg("check", false)) {
  const budget = JSON.parse(readFileSync(new URL("./budget.json", import.meta.url), "utf8"));
  const peak = Math.max(...memory.map((m) => m.rssMB));
  const checks = [
    ["p95 trazo (ms)", result.strokeWallMs.p95, budget.strokeP95Ms],
    ["RSS pico (MB)", peak, budget.peakRssMB],
    ["serializar máx (ms)", result.autosave.serializeMs.max, budget.serializeMaxMs],
    ["cambio de espacio p95 (ms)", result.spaceSwitchMs.p95, budget.spaceSwitchP95Ms],
  ];
  for (const [n, v, b] of checks) {
    const ok = v <= b;
    if (!ok) bad++;
    console.log(`${ok ? "ok  " : "FAIL"} ${n}: ${v} (presupuesto ${b})`);
  }
}
await browser.close();
if (server)
  try {
    process.kill(-server.pid);
  } catch {}
process.exit(bad || errors.length ? 1 : 0);
