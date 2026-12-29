/** Filas de la lista de atajos para las órdenes universales (ADR 0069): la misma tecla hace lo mismo en cada modo. */
import { isRaster, type WorkspaceId } from "../workspaces";
import type { Shortcut } from "./defs";
import { run, type Commands } from "../commands/universal";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { useTransform } from "../transformOps";

const app = () => useApp.getState();
/** Con la Transformación libre abierta, o con la pluma a medias, las teclas son suyas. */
const free = () => !useTransform.getState().active && !(app().workspace === "vector" && useVector.getState().draft);
/** Si hay texto marcado en un panel (p. ej. el código de Inspeccionar), ⌘C copia ese texto. */
const noText = () => free() && !window.getSelection?.()?.toString();
/** En Foto las flechas y las cifras son para Mover: con otra herramienta no se tocan. */
const moving = () => free() && (!isRaster(app().workspace) || app().wsUi[app().workspace].tool === "move");

const OBJECTS: WorkspaceId[] = ["foto", "vector", "ui"];

export function universalShortcuts(): Shortcut[] {
  const rows: Shortcut[] = [];
  const add = (modes: WorkspaceId[], group: string, label: string, keys: string, fn: (combo: string) => void, when: () => boolean = free) => {
    for (const ws of modes) rows.push({ ws, group, label, keys, run: fn, when });
  };
  const call = <K extends keyof Commands>(name: K, ...args: Parameters<NonNullable<Commands[K]>>) => () => run(name, ...args);

  add(["foto"], "Selección", "Seleccionar todo el lienzo", "mod+a", call("selectAll"));
  add(["vector", "ui", "video"], "Selección", "Seleccionar todo", "mod+a", call("selectAll"));
  add(OBJECTS, "Selección", "Seleccionar todas las capas u objetos", "mod+alt+a", call("selectAllLayers"));
  add(["foto", "vector"], "Selección", "Deseleccionar", "mod+shift+a / mod+d", call("deselect"));
  add(["ui", "video", "motion"], "Selección", "Deseleccionar", "mod+shift+a", call("deselect"));

  add(OBJECTS, "Edición", "Copiar", "mod+c", call("copy"), noText);
  add(OBJECTS, "Edición", "Cortar", "mod+x", call("cut"), noText);
  add(["video"], "Edición", "Copiar clips", "mod+c", call("copy"), noText);
  add(["video"], "Edición", "Cortar clips", "mod+x", call("cut"), noText);
  add(["motion"], "Edición", "Copiar fotogramas clave elegidos o la capa animada", "mod+c", call("copy"), noText);
  add(["motion"], "Edición", "Cortar fotogramas clave o la capa", "mod+x", call("cut"), noText);
  // En Foto ⌘V llega como evento "paste" del navegador (para recibir también imágenes del sistema).
  rows.push({ ws: "foto", group: "Edición", label: "Pegar", keys: "mod+v" });
  add(["vector", "ui", "video", "motion"], "Edición", "Pegar (en Video y Motion, en el cabezal)", "mod+v", call("paste"));
  add([...OBJECTS, "motion", "revelado"], "Edición", "Duplicar", "mod+j", call("duplicate"));
  add(["video"], "Edición", "Duplicar (como en los demás modos)", "mod+j", call("duplicate"));
  add(["ui"], "Edición", "Duplicar (como en Figma)", "mod+d", call("duplicate"));
  add(OBJECTS, "Edición", "Borrar (en Foto, con píxeles seleccionados, borra los píxeles)", "del / backspace", call("remove"));

  add(["motion"], "Edición", "Borrar fotogramas clave elegidos o la capa", "del / backspace", call("remove"));

  // Una fila por familia: la combinación pulsada dice qué hacer.
  add(OBJECTS, "Capas y objetos", "Agrupar / desagrupar", "mod+g / mod+shift+g", (k) => run(k.includes("shift") ? "ungroup" : "group"));
  add(OBJECTS, "Capas y objetos", "Bloquear o desbloquear", "mod+shift+l", call("lock"));
  add(OBJECTS, "Capas y objetos", "Ocultar o mostrar", "mod+shift+h", call("hide"));
  add(OBJECTS, "Capas y objetos", "Opacidad del 10 % al 100 % (en Foto, con Mover)", "1 / 2 / 3 / 4 / 5 / 6 / 7 / 8 / 9 / 0", (k) => run("opacity", k === "0" ? 1 : +k / 10), moving);

  add(OBJECTS, "Orden", "Subir / bajar un nivel", "mod+] / mod+[", (k) => run("order", k.endsWith("]") ? 1 : -1));
  add(OBJECTS, "Orden", "Traer al frente / enviar al fondo", "mod+shift+] / mod+shift+[", (k) => run("order", k.endsWith("]") ? "top" : "bottom"));

  const arrows: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const nudge = (step: number) => (k: string) => {
    const [dx, dy] = arrows[k.split("+").pop()!];
    run("nudge", dx * step, dy * step);
  };
  add(OBJECTS, "Mover", "Mover 1 px", "left / right / up / down", nudge(1), moving);
  add(OBJECTS, "Mover", "Mover 10 px", "shift+left / shift+right / shift+up / shift+down", nudge(10), moving);
  return rows;
}
