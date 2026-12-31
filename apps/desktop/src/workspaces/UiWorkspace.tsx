import type { UiTool } from "../uiStore";
import { toolForKey } from "../shortcuts/toolKeys";
import { useEffect } from "react";
import { parseRid } from "@estudio/document";
import { useApp } from "../store";
import { useUi } from "../uiStore";
import { UiToolbar } from "../components/ui/UiToolbar";
import { UiOptions } from "../components/ui/UiOptions";
import { UiLeft } from "../components/ui/UiLeft";
import { UiCanvas } from "../components/ui/UiCanvas";
import { UiDesignPanel } from "../components/ui/UiDesign";
import { UiProtoPanel } from "../components/ui/UiProto";
import { UiInspectPanel } from "../components/ui/UiInspect";
import { UiPlayer } from "../components/ui/UiPlayer";
import { createComponentFromSelection, ensureUi, getUi, patchSelection, toggleAutoLayout } from "../uiActions";
import { BoardView } from "../board/BoardView";
import { typing } from "../shortcuts/keys";

export function UiWorkspace() {
  const doc = useApp((s) => s.doc); const mode = useUi((s) => s.mode); const playing = useUi((s) => s.playing);
  const pageId = useUi((s) => s.pageId);

  useEffect(() => { ensureUi(); }, [doc?.id]);
  // página activa válida
  useEffect(() => {
    const ui = doc?.ui; if (!ui) return;
    if (!pageId || !ui.pages.some((p) => p.id === pageId)) useUi.getState().setPage(ui.pages[0].id);
  }, [doc?.ui, pageId]);
  // limpiar selección de nodos que ya no existen
  useEffect(() => {
    const ui = doc?.ui; if (!ui) return; const s = useUi.getState().sel;
    const ok = s.filter((id) => { const p = parseRid(ui, id); return p && (p.kind === "node" || !!ui.nodes[p.instId]); });
    if (ok.length !== s.length) useUi.getState().setSel(ok);
  }, [doc?.ui]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (typing(t, e)) return;
      const u = useUi.getState(); if (u.playing || u.editing || u.mode === "board") return;
      const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
      if (mod && e.altKey && k === "k") { e.preventDefault(); createComponentFromSelection(); return; }
      if (mod && k === "0") { e.preventDefault(); u.fit(); return; }
      if (mod && k === "enter") { e.preventDefault(); u.setPlaying(true); return; }
      if (mod) return;
      if (e.shiftKey && k === "a") { e.preventDefault(); toggleAutoLayout(); return; }
      if (e.shiftKey && k === "l") { e.preventDefault(); if (u.mode === "design") u.setTool("arrow"); return; }
      if (e.key === "Escape") { u.setSel([]); u.setTool("move"); return; }
      if (e.key === "Enter" && u.sel[0]) { const ui = getUi(); const p = ui && parseRid(ui, u.sel[0]); const n = p?.kind === "node" ? ui?.nodes[p.id] : null; if (n?.type === "text") { e.preventDefault(); u.setEditing(u.sel[0]); } return; }
      const tool = toolForKey("ui", k) as UiTool | null;
      if (tool && u.mode === "design") u.setTool(tool); else if (tool === "move" || tool === "hand") u.setTool(tool);
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  void patchSelection;
  if (!doc?.ui || !pageId) return <div className="ws ws-ui"><div className="ui-loading">Preparando el espacio UI / Web…</div></div>;
  return (
    <div className="ws ws-ui">
      <UiOptions />
      {mode === "board" ? <div className="ws-body" data-testid="board"><BoardView /></div> : <div className="ws-body">
        <UiToolbar />
        <UiLeft />
        <UiCanvas />
        {mode === "design" && <div className="ui-right"><UiDesignPanel /></div>}
        {mode === "prototype" && <div className="ui-right"><UiProtoPanel /></div>}
        {mode === "inspect" && <div className="ui-right"><UiInspectPanel /></div>}
      </div>}
      {playing && <UiPlayer />}
    </div>
  );
}
