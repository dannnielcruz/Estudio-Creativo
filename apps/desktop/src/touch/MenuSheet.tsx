import { useProjectSettings } from "../components/ProjectSettingsDialog";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { Icon } from "../components/Icon";
import { useVersions } from "../versions/HistoryDialog";
import { useApp } from "../store";
import type { WorkspaceId } from "../workspaces";
import { exportItems } from "../menus/exportItems";
import { useAi } from "../ai/aiStore";
import { useSchool } from "../school/schoolStore";
import { useShortcuts } from "../shortcuts/dialogStore";
import { fileActions, useFile } from "../fileStore";
import { cloudAvailable, desktopFiles } from "../fileio";
import { modeMenus } from "../menus/modes";
import type { MenuDef, MenuItemDef } from "../menus/types";
import { useTouch } from "./touchStore";
import { useReview } from "../review/reviewStore";
import { useProjectInfo } from "../projects/projectsStore";

/** Hoja de menús de la tablet: sustituye la barra de menús, Guardar, Exportar, Nube, IA y Escuela por un solo botón. */
export const useSheet = create<{ open: boolean; set(v: boolean): void }>((set) => ({ open: false, set: (open) => set({ open }) }));

interface Actions { onOpen(): void; onSave(): void; onExport(t: "png" | "jpg" | "tiff" | "pdf"): void }

export function MenuButton() {
  const isTouch = useTouch((s) => s.isTouch);
  const open = useSheet((s) => s.open);
  if (!isTouch) return null;
  return (
    <button className="icon-btn" data-testid="menu-open" aria-label="Menú" aria-expanded={open} aria-haspopup="dialog" title="Menú: archivo, edición y herramientas del espacio" onClick={() => useSheet.getState().set(!open)}>
      <Icon name="list" size={22} />
    </button>
  );
}

function fileMenu(a: Actions, workspace: WorkspaceId): MenuDef {
  const e = (label: string, run: () => void, testid?: string) => ({ label, run, testid });
  return {
    id: "archivo", label: "Archivo", icon: "save", items: [
      e("Guardar", a.onSave, "sheet-save"), e("Abrir archivo o imagen…", a.onOpen), e("Ajustes del proyecto…", () => useProjectSettings.getState().set(true), "sheet-settings"),
      e("Historial de versiones…", () => useVersions.getState().show(true), "sheet-versions"),
      e("Comentarios y visto bueno", () => useReview.getState().show(true), "sheet-review"),
      e("Cliente, carpeta y etiquetas…", () => useProjectInfo.getState().show(useApp.getState().doc?.id ?? null), "sheet-info"),
      ...(cloudAvailable() ? [e("Abrir desde la nube…", () => useFile.getState().setDialog("open")), e("Guardar en la nube…", () => useFile.getState().setDialog("save")), e("Importar desde la nube…", () => useFile.getState().setDialog("import"))] : []),
      ...(desktopFiles() ? [e("Guardar como…", () => void fileActions.saveAs())] : []),
      "sep",
      ...exportItems(workspace, a.onExport).map((i) => e(`Exportar · ${i.label}`, i.run, i.testid ?? (i.label.startsWith("PNG") ? "sheet-export-png" : undefined))),
      "sep", e("Imagen con IA…", () => useAi.getState().openDialog(), "sheet-ai"), e("Escuela", () => useSchool.getState().openCatalog(), "sheet-school"),
      e("Atajos de teclado", () => useShortcuts.getState().show()),
    ],
  };
}

export function MenuSheet(a: Actions) {
  const open = useSheet((s) => s.open);
  const workspace = useApp((s) => s.workspace);
  const isTouch = useTouch((s) => s.isTouch);
  const [sec, setSec] = useState<string | null>("archivo");
  useEffect(() => { if (open) setSec("archivo"); }, [open]);
  useEffect(() => { if (!isTouch && open) useSheet.getState().set(false); }, [isTouch, open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") useSheet.getState().set(false); };
    document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc);
  }, [open]);
  const host = document.querySelector(".app");
  if (!open || !host) return null;
  const menus = [fileMenu(a, workspace), ...modeMenus(workspace)];
  const close = () => useSheet.getState().set(false);
  const row = (it: MenuItemDef, i: number) => it === "sep" ? <div key={"s" + i} className="ms-sep" role="separator" /> : (
    <button key={it.label} role="menuitem" className="ms-item" disabled={it.disabled} data-testid={it.testid} onClick={() => { close(); window.setTimeout(it.run, 0); }}>{it.label}</button>
  );
  return createPortal(
    <>
      <div className="ms-scrim" onPointerDown={close} data-testid="menu-scrim" />
      <aside className="menu-sheet" role="dialog" aria-label="Menú" data-testid="menu-sheet">
        <header><strong>Menú</strong><button className="icon-btn" aria-label="Cerrar menú" onClick={close}><Icon name="x" size={20} /></button></header>
        <div className="ms-body">
          {menus.map((m) => (
            <section key={m.id} className="ms-sec" data-open={sec === m.id}>
              <button className="ms-head" aria-expanded={sec === m.id} data-testid={`sheet-${m.id}`} onClick={() => setSec(sec === m.id ? null : m.id)}>
                <Icon name={m.icon} size={20} /> <span>{m.label}</span><span className="ms-caret"><Icon name="chevron" size={16} /></span>
              </button>
              {sec === m.id && <div className="ms-items" role="menu">{m.items.map(row)}</div>}
            </section>
          ))}
        </div>
      </aside>
    </>, host);
}
