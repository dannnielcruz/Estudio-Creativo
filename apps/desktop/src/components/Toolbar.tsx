import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { textColorTarget, useTextColorTarget } from "../textColor";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useEffectiveKeys } from "../shortcuts/toolKeys";
import { useApp, type ToolId } from "../store";
import { Icon } from "./Icon";
import { VECTOR_FAMILIES, VECTOR_TOOL_DEFS } from "../vectorTools";
import { ColorControl } from "../color";

export const TOOLS: { id: ToolId; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "move", label: "Mover", key: "V" },
  { id: "marquee", icon: "marquee", label: "Selección rectangular o elíptica", key: "M" },
  { id: "lasso", icon: "lasso", label: "Lazo", key: "L" },
  { id: "polyLasso", icon: "polyLasso", label: "Lazo poligonal", key: "⇧L" },
  { id: "magLasso", icon: "magLasso", label: "Lazo magnético", key: "⇧L" },
  { id: "quickSelect", icon: "quickSelect", label: "Selección rápida", key: "⇧W" },
  { id: "wand", icon: "wand", label: "Varita mágica", key: "W" },
  { id: "brush", icon: "brush", label: "Pincel", key: "B" },
  { id: "eraser", icon: "eraser", label: "Borrador", key: "E" },
  { id: "bgEraser", icon: "bgEraser", label: "Borrador de fondo", key: "⇧E" },
  { id: "magicEraser", icon: "magicEraser", label: "Borrador mágico", key: "⇧E" },
  { id: "clone", icon: "clone", label: "Sello de clonar", key: "S" },
  { id: "spot", icon: "spot", label: "Curación puntual", key: "J" },
  { id: "heal", icon: "heal", label: "Pincel corrector", key: "Q" },
  { id: "redeye", icon: "redeye", label: "Ojos rojos", key: "Y" },
  { id: "smudge", icon: "smudge", label: "Dedo (difuminar)", key: "R" },
  { id: "dodge", icon: "dodge", label: "Esquivar / quemar", key: "O" },
  { id: "blurBrush", icon: "blurBrush", label: "Desenfocar", key: "⇧R" },
  { id: "sharpenBrush", icon: "sharpenBrush", label: "Enfocar", key: "⇧R" },
  { id: "patch", icon: "patch", label: "Parche (quita lo seleccionado con otra zona)", key: "⇧J" },
  { id: "patternStamp", icon: "patternStamp", label: "Sello de patrón (pinta un mosaico)", key: "⇧S" },
  { id: "historyBrush", icon: "historyBrush", label: "Pincel de historial (pinta una versión anterior)", key: "⇧Y" },
  { id: "sponge", icon: "sponge", label: "Esponja (saturar o desaturar)", key: "⇧R" },
  { id: "gradient", icon: "gradient", label: "Degradado", key: "G" },
  { id: "bucket", icon: "bucket", label: "Bote de pintura", key: "K" },
  { id: "eyedropper", icon: "eyedropper", label: "Cuentagotas", key: "I" },
  { id: "ruler", icon: "ruler", label: "Regla (medir distancia y ángulo)", key: "Mayús+I" },
  { id: "text", icon: "text", label: "Texto", key: "T" },
  { id: "shape", icon: "shape", label: "Formas", key: "U" },
  { id: "crop", icon: "crop", label: "Recortar", key: "C" },
  { id: "zoom", icon: "zoom", label: "Zoom", key: "Z" },
  { id: "hand", icon: "hand", label: "Mano", key: "H" },
];

/**
 * Familias de herramientas: un solo botón por familia (muestra la última usada) y el modo se cambia en la barra de opciones.
 * Los atajos y los ids de cada herramienta no cambian; es solo la presentación.
 */
export const FAMILIES: { id: string; label: string; members: ToolId[] }[] = [
  { id: "select", label: "Selección", members: ["marquee", "lasso", "polyLasso", "magLasso", "quickSelect", "wand"] },
  { id: "brush", label: "Pincel", members: ["brush"] },
  { id: "erase", label: "Borrador", members: ["eraser", "bgEraser", "magicEraser"] },
  { id: "retouch", label: "Retoque", members: ["clone", "patch", "patternStamp", "historyBrush", "spot", "heal", "redeye", "smudge", "blurBrush", "sharpenBrush", "dodge", "sponge"] },
  { id: "fill", label: "Relleno", members: ["gradient", "bucket"] },
  { id: "measure", label: "Medir", members: ["eyedropper", "ruler"] },
  { id: "text", label: "Texto", members: ["text"] },
  { id: "shape", label: "Formas", members: ["shape"] },
  { id: "crop", label: "Recortar", members: ["crop"] },
  { id: "view", label: "Vista", members: ["zoom", "hand"] },
];
export const familyOf = (tool: ToolId) => FAMILIES.find((f) => f.members.includes(tool));
const toolById = (id: ToolId) => TOOLS.find((t) => t.id === id)!;

