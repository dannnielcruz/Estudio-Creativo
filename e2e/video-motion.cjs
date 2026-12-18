// E2E de Video y Motion (Playwright contra `pnpm dev`). Uso:
//   pnpm dev --host 127.0.0.1 &   y luego   NODE_PATH=<ruta a playwright> node e2e/video-motion.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://127.0.0.1:1420/";
const DOC = "/@fs" + require("path").resolve(__dirname, "../packages/document/src/index.ts");
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(BASE); await p.waitForTimeout(1000);
  await p.evaluate(async (DOC) => { const D = await import(DOC); await window.__studio.useApp.getState().openDocument(D.createDocument({ width: 1280, height: 720 }), "video"); }, DOC);
  await p.waitForTimeout(500);

  // ---- Video: título con opacidad animada ----
  await p.click('[data-testid="tab-titles"]');
  await p.locator('[data-testid="title-preset"]').first().click();
  await p.waitForTimeout(300);
  const clip = () => p.evaluate(() => { const D = window.__studio.useApp.getState().doc; return D.timeline.tracks.flatMap((t) => t.clips)[0] ?? null; });
  let c = await clip(); ok(!!c && c.kind === "title", "Video: se agregó un clip de título");
  await p.click('[data-testid="anim-opacity"]'); await p.waitForTimeout(200);
  c = await clip(); ok(c.keys?.opacity?.length === 1, "Video: el cronómetro crea un fotograma de opacidad");
  await p.evaluate((t) => window.__video.player.seek(t), c.start + 2); await p.waitForTimeout(300);
  await p.click('[data-testid="key-opacity"]'); await p.waitForTimeout(200);
  c = await clip(); ok(c.keys.opacity.length === 2, "Video: el rombo agrega un fotograma en el cabezal");
  await p.evaluate(({ id, t }) => { const s = window.__studio.useApp.getState(); s.commit("t", (d) => ({ ...d, timeline: { ...d.timeline, tracks: d.timeline.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((x) => x.id === id ? { ...x, keys: { opacity: x.keys.opacity.map((k, i) => ({ ...k, v: i ? 0 : 1, ease: [0, 0, 1, 1] })) } } : x) })) } })); }, { id: c.id, t: 0 });
  const mid = await p.evaluate(async ({ DOC, t }) => { const D = await import(DOC); const d = window.__studio.useApp.getState().doc; return D.frameAt(D.getVideo(d), t)[0]?.alpha; }, { DOC, t: c.start + 1 });
  ok(Math.abs(mid - 0.5) < 0.05, `Video: opacidad interpolada a mitad = ${mid?.toFixed(2)}`);

  // ---- Cambio de espacio sin perder estado; deshacer/rehacer entre espacios ----
  await p.evaluate(() => window.__studio.useApp.getState().switchWorkspace("motion")); await p.waitForTimeout(500);
  const keysAfterSwitch = (await clip()).keys.opacity.length; ok(keysAfterSwitch === 2, "Cambiar a Motion conserva los fotogramas del clip");
  await p.evaluate(() => window.__studio.useApp.getState().undo()); await p.waitForTimeout(200);
  ok((await clip()).keys.opacity[1].v === 1, "Deshacer desde Motion revierte el cambio hecho en Video");
  await p.evaluate(() => window.__studio.useApp.getState().redo());

  // ---- Motion: capa animada y exportación ----
  await p.getByRole("button", { name: /Rectángulo/ }).first().click(); await p.waitForTimeout(300);
  const layers = await p.evaluate(() => window.__studio.useApp.getState().doc.layers.length); ok(layers === 1, "Motion: se agregó una capa");
  await p.evaluate(async (DOC) => {
    const D = await import(DOC); const st = window.__studio.useApp.getState(); const id = st.doc.layers[0].id;
    st.commit("anim", (d) => D.setPropValue(D.toggleAnimated(d, null, id, "x", 0), null, id, "x", 300, 2));
  }, DOC);
  const r = await p.evaluate(async () => {
    const { exportMotion } = await import("/src/motion/motionExport.ts");
    const D = await import("/@fs/home/user/work/ec/packages/document/src/index.ts");
    const doc = window.__studio.useApp.getState().doc; const comp = D.activeComp(D.getMotion(doc));
    const out = {};
    for (const k of ["webm", "gif", "lottie"]) { try { out[k] = (await exportMotion(k, doc, { ...comp, duration: 1, fps: 10 }, { scale: 0.25, onProgress() {} })).blob.size; } catch (e) { out[k] = String(e.message); } }
    return out;
  });
  ok(typeof r.webm === "number" && r.webm > 500, "Motion: exporta WebM " + r.webm); ok(typeof r.gif === "number" && r.gif > 100, "Motion: exporta GIF " + r.gif); ok(typeof r.lottie === "number", "Motion: exporta Lottie " + r.lottie);

  // ---- Guardar y reabrir ----
  const back = await p.evaluate(async (DOC) => { const D = await import(DOC); const d = window.__studio.useApp.getState().doc; return D.parseDocument(D.serializeDocument(d)); }, DOC);
  ok(back.timeline.tracks.flatMap((t) => t.clips)[0].keys.opacity.length === 2 && back.timeline.comps[0].anims[back.layers[0].id].tracks.x.length === 2, "Guardar y reabrir conserva Video y Motion");

  // ---- Abrir un proyecto v1 (formato anterior) desde cero ----
  const mig = await p.evaluate(async (DOC) => {
    const D = await import(DOC);
    const v1 = JSON.stringify({ format: "estudio", version: 1, savedAt: 1, document: { id: "old", name: "Viejo", width: 640, height: 360, layers: [], artboards: [], assets: {},
      timeline: { fps: 30, duration: 10, tracks: [] }, video: { fps: 24, media: {}, tracks: [{ id: "t1", kind: "video", clips: [{ id: "k1", kind: "title", name: "T", start: 0, duration: 2, title: { text: "Hola" } }] }] },
      motion: { version: 1, activeId: "c", comps: [{ id: "c", name: "A", fps: 24, duration: 2, anims: {} }] } } });
    await window.__studio.useApp.getState().openDocument(D.parseDocument(v1), "video");
    const d = window.__studio.useApp.getState().doc;
    return { fps: d.timeline.fps, clips: d.timeline.tracks.flatMap((t) => t.clips).length, comp: d.timeline.activeComp, legacy: "video" in d || "motion" in d };
  }, DOC);
  await p.waitForTimeout(400);
  ok(mig.fps === 24 && mig.clips === 1 && mig.comp === "c" && !mig.legacy, "Abrir un proyecto v1 migra a la línea de tiempo común " + JSON.stringify(mig));

  ok(errs.length === 0, "sin errores de consola " + JSON.stringify(errs.slice(0, 3)));
  await b.close(); process.exit(fails ? 1 : 0);
})();
