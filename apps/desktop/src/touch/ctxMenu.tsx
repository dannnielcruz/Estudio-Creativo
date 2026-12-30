import { useEffect, useRef } from "react";
import { create } from "zustand";
import { Icon } from "../components/Icon";
import { useApp } from "../store";
import { useRename } from "../chrome/rename";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { copySelection } from "../clipboardOps";
import { groupSelectedLayers } from "../groupOps";
import * as vec from "../vectorActions";
import * as ui from "../uiActions";
import { duplicateSelected, deleteSelected, freezeAtPlayhead, splitAtPlayhead, toggleMarker } from "../video/videoStore";
import type { WorkspaceId } from "../workspaces";
import { modeMenus } from "../menus/modes";
import { isRaster } from "../workspaces";

export interface CtxItem { id: string; label: string; icon: string; run(): void; danger?: boolean; sep?: boolean }

interface CtxState { open: { x: number; y: number; items: CtxItem[]; mouse?: boolean } | null; show(x: number, y: number, items: CtxItem[], mouse?: boolean): void; hide(): void }
/** Menú contextual: pulsación larga (táctil) o clic secundario (ratón). Solo interfaz; no forma parte del documento. */
export const useCtx = create<CtxState>((set) => ({ open: null, show: (x, y, items, mouse) => items.length && set({ open: { x, y, items, mouse } }), hide: () => set({ open: null }) }));

/** Acciones de la selección de cada espacio, las mismas que la barra de acciones más las de orden y copia. */
export function ctxItemsFor(ws: WorkspaceId): CtxItem[] {
  const a = useApp.getState();
  if (isRaster(ws) || ws === "revelado") {
    if (!a.activeLayerId) return [];
    return [
      { id: "copy", label: "Copiar", icon: "copy", run: () => copySelection(false) },
      { id: "dup", label: "Duplicar", icon: "copy", run: () => a.duplicateActive() },
      { id: "group", label: "Agrupar", icon: "group", run: () => groupSelectedLayers() },
      { id: "del", label: "Borrar", icon: "trash", run: () => useApp.getState().deleteActive(), danger: true },
    ];
  }
  if (ws === "vector") {
    if (!useVector.getState().sel.length) return [];
    return [
      { id: "dup", label: "Duplicar", icon: "copy", run: () => vec.duplicateSelection() },
      { id: "group", label: "Agrupar", icon: "group", run: () => vec.groupSelection() },
      { id: "ungroup", label: "Desagrupar", icon: "group", run: () => vec.ungroupSelection() },
      { id: "front", label: "Traer al frente", icon: "chevron", run: () => vec.reorderSelection("top") },
      { id: "back", label: "Enviar al fondo", icon: "chevron", run: () => vec.reorderSelection("bottom") },
      { id: "del", label: "Borrar", icon: "trash", run: () => vec.deleteSelection(), danger: true },
    ];
  }
  if (ws === "ui") {
    if (!useUi.getState().sel.length) return [];
    return [
      { id: "dup", label: "Duplicar", icon: "copy", run: () => ui.duplicateSelection() },
      { id: "group", label: "Agrupar", icon: "group", run: () => ui.groupSelection() },
      { id: "ungroup", label: "Desagrupar", icon: "group", run: () => ui.ungroupSelection() },
      { id: "front", label: "Traer al frente", icon: "chevron", run: () => ui.reorder("front") },
      { id: "back", label: "Enviar al fondo", icon: "chevron", run: () => ui.reorder("back") },
      { id: "del", label: "Borrar", icon: "trash", run: () => ui.deleteSelection(), danger: true },
    ];
  }
  if (ws === "motion") {
    if (!a.activeLayerId) return [];
    return [
      { id: "dup", label: "Duplicar capa", icon: "copy", run: () => a.duplicateActive() },
      { id: "del", label: "Borrar capa", icon: "trash", run: () => useApp.getState().deleteActive(), danger: true },
    ];
  }
  if (ws === "video") {
    return [
      { id: "split", label: "Cortar aquí", icon: "scissors", run: splitAtPlayhead },
      { id: "dup", label: "Duplicar", icon: "copy", run: duplicateSelected },
      { id: "freeze", label: "Congelar fotograma", icon: "film", run: () => void freezeAtPlayhead() },
      { id: "marker", label: "Marcador", icon: "title", run: toggleMarker },
      { id: "del", label: "Borrar", icon: "trash", run: () => deleteSelected(false), danger: true },
      { id: "ripple", label: "Borrar y cerrar hueco", icon: "trash", run: () => deleteSelected(true), danger: true },
    ];
  }
  return [];
}

