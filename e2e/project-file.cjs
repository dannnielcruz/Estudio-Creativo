// E2E de guardar y abrir el paquete .estudio (Playwright contra `pnpm dev`). Uso:
//   pnpm dev &   y luego   NODE_PATH=<ruta a playwright> node e2e/project-file.cjs
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path");
const root = path.resolve(__dirname, "..");
const { unzipSync, zipSync } = require(require.resolve("fflate", { paths: [path.join(root, "packages/document")] }));
const BASE = process.env.BASE_URL || "http://127.0.0.1:1420/";
const DOC = "/@fs" + path.resolve(root, "packages/document/src/index.ts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "estudio-e2e-"));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };

const rezip = (file, fn) => {
  const files = unzipSync(new Uint8Array(fs.readFileSync(file))); fn(files);
  const z = {}; for (const [k, v] of Object.entries(files)) z[k] = [v, { level: 0 }];
  const out = file.replace(/\.estudio$/, "") + "-mod.estudio"; fs.writeFileSync(out, zipSync(z)); return out;
};
const editJson = (f, p, fn) => { const j = JSON.parse(Buffer.from(f[p]).toString()); fn(j); f[p] = new Uint8Array(Buffer.from(JSON.stringify(j))); };

async function fresh(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(BASE); await p.waitForTimeout(800);
  return { ctx, p, errs };
}
const state = (p) => p.evaluate(() => { const s = window.__studio.useApp.getState(); return { screen: s.screen, name: s.doc?.name, layers: s.doc?.layers.length ?? 0, assets: Object.keys(s.doc?.assets ?? {}).length, media: Object.keys(s.doc?.timeline.media ?? {}).length, readOnly: s.readOnly, toast: s.toasts.at(-1)?.text ?? "", recents: s.recents.length }; });
async function openFile(p, file) {
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.evaluate(() => window.__studio.useApp.getState().goHome()).then(() => p.getByRole("button", { name: /Abrir/ }).first().click())]);
  await fc.setFiles(file); await p.waitForTimeout(900);
}

