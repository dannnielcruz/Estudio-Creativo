import { pixelRatio } from "../uiScale";
import { scrollCue } from "../chrome/scrollCue";
import { useViewCommands, zoomAroundCenter } from "../viewBus";
import { useTouchNav } from "../touch/touchNav";
import { useTouchGestures } from "../touch/gestures";
import { revealGestures } from "../touch/adapters";
import { appViewAdapter } from "../touch/adapters";
import { sideways, wheelDelta, zoomFactor } from "../wheel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATALOG_LABELS, catalogPhotos, filterPhotos, metaOf, addBrushStroke, addLocal, newLocal, defaultAdjustments, hasLocalEffect, isNeutral, normalizeAdjustments, setLayerAdjustments, adjustmentsKey, type Histogram, type LocalAdjust, type RasterLayer } from "@estudio/document";
import { useApp } from "../store";
import { useDevelop } from "../developStore";
import { createCanvas, ensureAssets, getBitmap, onBitmapLoaded } from "../render";
import { developInto, developLayerInto, histogramOf, maskCanvas } from "../develop";
import { RevealSidebar } from "../components/RevealPanels";
import { flag, rate } from "../components/CatalogPanel";
import { matches } from "../shortcuts/keys";
import { Icon } from "../components/Icon";
import { pickFiles } from "../platform";
import { RAW_ACCEPT } from "../rawExt";
import { deepFor, hasDeep } from "../deepStore";
import { openDeepExport } from "../components/DeepExportDialog";
import { useMerge } from "../components/MergeDialog";

const isImageLayer = (l: { kind: string; assetId?: string | null }): l is RasterLayer => l.kind === "raster" && !!(l as RasterLayer).assetId;

/** Copia reducida de la imagen para trabajar rápido en pantalla (se reutiliza mientras no cambie). */
const proxies = new Map<string, HTMLCanvasElement>();
function proxyFor(assetId: string, src: HTMLCanvasElement, max: number): HTMLCanvasElement {
  const k = Math.min(1, max / Math.max(src.width, src.height));
  if (k >= 1) return src;
  const key = `${assetId}@${Math.round(src.width * k)}`;
  let p = proxies.get(key);
  if (!p) {
    p = createCanvas(src.width * k, src.height * k);
    p.getContext("2d")!.drawImage(src, 0, 0, p.width, p.height);
    proxies.set(key, p);
    while (proxies.size > 6) proxies.delete(proxies.keys().next().value!);
  }
  return p;
}

/** Tinte sobre la zona de una selección automática, mientras aún no se le ha cambiado nada. */
function MaskTint({ local, w, h }: { local: LocalAdjust; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const k = Math.min(1, 1024 / Math.max(w, h)); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const ctx = c.getContext("2d")!; ctx.drawImage(maskCanvas(local, c.width, c.height), 0, 0);
    ctx.globalCompositeOperation = "source-in"; ctx.fillStyle = "rgba(239,68,68,.45)"; ctx.fillRect(0, 0, c.width, c.height);
  }, [local.mask?.rle, local.invert, w, h]);
  return <canvas ref={ref} data-testid="mask-tint" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, pointerEvents: "none" }} />;
}