/** Sin nada seleccionado, el clic secundario ofrece lo del menú «Seleccionar» del espacio (p. ej. Todo). */
function emptyItems(ws: WorkspaceId): CtxItem[] {
  // Sin nada elegido: las primeras acciones de Seleccionar; en los modos sin ese menú, las de Vista.
  const menus = modeMenus(ws);
  const menu = menus.find((m) => m.id === "select") ?? menus.find((m) => m.id === "view");
  return (menu?.items ?? []).flatMap((it, i) => (it === "sep" || it.disabled ? [] : [{ id: `${menu!.id}-${i}`, label: it.label, icon: menu!.id === "select" ? "select" : "fit", run: it.run }])).slice(0, 3);
}

/** Clic secundario del ratón sobre el área de trabajo, capas o línea de tiempo. Devuelve si abrió un menú. */
export function openMouseCtx(e: MouseEvent): boolean {
  const { screen, doc, workspace } = useApp.getState(); if (screen !== "editor" || !doc) return false;
  const t = e.target as Element;
  // Con el dedo, la pulsación larga solo se atiende aquí en las filas (capas, árbol); los lienzos tienen su propio gesto.
  const touch = (e as PointerEvent).pointerType === "touch";
  if (e.defaultPrevented || (touch && !t.closest?.(".layers li,.tree-row,.mt-label"))) return false;
  if (!t.closest?.(".ws") || t.closest("input,textarea,select,[contenteditable=true],.touch-ctx,.toolbar,.menu-pop,.tool-fly")) return false;
  const row = t.closest<HTMLElement>(".layers li,.clip,.tree-row,.mt-label");
  row?.click(); // el menú actúa sobre lo que está bajo el cursor
  let items = ctxItemsFor(workspace);
  if (!items.length) items = emptyItems(workspace);
  // Sobre una fila que admite nombre propio (capa, grupo o elemento), renombrar va primero.
  const named = row?.querySelector<HTMLElement>("[data-rename]")?.dataset.rename;
  if (named) items = [{ id: "rename", label: "Renombrar", icon: "pencil", run: () => useRename.getState().start(named) }, ...items];
  if (!items.length) return false;
  e.preventDefault();
  useCtx.getState().show(e.clientX, e.clientY, items, !touch);
  return true;
}

/** Abre el menú contextual del espacio activo junto al punto tocado. */
export function openCtxAt(x: number, y: number) {
  const { screen, doc, workspace } = useApp.getState(); if (screen !== "editor" || !doc) return;
  useCtx.getState().show(x, y, ctxItemsFor(workspace));
}

export function TouchContextMenu() {
  const open = useCtx((s) => s.open);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) useCtx.getState().hide(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") useCtx.getState().hide(); };
    // Un pequeño retraso evita que el mismo toque que abrió el menú lo cierre al soltar.
    const t = window.setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
    document.addEventListener("keydown", esc);
    return () => { window.clearTimeout(t); document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!open) return null;
  const W = 232, H = open.items.length * (open.mouse ? 32 : 52) + 12;
  const left = Math.max(8, Math.min(open.mouse ? open.x : open.x - W / 2, window.innerWidth - W - 8));
  const top = Math.max(8, Math.min(open.mouse ? open.y : open.y + 12, window.innerHeight - H - 8));
  return (
    <div ref={ref} className={"touch-ctx" + (open.mouse ? " mouse" : "")} role="menu" aria-label="Acciones" data-testid="touch-ctx" style={{ left, top, width: W, transformOrigin: `${open.x - left}px ${open.y - top}px` }} onContextMenu={(e) => e.preventDefault()}>
      {open.items.map((it) => (
        <button key={it.id} role="menuitem" className={"tc-item" + (it.danger ? " danger" : "")} data-testid={`ctx-${it.id}`} onClick={() => { useCtx.getState().hide(); it.run(); }}>
          <Icon name={it.icon} size={open.mouse ? 16 : 20} /> <span>{it.label}</span>
        </button>
      ))}
    </div>
  );
}