/**
 * Última herramienta usada de cada familia (el botón de la familia muestra esa).
 * La clave lleva el modo: Foto y Vector tienen familias con el mismo id ("measure", "view"…) y distintas herramientas.
 */
const useLast = create<{ last: Record<string, ToolId>; remember(f: string, t: ToolId): void }>((set) => ({
  last: {},
  remember: (f, t) => set((s) => (s.last[f] === t ? s : { last: { ...s.last, [f]: t } })),
}));

/** Selector de modo de una familia, para la barra de opciones (Borrador: Normal / De fondo / Mágico…). */
export function ToolModes() {
  const { workspace, wsUi, setTool } = useApp();
  const tool = wsUi[workspace].tool;
  const list = workspace === "foto" ? FAMILIES : workspace === "vector" ? VECTOR_FAMILIES : [];
  const defs = workspace === "vector" ? VECTOR_TOOL_DEFS : TOOLS;
  const fam = list.find((f) => f.members.includes(tool));
  if (!fam || fam.members.length < 2) return null;
  const toolById = (id: ToolId) => defs.find((t) => t.id === id)!;
  const short: Partial<Record<ToolId, string>> = { pen: "Pluma", pencil: "Lápiz", shape: "Formas", builder: "Constructor", eraser: "Normal", bgEraser: "De fondo", magicEraser: "Mágico", marquee: "Marco", lasso: "Lazo", polyLasso: "Poligonal", magLasso: "Magnético", quickSelect: "Rápida", wand: "Varita", blurBrush: "Desenfocar", sharpenBrush: "Enfocar", sponge: "Esponja", clone: "Clonar", spot: "Puntual", heal: "Corrector", redeye: "Ojos rojos", smudge: "Dedo", dodge: "Esquivar", gradient: "Degradado", bucket: "Bote", eyedropper: "Cuentagotas", ruler: "Regla", zoom: "Zoom", hand: "Mano" };
  return (
    <div className="seg sm tool-modes" role="group" aria-label={`Modo de ${fam.label}`} data-testid="tool-modes">
      {fam.members.map((m) => (
        <button key={m} className={tool === m ? "on" : ""} aria-pressed={tool === m} data-testid={`mode-${m}`} title={toolById(m).label} onClick={() => setTool(m)}>{short[m] ?? toolById(m).label}</button>
      ))}
    </div>
  );
}

export type Family = { id: string; label: string; members: ToolId[] };
type ToolDef = { id: ToolId; icon: string; label: string; key: string };

/** Si las familias no caben, la lista muestra solo herramientas enteras (ninguna asomando a medias). */
function useWholeTools() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current; const bar = box?.parentElement; if (!box || !bar) return;
    const fit = () => {
      box.style.maxHeight = "";
      const tool = box.firstElementChild as HTMLElement | null;
      if (!tool || box.scrollHeight <= box.clientHeight) return;
      // Lo que asoma en el relleno de abajo también se ve: la lista acaba justo donde empezaría la siguiente.
      const css = getComputedStyle(box), pitch = tool.offsetHeight + (parseFloat(css.rowGap) || 0), top = parseFloat(css.paddingTop) || 0;
      box.style.maxHeight = `${top + Math.max(1, Math.floor((box.clientHeight - top) / pitch)) * pitch}px`;
    };
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); }); ro.observe(bar);
    fit();
    return () => { cancelAnimationFrame(frame); ro.disconnect(); };
  });
  return ref;
}

