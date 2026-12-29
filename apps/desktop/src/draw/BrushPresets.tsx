import { useEffect, useRef, useState } from "react";
import { BRUSH_PRESETS, stampAlpha, type BrushPreset } from "../brushPresets";
import { presetOf, useImportedBrushes } from "./abrBrushes";
import { androidApp, pickFiles } from "../platform";
import { applyTexture, stampTip, sweep, wetEdge } from "./brushEngine";
import { useApp } from "../store";
import { createWetStroke } from "./wet";

const W = 120, H = 34;

/** Muestra de un pincel húmedo: pintada con el propio motor, sobre un lienzo vacío. */
function wetSample(g: CanvasRenderingContext2D, kind: "water" | "oil", css: string) {
  const w = W * 2, h = H * 2;
  const rgb = css.match(/\d+/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
  const hex = "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
  const stroke = createWetStroke(kind, { width: w, height: h, read: (_x, _y, rw, rh) => new Uint8ClampedArray(rw * rh * 4), color: hex, opacity: 90, mix: 55, layer: "muestra" });
  let from = { x: 20, y: h / 2 };
  for (let i = 1; i <= 24; i++) {
    const t = i / 24, to = { x: 20 + t * (w - 40), y: h / 2 + Math.sin(t * Math.PI * 2) * 14 };
    stroke.segment(0, from, to, 26, 0.75);
    from = to;
  }
  stroke.finish();
  const img = g.createImageData(w, h);
  stroke.read(0, 0, w, h, img.data);
  g.putImageData(img, 0, 0);
}

/** Trazo de muestra: una onda con la dureza, opacidad y presión del preajuste, a escala. */
export function Sample({ preset }: { preset: BrushPreset }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme);
  useEffect(() => {
    const c = ref.current; const g = c?.getContext("2d"); if (!c || !g) return;
    const o = preset.opts;
    const color = getComputedStyle(c).color;
    const stroke = document.createElement("canvas"); stroke.width = W * 2; stroke.height = H * 2;
    const s = stroke.getContext("2d")!; s.scale(2, 2);
    const size = Math.max(2, Math.min(20, Math.sqrt(o.brushSize) * 2.2));
    const soft = (1 - o.brushHardness / 100) * size * 0.45;
    // La sombra desenfocada dibuja el borde suave (el punto real queda fuera del lienzo).
    const hard = o.brushHardness;
    if (o.brushWet !== "none") { wetSample(g, o.brushWet, color); return; }
    const swept = o.brushTip === "square" || o.brushTip === "bristle" ? o.brushTip : null;
    let prev: { x: number; y: number; nx: number; ny: number } | null = null, prevSize = 0;
    for (let i = 0, n = Math.round(90 * Math.min(1, 12 / o.brushSpacing)); i <= n; i++) {
      const t = i / n, x = 10 + t * (W - 20), y = H / 2 + Math.sin(t * Math.PI * 2) * 8;
      const d = Math.max(1.2, size * (o.brushPressure ? 0.25 + 0.75 * Math.sin(Math.PI * t) : 1));
      const alpha = o.brushPressureOpacity ? Math.max(0.15, Math.sin(Math.PI * t)) : 1;
      if (swept) {
        const slope = Math.cos(t * Math.PI * 2) * 16 * Math.PI, len = Math.hypot(W - 20, slope);
        const next = { x, y, nx: -slope / len, ny: (W - 20) / len };
        if (prev) sweep(s, swept, prev, next, prevSize, d, color, alpha, x);
        prev = next; prevSize = d;
      } else {
        s.globalAlpha = o.brushPressureOpacity ? stampAlpha(alpha, o.brushSpacing) : 1;
        stampTip(s, x, y, { tip: o.brushTip, size: d, hard, color, angle: o.brushAngle, scatter: o.brushScatter * 0.4 }, i + 1);
      }
    }
    s.globalAlpha = 1;
    s.setTransform(1, 0, 0, 1, 0, 0);
    if (o.brushTexture === "wash") wetEdge(s, 3);
    applyTexture(s, o.brushTexture, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.globalAlpha = o.brushOpacity / 100;
    g.drawImage(stroke, 0, 0);
  }, [preset, theme]);
  return <canvas ref={ref} width={W * 2} height={H * 2} style={{ width: W, height: H }} aria-hidden />;
}

const isActive = (p: BrushPreset, o: ReturnType<typeof useApp.getState>["options"]) =>
  Object.entries(p.opts).every(([k, v]) => o[k as keyof BrushPreset["opts"]] === v);

/** El pincel en uso: coincidencia exacta o, si solo se cambió el tamaño o la opacidad, el mismo pincel. */
export function activePreset(o: ReturnType<typeof useApp.getState>["options"]): BrushPreset | undefined {
  const all = [...BRUSH_PRESETS, ...useImportedBrushes.getState().brushes.map(presetOf)];
  return all.find((p) => isActive(p, o))
    ?? all.find((p) => Object.entries(p.opts).every(([k, v]) => k === "brushSize" || k === "brushOpacity" || k === "brushMix" || o[k as keyof BrushPreset["opts"]] === v));
}

const FAVS = "estudio.draw.favs";
const loadFavs = (): string[] => { try { const v = JSON.parse(localStorage.getItem(FAVS) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const GROUPS = ["Favoritos", "Básicos", "Boceto", "Tinta", "Pintura", "Efectos", "Importados"] as const;

// Android filtra por tipo y no conoce `.abr`: con filtro, los pinceles saldrían en gris.
const importAbr = async () => { const [file] = await pickFiles(androidApp() ? "" : ".abr"); if (file) await useImportedBrushes.getState().importFile(file); };

/** Biblioteca de pinceles por familias; la estrella guarda el pincel en Favoritos. */
export function BrushPresets() {
  const options = useApp((s) => s.options);
  const setOptions = useApp((s) => s.setOptions);
  const [favs, setFavs] = useState(loadFavs);
  const [group, setGroup] = useState<(typeof GROUPS)[number]>(() => {
    const current = activePreset(useApp.getState().options);
    const mine = loadFavs();
    if (mine.length && (!current || mine.includes(current.id))) return "Favoritos";
    return current?.group ?? "Básicos";
  });
  const imported = useImportedBrushes((s) => s.brushes);
  const summary = useImportedBrushes((s) => s.report);
  const busy = useImportedBrushes((s) => s.busy);
  useEffect(() => { void useImportedBrushes.getState().load(); }, []);
  const toggle = (id: string) => {
    const next = favs.includes(id) ? favs.filter((f) => f !== id) : [...favs, id];
    setFavs(next);
    try { localStorage.setItem(FAVS, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  const list = [...BRUSH_PRESETS, ...imported.map(presetOf)].filter((p) => (group === "Favoritos" ? favs.includes(p.id) : p.group === group));
  return (
    <>
      <div className="draw-chips" role="tablist" aria-label="Familias de pinceles">
        {GROUPS.map((g) => <button key={g} role="tab" aria-selected={group === g} className={"draw-chip" + (group === g ? " on" : "")} data-testid={`draw-group-${g}`} onClick={() => setGroup(g)}>{g}</button>)}
      </div>
      {group === "Importados" && (
        <>
          <button className="draw-item on" data-testid="draw-import-abr" disabled={busy} onClick={() => void importAbr()}>{busy ? "Importando…" : "Importar pinceles de Photoshop (.abr)"}</button>
          {summary && (
            <div className="draw-hint" role="status" data-testid="draw-abr-report">
              {summary.map((line) => <p key={line}>{line}</p>)}
              <button className="draw-chip" onClick={() => useImportedBrushes.setState({ report: null })}>Entendido</button>
            </div>
          )}
        </>
      )}
      {!list.length && group === "Favoritos" && <p className="draw-hint">Toca la estrella de un pincel para tenerlo aquí.</p>}
      <div className="draw-presets" role="group" aria-label="Preajustes de pincel">
        {list.map((p) => (
          <div key={p.id} className="draw-preset-cell">
            <button className={"draw-preset" + (isActive(p, options) ? " on" : "")} aria-pressed={isActive(p, options)} data-testid={`draw-preset-${p.id}`} aria-label={p.name} title={p.hint} onClick={() => setOptions(p.opts)}>
              <Sample preset={p} />
              <span>{p.name.replace(" (estabilizada)", "")}</span>
            </button>
            {p.group === "Importados" && group === "Importados" && (
              <button className="draw-del" aria-label={`Eliminar pincel: ${p.name}`} data-testid={`draw-del-${p.id}`} onClick={() => void useImportedBrushes.getState().remove(p.id.slice(4))}>×</button>
            )}
            <button className={"draw-fav" + (favs.includes(p.id) ? " on" : "")} aria-pressed={favs.includes(p.id)} aria-label={`${favs.includes(p.id) ? "Quitar de" : "Añadir a"} favoritos: ${p.name}`} data-testid={`draw-fav-${p.id}`} onClick={() => toggle(p.id)}>{favs.includes(p.id) ? "★" : "☆"}</button>
          </div>
        ))}
      </div>
    </>
  );
}
