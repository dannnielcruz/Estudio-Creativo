import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useEffectiveKeys } from "../../shortcuts/toolKeys";
import { useUi, type UiTool } from "../../uiStore";
import { UiIcon } from "./UiIcon";

const TOOLS: { id: UiTool; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "cursor", label: "Mover y seleccionar", key: "V" },
  { id: "frame", icon: "frame", label: "Frame (pantalla o contenedor)", key: "F" },
  { id: "rect", icon: "rect", label: "Rectángulo", key: "R" },
  { id: "ellipse", icon: "ellipse", label: "Elipse", key: "O" },
  { id: "text", icon: "type", label: "Texto", key: "T" },
  { id: "hand", icon: "hand", label: "Mano (mover la vista)", key: "H" },
];

/** Línea, flecha, polígono y estrella comparten botón: la barra cabe entera en una tablet vertical. */
const SHAPES: { id: UiTool; icon: string; label: string; key: string }[] = [
  { id: "line", icon: "line", label: "Línea", key: "L" },
  { id: "arrow", icon: "arrow", label: "Flecha", key: "⇧L" },
  { id: "polygon", icon: "polygon", label: "Polígono", key: "" },
  { id: "star", icon: "star", label: "Estrella", key: "" },
];

export function UiToolbar() {
  const keys = useEffectiveKeys("ui");
  const { tool, setTool, mode } = useUi();
  const [last, setLast] = useState<UiTool>("line");
  const [fly, setFly] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => { if (SHAPES.some((s) => s.id === tool)) setLast(tool); }, [tool]);
  useEffect(() => {
    if (!fly) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".tool-fly,[data-shapes]")) setFly(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFly(null); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [fly]);
  const keyOf = (t: { id: UiTool; key: string }) => keys[t.id]?.toUpperCase() ?? t.key;
  const title = (t: { id: UiTool; label: string; key: string }) => (keyOf(t) ? `${t.label} (${keyOf(t)})` : t.label);
  const shape = SHAPES.find((s) => s.id === (SHAPES.some((x) => x.id === tool) ? tool : last))!;
  const design = mode === "design";
  const button = (t: (typeof TOOLS)[number]) => (
    <button key={t.id} className={"tool" + (tool === t.id ? " on" : "")} disabled={!design && t.id !== "move" && t.id !== "hand"} onClick={() => setTool(t.id)} title={title(t)} aria-pressed={tool === t.id} data-tool={t.id}>
      <UiIcon name={t.icon} size={21} />
    </button>
  );
  const after = TOOLS.findIndex((t) => t.id === "ellipse") + 1;
  return (
    <aside className="toolbar" aria-label="Herramientas de UI">
      {TOOLS.slice(0, after).map(button)}
      <button className={"tool has-more" + (tool === shape.id ? " on" : "")} disabled={!design} data-tool={shape.id} data-shapes aria-haspopup="menu" aria-pressed={tool === shape.id}
        title={`${title(shape)} · toca otra vez para ver línea, flecha, polígono y estrella`}
        onClick={(e) => {
          if (tool !== shape.id) { setTool(shape.id); setFly(null); return; }
          const r = e.currentTarget.getBoundingClientRect(); setFly(fly ? null : { top: r.top, left: r.right + 10 });
        }}
        onContextMenu={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setFly({ top: r.top, left: r.right + 10 }); }}>
        <UiIcon name={shape.icon} size={21} />
      </button>
      {TOOLS.slice(after).map(button)}
      {fly && createPortal(
        <div className="menu-pop tool-fly" role="menu" data-open="true" data-floating data-testid="ui-shape-fly" style={{ position: "fixed", left: fly.left, top: fly.top, right: "auto", transformOrigin: "top left" }}>
          {SHAPES.map((t) => (
            <button key={t.id} role="menuitem" data-testid={`fly-${t.id}`} onClick={() => { setFly(null); setTool(t.id); }}>
              <UiIcon name={t.icon} size={18} /> <span>{t.label}</span> <kbd className="menu-kbd">{keyOf(t)}</kbd>
            </button>
          ))}
        </div>,
        document.querySelector(".app") ?? document.body,
      )}
    </aside>
  );
}