/** Barra de herramientas por familias, común a Foto y Vector: Mover fijo, familias con scroll, «⋯» y colores fijos abajo. */
export function FamilyRail({ ws, tools, families, aria, onPick, colors }: { ws: "foto" | "vector"; tools: ToolDef[]; families: Family[]; aria: string; onPick?(id: ToolId): void; colors: React.ReactNode }) {
  const keys = useEffectiveKeys(ws);
  const { wsUi, setTool: rawSetTool } = useApp();
  const tool = wsUi[ws].tool;
  const setTool = (id: ToolId) => (onPick ? onPick(id) : rawSetTool(id));
  const FAMILIES = families;
  const familyOf = (t: ToolId) => FAMILIES.find((f) => f.members.includes(t));
  const toolById = (id: ToolId) => tools.find((t) => t.id === id)!;
  const TOOLS = tools;
  const { last, remember } = useLast();
  const [fly, setFly] = useState<{ kind: "fam" | "all"; fam?: string; top: number; left: number } | null>(null);
  const scroller = useWholeTools();
  useEffect(() => { const f = familyOf(tool); if (f) remember(`${ws}:${f.id}`, tool); }, [ws, tool, remember]);
  useEffect(() => {
    if (!fly) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".tool-fly,.tool-fam,.tool-more")) setFly(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFly(null); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [fly]);
  const keyOf = (t: { id: ToolId; key: string }) => keys[t.id]?.toUpperCase() ?? t.key;
  const move = toolById("move");
  const open = (kind: "fam" | "all", el: HTMLElement, fam?: string) => { const r = el.getBoundingClientRect(); setFly({ kind, fam, top: r.top, left: r.right + 10 }); };
  const flyTools = !fly ? [] : fly.kind === "all" ? TOOLS : FAMILIES.find((f) => f.id === fly.fam)!.members.map(toolById);
  return (
    <aside className="toolbar" aria-label={aria}>
      <div className="tool-pin">
        <button className={"tool" + (tool === "move" ? " on" : "")} data-tool="move" onClick={() => setTool("move")} title={`${move.label} (${keyOf(move)})`} aria-pressed={tool === "move"}><Icon name={move.icon} size={21} /></button>
      </div>
      <div className="tool-scroll" ref={scroller} role="group" aria-label="Familias de herramientas">
        {FAMILIES.map((f) => {
          const prev = last[`${ws}:${f.id}`];
          const cur = toolById(f.members.includes(tool) ? tool : prev && f.members.includes(prev) ? prev : f.members[0]);
          const many = f.members.length > 1;
          return (
            <button key={f.id} className={"tool tool-fam" + (f.members.includes(tool) ? " on" : "") + (many ? " has-more" : "")} data-tool={cur.id} data-family={f.id}
              onClick={(e) => { if (many && f.members.includes(tool)) { fly?.fam === f.id ? setFly(null) : open("fam", e.currentTarget, f.id); } else { setFly(null); setTool(cur.id); } }}
              onContextMenu={(e) => { if (!many) return; e.preventDefault(); open("fam", e.currentTarget, f.id); }}
              title={`${cur.label}${many ? ` · familia ${f.label}` : ""} (${keyOf(cur)})`} aria-pressed={f.members.includes(tool)} aria-haspopup={many ? "menu" : undefined}>
              <Icon name={cur.icon} size={21} />
            </button>
          );
        })}
      </div>
      <button className="tool tool-more" data-testid="tools-more" title="Más herramientas: todas, con su atajo" aria-haspopup="menu" aria-expanded={fly?.kind === "all"} onClick={(e) => (fly?.kind === "all" ? setFly(null) : open("all", e.currentTarget))}><Icon name="more" size={21} /></button>
      {colors}
      {fly && createPortal(
        <div className="menu-pop tool-fly" role="menu" data-open="true" data-floating data-testid="tool-fly" style={{ position: "fixed", left: fly.left, top: fly.top, right: "auto", transformOrigin: "top left" }}>
          {flyTools.map((t) => (
            <button key={t.id} role="menuitem" data-testid={`fly-${t.id}`} aria-current={tool === t.id ? "true" : undefined} onClick={() => { setFly(null); setTool(t.id); }}>
              <Icon name={t.icon} size={18} /> <span>{t.label}</span> <kbd className="menu-kbd">{keyOf(t)}</kbd>
            </button>
          ))}
        </div>,
        document.querySelector(".app") ?? document.body,
      )}
    </aside>
  );
}

export function Toolbar() {
  const { fg, bg, setColors, swapColors } = useApp();
  const picked = useTextColorTarget();
  // Con letras seleccionadas, el color principal se aplica también a ellas.
  const setFg = (c: string) => { setColors({ fg: c }); textColorTarget()?.set(c, true); };
  return (
    <FamilyRail ws="foto" tools={TOOLS} families={FAMILIES} aria="Herramientas" colors={
      <div className="colors">
        <ColorControl label="Color de fondo" className="swatch bg" testid="swatch-bg" value={bg} onChange={(c) => setColors({ bg: c })}><i style={{ background: bg }} /></ColorControl>
        <ColorControl label="Color principal" className="swatch fg" testid="swatch-fg" value={picked?.color ?? fg} onChange={setFg} onCommit={() => textColorTarget()?.end()}><i style={{ background: picked?.color ?? fg }} /></ColorControl>
        <button className="tool tiny" onClick={swapColors} title="Intercambiar (X)"><Icon name="swap" size={14} /></button>
      </div>
    } />
  );
}
