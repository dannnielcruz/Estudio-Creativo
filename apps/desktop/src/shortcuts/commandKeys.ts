import { noteRun } from "../search/macros";
import { create } from "zustand";
import { allCommands } from "../search/registry";
import { SHORTCUTS } from "./defs";
import { matches } from "./keys";

/** Atajos propios para cualquier comando del buscador (se guardan en este equipo): id del comando → combinación ("mod+alt+l"). */
const STORE_KEY = "estudio.cmdkeys.v1";
type Map_ = Record<string, string>;
const load = (): Map_ => { try { const o = JSON.parse(localStorage.getItem(STORE_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
const save = (o: Map_) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch { /* sin almacenamiento */ } };

const CODE_SYMBOL: Record<string, string> = { BracketLeft: "[", BracketRight: "]", Slash: "/", Backslash: "\\", Period: ".", Comma: ",", Semicolon: ";", Quote: "'", Equal: "=", Minus: "-" };
const NAMED_OUT: Record<string, string> = { " ": "space", Escape: "esc", Delete: "del", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Enter: "enter", Tab: "tab", Home: "home", End: "end", Backspace: "backspace" };

/** Combinación (formato de `keys.ts`) de un evento de teclado, o null si solo se pulsó un modificador. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock"].includes(e.key)) return null;
  let key: string;
  if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (CODE_SYMBOL[e.code]) key = CODE_SYMBOL[e.code];
  else if (/^F\d{1,2}$/.test(e.key)) key = e.key.toLowerCase();
  else if (NAMED_OUT[e.key]) key = NAMED_OUT[e.key];
  else if (e.key.length === 1) key = e.key.toLowerCase();
  else return null;
  const mods = [(e.metaKey || e.ctrlKey) && "mod", e.shiftKey && "shift", e.altKey && "alt"].filter(Boolean) as string[];
  return [...mods, key].join("+");
}

/** Una combinación sin modificador solo vale para teclas F1–F12 (una letra sola escribiría en los campos de texto y choca con las herramientas). */
export const isAssignable = (combo: string) => combo.includes("+") || /^f\d{1,2}$/.test(combo);

/** Comando integrado (no personalizado) que ya usa esa combinación en ese modo, si lo hay. */
export function builtinUse(combo: string, space?: string): string | null {
  for (const s of SHORTCUTS) {
    if (space && s.ws !== "global" && s.ws !== space) continue;
    for (const k of s.keys.split(" / ")) if (k.toLowerCase() === combo.toLowerCase()) return s.label;
  }
  return null;
}

interface CmdKeyState { map: Map_; set(id: string, combo: string): void; clear(id: string): void; reset(): void }
export const useCommandKeys = create<CmdKeyState>((set, get) => ({
  map: load(),
  set(id, combo) { const m: Map_ = {}; for (const [k, v] of Object.entries(get().map)) if (v !== combo) m[k] = v; m[id] = combo; save(m); set({ map: m }); },
  clear(id) { const { [id]: _d, ...rest } = get().map; save(rest); set({ map: rest }); },
  reset() { save({}); set({ map: {} }); },
}));

/** Ejecuta el comando asignado a la combinación del evento; devuelve true si lo atendió. */
export function runCommandKey(e: KeyboardEvent, inEditor: boolean): boolean {
  const map = useCommandKeys.getState().map; const ids = Object.keys(map); if (!ids.length) return false;
  const id = ids.find((i) => matches(e, map[i])); if (!id) return false;
  const cmd = allCommands().find((c) => c.id === id); if (!cmd) return false;
  if (cmd.needsDoc && !inEditor) return false;
  e.preventDefault(); noteRun(cmd.id); void cmd.run(); return true;
}