(async () => {
  const browser = await chromium.launch();

  // ---------- 1. Crear, guardar como paquete ----------
  const a = await fresh(browser); const p = a.p;
  await p.evaluate(() => window.__studio.useApp.getState().newProject({ name: "Proyecto E2E", width: 800, height: 600, background: "#ffffff" }, "foto"));
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.locator(".fab").click()]);
  await fc.setFiles({ name: "punto.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(600);
  await p.evaluate(() => window.__studio.useApp.getState().switchWorkspace("video")); await p.waitForTimeout(500);
  const [fc2] = await Promise.all([p.waitForEvent("filechooser"), p.locator('[data-testid="import"]').click()]);
  await fc2.setFiles({ name: "foto-medio.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(1200);
  let st = await state(p); ok(st.layers === 1 && st.media === 1, `se creó el proyecto (capas ${st.layers}, medios ${st.media})`);
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Guardar/ }).first().dispatchEvent("click")]);
  const saved = path.join(tmp, "proyecto.estudio"); await dl.saveAs(saved);
  const bytes = fs.readFileSync(saved);
  ok(bytes[0] === 0x50 && bytes[1] === 0x4b, "el archivo guardado es un zip");
  const files = unzipSync(new Uint8Array(bytes)); const names = Object.keys(files);
  ok(names.includes("manifest.json") && names.includes("document.json"), "trae manifest.json y document.json");
  ok(names.some((n) => n.startsWith("assets/")) && names.some((n) => n.startsWith("media/")), "imágenes y medios van como archivos dentro del paquete");
  ok(!Buffer.from(files["document.json"]).toString().includes("data:"), "document.json no contiene base64");
  ok(a.errs.length === 0, "sin errores de consola al guardar " + a.errs.join("|")); await a.ctx.close();

  // ---------- 2. Reabrir en un equipo limpio (almacenamiento vacío): todo viaja en el archivo ----------
  const b = await fresh(browser);
  await openFile(b.p, saved);
  st = await state(b.p);
  ok(st.screen === "editor" && st.name === "Proyecto E2E" && st.layers === 1 && st.assets === 1 && st.media === 1 && !st.readOnly, `reabrir en equipo limpio restaura el proyecto (${JSON.stringify(st)})`);
  await b.p.evaluate(() => window.__studio.useApp.getState().switchWorkspace("video")); await b.p.waitForTimeout(800);
  ok(await b.p.locator('[data-testid="media-card"]:not(.missing)').count() === 1 && await b.p.locator('[data-testid="relink-banner"]').count() === 0, "el medio llegó dentro del paquete (sin reconectar)");
  // cambiar de espacio y deshacer/rehacer siguen funcionando tras abrir
  await b.p.evaluate(() => { const s = window.__studio.useApp.getState(); s.switchWorkspace("foto"); s.addPaintLayer(); });
  ok((await state(b.p)).layers === 2, "se puede editar tras abrir");
  await b.p.evaluate(() => window.__studio.useApp.getState().undo()); ok((await state(b.p)).layers === 1, "deshacer funciona tras abrir");
  // la copia local (autoguardado) también es un paquete y se reabre desde Recientes
  const rid = await b.p.evaluate(async () => { const s = window.__studio.useApp.getState(); await s.flush(); const id = s.doc.id; s.goHome(); await window.__studio.useApp.getState().openRecent(id); return id; });
  st = await state(b.p); ok(st.screen === "editor" && st.name === "Proyecto E2E" && st.layers === 1 && st.media === 1, `reabrir desde Recientes lee la copia local (${rid ? "ok" : ""})`);
  ok(b.errs.length === 0, "sin errores de consola al abrir " + b.errs.join("|")); await b.ctx.close();

  // ---------- 3. Proyecto heredado v3 (JSON con base64) se migra al abrir ----------
  const c = await fresh(browser);
  const legacy = await c.p.evaluate(async (DOC) => { const D = await import(DOC); let d = D.createDocument({ name: "Antiguo", width: 400, height: 300 }); const a = D.newAsset("data:image/png;base64," + "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", 1, 1); d = D.addAsset(d, a); d = D.addLayer(d, D.newRasterLayer(d, "Capa", a.id)); return D.serializeDocument(d); }, DOC);
  const legacyPath = path.join(tmp, "antiguo.estudio"); fs.writeFileSync(legacyPath, legacy);
  await openFile(c.p, legacyPath); st = await state(c.p);
  ok(st.name === "Antiguo" && st.layers === 1 && !st.readOnly && /v3/.test(st.toast), `JSON v3 se abre y migra (${st.toast})`);
  await c.ctx.close();

  // ---------- 4. Archivo de una versión más nueva: solo lectura, sin autoguardado ----------
  const newer = rezip(saved, (f) => { editJson(f, "manifest.json", (m) => { m.version = 9; }); editJson(f, "document.json", (j) => { j.campoFuturo = { x: 1 }; }); });
  const d = await fresh(browser);
  await openFile(d.p, newer); st = await state(d.p);
  ok(st.readOnly?.fileVersion === 9 && st.layers === 1, "versión más nueva: abre en solo lectura");
  ok(await d.p.locator('[data-testid="readonly-banner"]').isVisible(), "se muestra el aviso de solo lectura");
  await d.p.evaluate(() => window.__studio.useApp.getState().addPaintLayer()); await d.p.waitForTimeout(2200);
  const after = await d.p.evaluate(async () => { const s = window.__studio.useApp.getState(); const dbs = await indexedDB.databases(); const req = indexedDB.open("estudio-creativo"); const keys = await new Promise((res) => { req.onsuccess = () => { const db = req.result; if (!db.objectStoreNames.contains("projects")) return res([]); const r = db.transaction("projects").objectStore("projects").getAllKeys(); r.onsuccess = () => res(r.result); }; req.onerror = () => res(["error"]); }); return { layers: s.doc.layers.length, keys, recents: s.recents.length }; });
  ok(after.layers === 1, "en solo lectura no se pueden hacer cambios");
  ok(after.keys.length === 0 && after.recents === 0, "en solo lectura no se autoguarda ni entra a recientes " + JSON.stringify(after));
  const [dl2] = await Promise.all([d.p.waitForEvent("download"), d.p.locator('[data-testid="save-copy"]').dispatchEvent("click")]);
  const copyPath = path.join(tmp, "copia.estudio"); await dl2.saveAs(copyPath);
  ok(/copia/.test(dl2.suggestedFilename()) && fs.readFileSync(copyPath)[0] === 0x50, "“Guardar copia” genera un archivo nuevo"); await d.ctx.close();

  // ---------- 5. Archivos corruptos: error claro, la app sigue en Inicio ----------
  const trunc = path.join(tmp, "truncado.estudio"); fs.writeFileSync(trunc, bytes.subarray(0, Math.floor(bytes.length / 2)));
  const flipped = rezip(saved, (f) => { const k = Object.keys(f).find((n) => n.startsWith("assets/")); f[k] = f[k].map((x, i) => (i === 20 ? x ^ 0xff : x)); });
  const junk = path.join(tmp, "basura.estudio"); fs.writeFileSync(junk, "esto no es un proyecto");
  for (const [label, file, re] of [["truncado", trunc, /dañado|incompleto/], ["alterado", flipped, /dañado/], ["basura", junk, /no es un proyecto/]]) {
    const e = await fresh(browser); await openFile(e.p, file); st = await state(e.p);
    ok(st.screen === "home" && !st.name && re.test(st.toast), `archivo ${label}: ${st.toast}`); await e.ctx.close();
  }

  // ---------- 6. Reconexión de medios en lote ----------
  const noMedia = rezip(saved, (f) => { for (const k of Object.keys(f)) if (k.startsWith("media/")) delete f[k]; editJson(f, "manifest.json", (m) => { m.files = m.files.filter((x) => x.kind !== "media"); }); });
  const g = await fresh(browser); await openFile(g.p, noMedia);
  ok(/Faltan 1/.test((await state(g.p)).toast), "un paquete sin medios avisa de lo que falta");
  await g.p.evaluate(() => window.__studio.useApp.getState().switchWorkspace("video")); await g.p.waitForTimeout(800);
  ok(await g.p.locator('[data-testid="relink-banner"]').isVisible(), "aparece el panel de reconexión en lote");
  const [fc3] = await Promise.all([g.p.waitForEvent("filechooser"), g.p.locator('[data-testid="relink-files"]').click()]);
  await fc3.setFiles([{ name: "foto-medio.png", mimeType: "image/png", buffer: PNG }, { name: "otro.png", mimeType: "image/png", buffer: PNG }]); await g.p.waitForTimeout(800);
  ok(await g.p.locator('[data-testid="relink-banner"]').count() === 0 && await g.p.locator('[data-testid="media-card"]:not(.missing)').count() === 1, "los medios se reconectan en lote por nombre");
  await g.ctx.close();

  await browser.close();
  console.log(fails ? `\n${fails} fallo(s)` : "\nTodo en verde"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