function Viewer({ layer, onHist }: { layer: RasterLayer; onHist(h: Histogram): void }) {
  const wsUi = useApp((s) => s.wsUi); const setView = useApp((s) => s.setView);
  const view = wsUi.revelado.view;
  const compare = useDevelop((s) => s.compare); const split = useDevelop((s) => s.split); const setSplit = useDevelop((s) => s.setSplit);
  const vp = useRef<HTMLDivElement>(null);
  useTouchNav(vp, appViewAdapter);
  useTouchGestures(vp, revealGestures);
  const after = useRef<HTMLCanvasElement>(null), before = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0); const histTimer = useRef(0);
  const [held, setHeld] = useState(false);
  const [drag, setDrag] = useState<{ sx: number; sy: number; px: number; py: number } | null>(null);
  const bmp = getBitmap(layer.assetId);
  const [, bump] = useState(0);
  useEffect(() => onBitmapLoaded(() => bump((n) => n + 1)), []);
  const deepReady = !!deepFor(layer.assetId);

  const W = bmp?.width ?? layer.width, H = bmp?.height ?? layer.height;
  const fit = useCallback(() => {
    const el = vp.current; if (!el) return;
    const z = Math.min((el.clientWidth - 60) / W, (el.clientHeight - 128) / H, 4);
    setView({ zoom: z, panX: (el.clientWidth - W * z) / 2, panY: (el.clientHeight - 48 - H * z) / 2, fitted: true });
  }, [W, H, setView]);
  useViewCommands((op) => { if (op === "fit") fit(); else if (vp.current) zoomAroundCenter(vp.current, op); });
  useEffect(() => { if (view.fitted) fit(); }, [layer.id, W, H, fit]);  
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (useApp.getState().wsUi.revelado.view.fitted) fit(); });
    if (vp.current) ro.observe(vp.current);
    return () => ro.disconnect();
  }, [fit]);

  const key = adjustmentsKey(layer.adjustments ?? defaultAdjustments()) + "|" + (layer.local ? JSON.stringify(layer.local) : "");
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const a = after.current, b = before.current; if (!a || !b || !bmp) return;
      const dpr = pixelRatio();
      const want = Math.min(4096, Math.max(1024, Math.ceil(Math.max(W, H) * view.zoom * dpr)));
      const src = proxyFor(layer.assetId!, bmp, want);
      developLayerInto(a, src, layer.adjustments ?? defaultAdjustments(), layer.local, { maxSize: 8192, deep: deepFor(layer.assetId) });
      if (b.width !== src.width || b.height !== src.height) { b.width = src.width; b.height = src.height; }
      const bc = b.getContext("2d")!; bc.clearRect(0, 0, b.width, b.height); bc.drawImage(src, 0, 0);
      clearTimeout(histTimer.current);
      histTimer.current = window.setTimeout(() => onHist(histogramOf(a, 200)), 60);
    });
  }, [key, bmp, layer.assetId, Math.round(view.zoom * 20), W, H, deepReady]);  

  // Antes/después temporal con la tecla \
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key === "\\" && !(e.target as HTMLElement).matches?.("input,textarea,select")) { setHeld(true); e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.key === "\\") setHeld(false); };
    window.addEventListener("keydown", dn); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", dn); window.removeEventListener("keyup", up); };
  }, []);

  useEffect(() => {
    const el = vp.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = useApp.getState(); const v = st.wsUi.revelado.view; const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey || !sideways(e)) {
        const z = Math.min(32, Math.max(0.05, v.zoom * zoomFactor(e))); const k = z / v.zoom;
        const cx = e.clientX - r.left, cy = e.clientY - r.top;
        st.setView({ zoom: z, panX: cx - (cx - v.panX) * k, panY: cy - (cy - v.panY) * k, fitted: false });
      } else { const [dx, dy] = wheelDelta(e); st.setView({ panX: v.panX - dx, panY: v.panY - dy, fitted: false }); }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const mode = held ? "before" : compare;
  const empty = (!layer.adjustments || isNeutral(layer.adjustments)) && !hasLocalEffect(layer.local);
  const localTool = useDevelop((s) => s.localTool); const localSel = useDevelop((s) => s.localSel);
  const [draft, setDraft] = useState<{ pts: [number, number][] } | null>(null);
  const norm = (e: { clientX: number; clientY: number }): [number, number] => { const r = after.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const finishLocal = (pts: [number, number][]) => {
    const st = useDevelop.getState(); const tool = st.localTool; if (!tool || !pts.length) return;
    const app = useApp.getState(); const [a, b] = [pts[0], pts[pts.length - 1]];
    if (tool === "brush") {
      const cur = (layer.local ?? []).find((l) => l.id === st.localSel && l.kind === "brush");
      const stroke = { size: st.brushSize, pts };
      if (cur) app.commit("Pincel local", (d) => addBrushStroke(d, layer.id, cur.id, stroke));
      else { const l = newLocal("brush"); st.setLocalSel(l.id); app.commit("Pincel local", (d) => addBrushStroke(addLocal(d, layer.id, l), layer.id, l.id, stroke)); }
      return;
    }
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) return;
    const l = tool === "linear" ? newLocal("linear", { x0: a[0], y0: a[1], x1: b[0], y1: b[1] }) : newLocal("radial", { x0: a[0], y0: a[1], x1: Math.abs(b[0] - a[0]) || 0.05, y1: Math.abs(b[1] - a[1]) || 0.05 });
    st.setLocalSel(l.id); st.setLocalTool(null);
    app.commit(tool === "linear" ? "Degradado local" : "Radial local", (d) => addLocal(d, layer.id, l));
  };
  const sel = (layer.local ?? []).find((l) => l.id === localSel);
  return (
    <div className="viewport reveal-view" ref={vp} data-local-tool={localTool ?? ""}
      onPointerDown={(e) => { if (localTool && e.button === 0) { (e.currentTarget as Element).setPointerCapture(e.pointerId); setDraft({ pts: [norm(e)] }); return; } if (e.button === 0 || e.button === 1) { (e.currentTarget as Element).setPointerCapture(e.pointerId); setDrag({ sx: e.clientX, sy: e.clientY, px: view.panX, py: view.panY }); } }}
      onPointerMove={(e) => { if (draft) { const p = norm(e); setDraft({ pts: localTool === "brush" ? [...draft.pts, p] : [draft.pts[0], p] }); return; } if (drag) setView({ panX: drag.px + e.clientX - drag.sx, panY: drag.py + e.clientY - drag.sy, fitted: false }); }}
      onPointerUp={() => { if (draft) { finishLocal(draft.pts); setDraft(null); } setDrag(null); }} onDoubleClick={fit} style={{ cursor: localTool ? "crosshair" : drag ? "grabbing" : "grab" }}>
      <div className="stage reveal-stage" style={{ width: W, height: H, transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
        <div className="checker" />
        <canvas ref={after} className="rv-after" style={{ width: W, height: H }} data-testid="reveal-after" />
        <canvas ref={before} className="rv-before" style={{ width: W, height: H, opacity: mode === "after" ? 0 : 1, clipPath: mode === "split" ? `inset(0 ${100 - split}% 0 0)` : undefined }} data-testid="reveal-before" />
        {sel?.kind === "mask" && sel.enabled && isNeutral(sel.adj) && mode !== "before" && <MaskTint local={sel} w={W} h={H} />}
        {(draft || (sel && sel.kind !== "mask")) && mode !== "before" && (
          <svg className="rv-local-overlay" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ width: W, height: H }} data-testid="local-overlay">
            {draft && localTool === "linear" && draft.pts.length > 1 && <line x1={draft.pts[0][0]} y1={draft.pts[0][1]} x2={draft.pts[1][0]} y2={draft.pts[1][1]} vectorEffect="non-scaling-stroke" />}
            {draft && localTool === "radial" && draft.pts.length > 1 && <ellipse cx={draft.pts[0][0]} cy={draft.pts[0][1]} rx={Math.abs(draft.pts[1][0] - draft.pts[0][0])} ry={Math.abs(draft.pts[1][1] - draft.pts[0][1])} vectorEffect="non-scaling-stroke" />}
            {draft && localTool === "brush" && <polyline points={draft.pts.map((p) => p.join(",")).join(" ")} vectorEffect="non-scaling-stroke" />}
            {!draft && sel?.kind === "linear" && <><line x1={sel.x0} y1={sel.y0} x2={sel.x1} y2={sel.y1} vectorEffect="non-scaling-stroke" /><circle cx={sel.x0} cy={sel.y0} r={0.006} /><circle cx={sel.x1} cy={sel.y1} r={0.006} /></>}
            {!draft && sel?.kind === "radial" && <ellipse cx={sel.x0} cy={sel.y0} rx={Math.abs(sel.x1)} ry={Math.abs(sel.y1)} vectorEffect="non-scaling-stroke" />}
          </svg>
        )}
        {mode === "split" && <div className="rv-split-line" style={{ left: `${split}%`, width: 2 / view.zoom }} />}
      </div>
      <div className="rv-badge">{mode === "before" ? "ANTES" : mode === "split" ? "ANTES | DESPUÉS" : empty ? "ORIGINAL" : "DESPUÉS"}</div>
      {mode === "split" && (
        <div className="rv-split" onPointerDown={(e) => e.stopPropagation()}><input type="range" min={2} max={98} value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Posición del antes y después" /></div>
      )}
      <div className="statusbar" onPointerDown={(e) => e.stopPropagation()}>
        <span>{W} × {H} px</span><span className="grow" />
        <button className="link" onClick={fit}>Ajustar</button>
        <button className="link" onClick={() => { const el = vp.current!; setView({ zoom: 1, panX: (el.clientWidth - W) / 2, panY: (el.clientHeight - H) / 2, fitted: false }); }}>100%</button>
        <button className="link" onClick={() => vp.current && zoomAroundCenter(vp.current, "out")}>−</button>
        <b>{Math.round(view.zoom * 100)}%</b>
        <button className="link" onClick={() => vp.current && zoomAroundCenter(vp.current, "in")}>+</button>
      </div>
    </div>
  );
}

