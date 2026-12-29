import { create } from "zustand";
import { useApp } from "../store";
import { allCommands } from "./registry";
import type { Command } from "./types";
import { inSpace } from "../workspaces";

/**
 * Acciones (macros): graban los comandos del buscador y de los atajos propios que ejecutas, y los repiten en orden.
 * No guardan valores de diálogos: cada paso es "ejecutar este comando" (los que abren un diálogo lo abren igual).
 */
export interface Macro { id: string; name: string; steps: string[] }

const KEY = "estudio.macros.v1";
const load = (): Macro[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((m) => m && typeof m.id === "string" && typeof m.name === "string" && Array.isArray(m.steps)) : [];
  } catch { return []; }
};
const save = (m: Macro[]) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* noop */ } };

interface MacroState {
  macros: Macro[];
  recording: boolean;
  steps: string[];
  playing: boolean;
}
export const useMacros = create<MacroState>(() => ({ macros: load(), recording: false, steps: [], playing: false }));

const isMacroCmd = (id: string) => id.startsWith("accion.");
const toast = (t: string, k: "info" | "error" = "info") => useApp.getState().toast(t, k);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lo llaman el buscador y los atajos propios cada vez que ejecutan un comando. */
export function noteRun(id: string) {
  const s = useMacros.getState();
  if (!s.recording || s.playing || isMacroCmd(id)) return;
  useMacros.setState({ steps: [...s.steps, id] });
}

export function startRecording() {
  if (useMacros.getState().recording) return;
  useMacros.setState({ recording: true, steps: [] });
  toast("Grabando acción: ejecuta comandos del buscador (⌘K) y luego «Detener grabación».");
}

export function stopRecording(): Macro | null {
  const s = useMacros.getState();
  if (!s.recording) return null;
  useMacros.setState({ recording: false, steps: [] });
  if (!s.steps.length) { toast("No se grabó ningún paso."); return null; }
  const n = s.macros.length + 1;
  const m: Macro = { id: "m" + Date.now().toString(36), name: `Acción ${n}`, steps: s.steps };
  const macros = [...s.macros, m]; save(macros); useMacros.setState({ macros });
  toast(`«${m.name}» guardada con ${m.steps.length} ${m.steps.length === 1 ? "paso" : "pasos"}. Búscala en el buscador como «Acción: ${m.name}».`);
  return m;
}

export function renameMacro(id: string, name: string) {
  const n = name.trim(); if (!n) return;
  const macros = useMacros.getState().macros.map((m) => (m.id === id ? { ...m, name: n.slice(0, 60) } : m));
  save(macros); useMacros.setState({ macros });
}
export function deleteMacro(id: string) {
  const macros = useMacros.getState().macros.filter((m) => m.id !== id);
  save(macros); useMacros.setState({ macros });
}

/** Repite una acción paso a paso. Se detiene si un comando ya no existe o no se puede ejecutar. */
export async function playMacro(id: string): Promise<boolean> {
  const st = useMacros.getState(); const m = st.macros.find((x) => x.id === id);
  if (!m || st.playing || st.recording) return false;
  useMacros.setState({ playing: true });
  try {
    for (let i = 0; i < m.steps.length; i++) {
      const c = allCommands().find((x) => x.id === m.steps[i]);
      const s = useApp.getState();
      if (!c) { toast(`La acción se detuvo en el paso ${i + 1}: el comando ya no existe.`, "error"); return false; }
      if (c.needsDoc && !(s.screen === "editor" && s.doc)) { toast(`La acción se detuvo en el paso ${i + 1}: abre un proyecto primero.`, "error"); return false; }
      if (c.needsDoc && c.space && !inSpace(s.workspace, c.space)) s.switchWorkspace(c.space);
      await Promise.resolve(c.run());
      await sleep(40);
    }
    toast(`«${m.name}» terminada (${m.steps.length} pasos).`);
    return true;
  } catch (e) {
    toast((e as Error).message || "La acción falló.", "error");
    return false;
  } finally { useMacros.setState({ playing: false }); }
}

/** Comandos del buscador para las acciones guardadas. */
export function macroCommands(): Command[] {
  const { macros, recording } = useMacros.getState();
  if (recording) return [];
  return macros.flatMap((m): Command[] => [
    { id: `accion.${m.id}`, title: `Acción: ${m.name}`, hint: `Repite ${m.steps.length} pasos grabados`, group: "Edición", keywords: "accion macro automatizar repetir secuencia", icon: "play", needsDoc: true, run: () => playMacro(m.id) },
    { id: `accion.borrar.${m.id}`, title: `Eliminar acción: ${m.name}`, group: "Edición", keywords: "borrar quitar accion macro", icon: "trash", run: () => { deleteMacro(m.id); toast(`«${m.name}» eliminada.`); } },
  ]);
}