function Thumb({ layer, active, selected, onClick }: { layer: RasterLayer; active: boolean; selected: boolean; onClick(e: React.MouseEvent): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [, bump] = useState(0);
  useEffect(() => onBitmapLoaded(() => bump((n) => n + 1)), []);
  const bmp = getBitmap(layer.assetId);
  const key = adjustmentsKey(layer.adjustments ?? defaultAdjustments()) + (layer.local ? JSON.stringify(layer.local) : "");
  useEffect(() => {
    const c = ref.current; if (!c || !bmp) return;
    const k = Math.min(1, 160 / Math.max(bmp.width, bmp.height));
    const tmp = createCanvas(bmp.width * k, bmp.height * k); tmp.getContext("2d")!.drawImage(bmp, 0, 0, tmp.width, tmp.height);
    const out = createCanvas(tmp.width, tmp.height);
    developLayerInto(out, tmp, layer.adjustments ?? defaultAdjustments(), layer.local, { maxSize: 400 });
    c.width = out.width; c.height = out.height; c.getContext("2d")!.drawImage(out, 0, 0);
  }, [bmp, key]);  
  const edited = !!layer.adjustments && !isNeutral(layer.adjustments);
  const meta = metaOf(layer);
  return (
    <button className={"film-thumb" + (active ? " on" : "") + (selected ? " sel" : "") + (meta.flag === "reject" ? " rej" : "")} onClick={onClick} title={layer.name} data-layer={layer.id} data-rating={meta.rating ?? 0} data-flag={meta.flag ?? ""} aria-pressed={selected}>
      <canvas ref={ref} />{edited && <i className="film-dot" title="Con ajustes de revelado" />}
      {(meta.rating || meta.flag || meta.label) && (
        <b className="film-meta">
          {meta.flag === "pick" && <i title="Elegida">⚑</i>}{meta.flag === "reject" && <i title="Rechazada">✕</i>}
          {meta.rating ? <i className="stars">{"★".repeat(meta.rating)}</i> : null}
          {meta.label && <i className="lbl" style={{ background: CATALOG_LABELS.find((l) => l.id === meta.label)?.color }} />}
        </b>
      )}
      <span>{layer.name}</span>
    </button>
  );
}

export function RevealWorkspace() {
  const doc = useApp((s) => s.doc); const activeId = useApp((s) => s.activeLayerId);
  const compare = useDevelop((s) => s.compare); const setCompare = useDevelop((s) => s.setCompare);
  const clipboard = useDevelop((s) => s.clipboard);
  const [hist, setHist] = useState<Histogram | null>(null);
  const filter = useDevelop((s) => s.filter); const catSel = useDevelop((s) => s.catSel);
  const images = useMemo(() => (doc ? doc.layers.filter(isImageLayer) : []), [doc]);
  const layer = images.find((l) => l.id === activeId) ?? images.at(-1);
  // La tira muestra las que pasan el filtro; la foto activa se ve siempre para no perder el lugar.
  const shown = useMemo(() => { const ok = new Set(filterPhotos(catalogPhotos(doc ?? { layers: [] } as never), filter).map((l) => l.id)); return images.filter((l) => ok.has(l.id) || l.id === layer?.id); }, [images, filter, doc, layer?.id]);
  const anchor = useRef<string | null>(null);
  const clickThumb = (e: React.MouseEvent, l: RasterLayer) => {
    const st = useDevelop.getState(); const cur = st.catSel;
    if (e.shiftKey && layer) {
      const a = shown.findIndex((x) => x.id === (anchor.current ?? layer.id)), b = shown.findIndex((x) => x.id === l.id);
      st.setCatSel(shown.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id));
    } else if (e.metaKey || e.ctrlKey) {
      const base = cur.length ? cur : layer ? [layer.id] : [];
      st.setCatSel(base.includes(l.id) ? base.filter((x) => x !== l.id) : [...base, l.id]); anchor.current = l.id;
    } else { anchor.current = l.id; st.setCatSel([]); useApp.setState({ activeLayerId: l.id }); }
    if (e.shiftKey || e.metaKey || e.ctrlKey) useApp.setState({ activeLayerId: l.id });
  };
  useEffect(() => { // atajos del catálogo: 0–5 valoran, P elegida, X rechazada, U sin marca
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.matches?.("input,textarea,select,[contenteditable=true]")) return;
      for (let n = 0; n <= 5; n++) if (matches(e, String(n))) { e.preventDefault(); rate(n || null); return; }
      if (matches(e, "p")) { e.preventDefault(); flag("pick"); } else if (matches(e, "x")) { e.preventDefault(); flag("reject"); } else if (matches(e, "u")) { e.preventDefault(); flag(null); }
    };
    window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on);
  }, []);

  useEffect(() => { if (doc) void ensureAssets(doc); }, [doc]);
  useEffect(() => { if (layer && layer.id !== activeId) useApp.setState({ activeLayerId: layer.id }); }, [layer?.id]);  

  const app = useApp.getState();
  const reset = () => { if (layer) app.commit("Restablecer revelado", (d) => setLayerAdjustments(d, layer.id, undefined)); };
  const copy = () => { if (layer) { useDevelop.getState().setClipboard(normalizeAdjustments(layer.adjustments)); app.toast("Ajustes copiados"); } };
  const paste = () => { if (layer && clipboard) app.commit("Pegar ajustes", (d) => setLayerAdjustments(d, layer.id, clipboard)); };
  const syncAll = () => {
    if (!layer) return;
    const a = normalizeAdjustments(layer.adjustments);
    app.commit("Aplicar ajustes a todas", (d) => images.reduce((acc, l) => setLayerAdjustments(acc, l.id, a), d));
    app.toast(`Ajustes aplicados a ${images.length} foto${images.length === 1 ? "" : "s"}`);
  };
  const importPhoto = async () => { const f = await pickFiles("image/*," + RAW_ACCEPT, true); for (const x of f) await useApp.getState().importImage(x); };
  const edited = !!layer?.adjustments && !isNeutral(layer.adjustments);

  return (
    <div className="ws ws-reveal">
      <div className="optionsbar wrap" ref={scrollCue} role="toolbar" aria-label="Opciones de revelado">
        <div className="seg sm" aria-label="Comparar">
          <button className={compare === "after" ? "on" : ""} onClick={() => setCompare("after")} data-compare="after">Después</button>
          <button className={compare === "before" ? "on" : ""} onClick={() => setCompare("before")} data-compare="before">Antes</button>
          <button className={compare === "split" ? "on" : ""} onClick={() => setCompare("split")} data-compare="split"><Icon name="compare" size={13} /> Dividido</button>
        </div>
        <span className="hint small" style={{ marginLeft: 0 }}>Mantén <kbd>\</kbd> para ver el antes</span>
        <span className="grow" />
        <div className="btn-row">
          <button className="btn sm" data-testid="reveal-hdr" onClick={() => useMerge.getState().show("hdr")} title="Funde varias exposiciones de la misma escena">HDR…</button>
          <button className="btn sm" data-testid="reveal-pano" onClick={() => useMerge.getState().show("pano")} title="Une varias fotos en una panorámica">Panorama…</button>
          {layer && hasDeep(layer.assetId) && <button className="btn sm" data-testid="reveal-deep-export" onClick={openDeepExport} title="TIFF o PNG de 16 bits a tamaño completo">Exportar en 16 bits</button>}
          <button className="btn sm" disabled={!layer} onClick={copy}>Copiar ajustes</button>
          <button className="btn sm" disabled={!layer || !clipboard} onClick={paste}>Pegar ajustes</button>
          <button className="btn sm" disabled={!layer || images.length < 2} onClick={syncAll} title="Aplica estos ajustes a todas las fotos del proyecto">Sincronizar todas</button>
          <button className="btn sm" disabled={!edited} onClick={reset} data-act="reset"><Icon name="reset" size={14} /> Restablecer</button>
          <button className="btn sm" disabled={!layer} data-testid="reveal-crop" onClick={() => { app.switchWorkspace("foto"); app.setTool("crop"); }} title="Abre el recorte, con proporción y enderezado"><Icon name="crop" size={14} /> Recortar</button>
          <button className="btn sm" disabled={!layer} data-testid="reveal-heal" onClick={() => { app.switchWorkspace("foto"); app.setTool("spot"); }} title="Quita manchas y motas con la curación puntual"><Icon name="spot" size={14} /> Curar manchas</button>
          <button className="btn sm" onClick={() => app.switchWorkspace("foto")} title="El resultado ya se ve en Foto"><Icon name="image" size={14} /> Ver en Foto</button>
        </div>
      </div>
      <div className="ws-body">
        <div className="reveal-main">
          {layer ? <Viewer key={layer.id} layer={layer} onHist={setHist} /> : (
            <div className="viewport reveal-empty">
              <div className="empty-card">
                <Icon name="sliders" size={34} />
                <h2>Revela tus fotos</h2>
                <p>Importa una foto para ajustar luz, color y detalle sin perder la original. Verás el resultado también en Foto.</p>
                <button className="btn primary" onClick={importPhoto} data-act="import-photo"><Icon name="upload" size={16} /> Importar fotos</button>
                <small className="muted">También puedes arrastrar imágenes a esta ventana.</small>
              </div>
            </div>
          )}
          <div className="filmstrip" aria-label="Fotos del proyecto">
            {shown.map((l) => <Thumb key={l.id} layer={l} active={l.id === layer?.id} selected={catSel.includes(l.id)} onClick={(e) => clickThumb(e, l)} />)}
            <button className="film-add" onClick={importPhoto} title="Importar fotos"><Icon name="plus" size={20} /></button>
          </div>
        </div>
        <RevealSidebar layer={layer} hist={hist} />
      </div>
    </div>
  );
}
