import { useDraw } from "../draw/drawStore";
import type { WorkspaceId } from "../workspaces";
import { WORKSPACES } from "../workspaces";
import { useApp } from "../store";
import { usePalette } from "../search/paletteStore";
import { usePhotoDialog } from "../photoOps";
import { toggleClip } from "../maskOps";
import { reorderSelection, selectIds } from "../vectorActions";
import { useUi } from "../uiStore";
import { viewCommand } from "../viewBus";
import { useVideo } from "../video/videoStore";
import { useShortcuts } from "./dialogStore";
import { groupSelectedLayers, ungroupSelectedLayers } from "../groupOps";
import { toggleGuidesHidden, toggleGuidesLocked } from "../guideStore";
import { beginTransform } from "../transformOps";
import { useContent } from "../content/contentStore";
import { moveSelectedPost, removeSelectedPost } from "../content/profileActions";
import { unscheduleSelected } from "../content/calendarActions";
import { duplicateCurrentSlide, goToSlide, moveCurrentSlide, openPreview } from "../content/carouselActions";

export interface Shortcut {
  ws: "global" | WorkspaceId;
  group: string;
  label: string;
  /** Combinación (ver keys.ts). Varias se separan con " / ". */
  keys: string;
  /** Con `run` la combinación la atiende el despachador central; sin `run` la atiende el propio espacio (solo se lista). */
  run?: () => void;
  /** Funciona también con el cursor en un campo de texto. */
  inText?: boolean;
}

const app = () => useApp.getState();
/** Los atajos del carrusel solo actúan en la pestaña de redes. */
const inSocial = (fn: () => void) => { const c = useContent.getState(); if (c.view === "crear" && c.tab === "redes") fn(); };
const inProfile = (fn: () => void) => { if (useContent.getState().view === "perfil") fn(); };
const inCalendar = (fn: () => void) => { if (useContent.getState().view === "calendario") fn(); };
// Dibujo llegó después: usa ⌘⌥0 y los demás modos conservan el número que ya tenían.
const modeKey = (id: WorkspaceId) => `mod+alt+${id === "dibujo" ? 0 : WORKSPACES.filter((w) => w.id !== "dibujo").findIndex((w) => w.id === id) + 1}`;
const goTo = (i: number) => { const w = WORKSPACES[i]; const s = app(); if (w && s.screen === "editor" && s.doc) s.switchWorkspace(w.id); };

export const SHORTCUTS: Shortcut[] = [
  // ---- En todos los modos ----
  { ws: "global", group: "Buscar y ayuda", label: "Buscar cualquier función", keys: "mod+k", inText: true },
  { ws: "global", group: "Buscar y ayuda", label: "Buscar cualquier función (como en el navegador)", keys: "mod+f", inText: true, run: () => usePalette.getState().toggle() },
  { ws: "global", group: "Buscar y ayuda", label: "Mostrar esta lista de atajos", keys: "mod+/", inText: true, run: () => useShortcuts.getState().toggle() },
  { ws: "global", group: "Archivo", label: "Nuevo proyecto", keys: "mod+n" },
  { ws: "global", group: "Archivo", label: "Abrir", keys: "mod+o" },
  { ws: "global", group: "Archivo", label: "Guardar", keys: "mod+s" },
  { ws: "global", group: "Archivo", label: "Guardar como…", keys: "mod+shift+s" },
  { ws: "global", group: "Edición", label: "Deshacer", keys: "mod+z" },
  { ws: "global", group: "Edición", label: "Rehacer", keys: "mod+shift+z / mod+y" },
  { ws: "global", group: "Ventana", label: "Mostrar u ocultar el panel derecho", keys: "mod+." },
  { ws: "global", group: "Ventana", label: "Modo enfoque (salir con Esc)", keys: "mod+\\" },
  { ws: "global", group: "Ventana", label: "Imagen con IA", keys: "mod+shift+i" },
  { ws: "global", group: "Al arrastrar (Foto, Vector, UI y Motion)", label: "Mover en línea recta (horizontal, vertical o diagonal de 45°) y crear formas con proporción 1:1", keys: "shift+drag" },
  { ws: "global", group: "Al arrastrar (Foto, Vector, UI y Motion)", label: "Alt/Opción: crear formas desde el centro; arrastrar un objeto lo duplica (Foto, Vector y UI); en la marquesina de Foto, con el arrastre ya iniciado, la abre desde el centro", keys: "alt+drag" },
  { ws: "global", group: "Al arrastrar (Foto, Vector, UI y Motion)", label: "Ctrl/⌘: crear formas desde el centro; soltar una capa con Ctrl/⌘ o Alt en el panel de capas la duplica (Foto, Vector y UI)", keys: "mod+drag" },
  { ws: "global", group: "Vista", label: "Desplazar hacia los lados con la rueda (lienzos y líneas de tiempo)", keys: "alt+wheel / shift+wheel" },
  ...WORKSPACES.map<Shortcut>((w, i) => ({ ws: "global", group: "Cambiar de modo", label: `Ir a ${w.label}`, keys: modeKey(w.id), run: () => goTo(i) })),

  // ---- Foto (Photoshop) ----
  ...([["V", "Mover"], ["M", "Marco"], ["L", "Lazo"], ["W", "Varita mágica"], ["B", "Pincel"], ["E", "Borrador"], ["T", "Texto"], ["U", "Formas"], ["C", "Recortar"], ["Z", "Zoom"], ["H", "Mano"], ["G", "Degradado"], ["K", "Bote de pintura"], ["I", "Cuentagotas"], ["S", "Sello de clonar"], ["R", "Dedo (difuminar)"], ["O", "Esquivar / quemar"], ["J", "Curación puntual"], ["Q", "Pincel corrector"], ["Y", "Ojos rojos"]] as const).map<Shortcut>(([k, l]) => ({ ws: "foto", group: "Herramientas", label: l, keys: k.toLowerCase() })),
  { ws: "foto", group: "Color y pincel", label: "Intercambiar colores de frente y fondo", keys: "x" },
  { ws: "foto", group: "Color y pincel", label: "Pincel más pequeño / más grande", keys: "[ / ]" },
  { ws: "foto", group: "Capas", label: "Duplicar capa", keys: "mod+j" },
  { ws: "foto", group: "Capas", label: "Agrupar capas elegidas (Ctrl/⌘ + clic o Mayús + clic para elegir varias)", keys: "mod+g", run: () => groupSelectedLayers() },
  { ws: "foto", group: "Capas", label: "Desagrupar", keys: "mod+shift+g", run: () => ungroupSelectedLayers() },
  { ws: "foto", group: "Capas", label: "Borrar capa (o el contenido de la selección)", keys: "del" },
  { ws: "foto", group: "Capas", label: "Recortar a la capa inferior / liberar", keys: "mod+alt+g", run: () => { if (app().activeLayerId) toggleClip(); } },
  { ws: "foto", group: "Selección", label: "Seleccionar todo", keys: "mod+a" },
  { ws: "foto", group: "Selección", label: "Deseleccionar", keys: "mod+d" },
  { ws: "foto", group: "Edición", label: "Copiar / cortar / pegar", keys: "mod+c / mod+x / mod+v" },
  { ws: "foto", group: "Capas", label: "Opacidad de la capa activa (con Mover)", keys: "1 … 9 / 0" },
  { ws: "foto", group: "Herramientas", label: "Alternar borrador, borrador de fondo y mágico", keys: "shift+e" },
  { ws: "foto", group: "Imagen", label: "Transformación libre", keys: "mod+t", run: () => { if (app().doc) beginTransform(); } },
  { ws: "foto", group: "Imagen", label: "Tamaño de imagen", keys: "mod+alt+i", run: () => { if (app().doc) usePhotoDialog.getState().open("imageSize"); } },
  { ws: "foto", group: "Imagen", label: "Tamaño de lienzo", keys: "mod+alt+c", run: () => { if (app().doc) usePhotoDialog.getState().open("canvasSize"); } },
  { ws: "foto", group: "Vista", label: "Mostrar u ocultar reglas y guías", keys: "mod+r", run: () => app().setShowRulers(!app().showRulers) },
  { ws: "foto", group: "Vista", label: "Activar o desactivar el imán al borde del lienzo", keys: "mod+shift+;", run: () => app().setSnapEdges(!app().snapEdges) },
  { ws: "vector", group: "Vista", label: "Activar o desactivar el imán al borde de la mesa", keys: "mod+shift+;", run: () => app().setSnapEdges(!app().snapEdges) },
  { ws: "foto", group: "Vista", label: "Entrar o salir del modo de dibujo (Esc también sale)", keys: "shift+d", run: () => { const d = useDraw.getState(); if (d.active) d.exit(); else d.enter(); } },
  { ws: "foto", group: "Vista", label: "Ocultar o mostrar las guías", keys: "mod+;", run: () => toggleGuidesHidden() },
  { ws: "foto", group: "Vista", label: "Bloquear o desbloquear las guías", keys: "mod+alt+;", run: () => toggleGuidesLocked() },
  { ws: "foto", group: "Vista", label: "Mostrar u ocultar la cuadrícula", keys: "mod+'", run: () => app().setGridSize(app().gridSize > 0 ? 0 : 50) },

  ...(["foto", "vector", "revelado", "ui"] as const).flatMap<Shortcut>((ws) => [
    { ws, group: "Vista", label: "Acercar", keys: "mod+=", run: () => viewCommand("in") },
    { ws, group: "Vista", label: "Alejar", keys: "mod+-", run: () => viewCommand("out") },
    ...(ws === "ui" ? [] : [{ ws, group: "Vista", label: "Ajustar a la pantalla", keys: "mod+0", run: () => viewCommand("fit") }]),
    { ws, group: "Vista", label: "Tamaño real (100 %)", keys: "mod+1", run: () => viewCommand("actual") },
  ]),

  // ---- Vector (Illustrator) ----
  ...([["V", "Selección"], ["A", "Selección directa"], ["P", "Pluma"], ["U", "Formas"], ["T", "Texto"], ["O", "Mesa de trabajo"], ["H", "Mano"], ["Z", "Zoom"]] as const).map<Shortcut>(([k, l]) => ({ ws: "vector", group: "Herramientas", label: l, keys: k.toLowerCase() })),
  { ws: "vector", group: "Vista", label: "Mostrar u ocultar reglas y guías", keys: "mod+r", run: () => app().setShowRulers(!app().showRulers) },
  { ws: "vector", group: "Vista", label: "Ocultar o mostrar las guías", keys: "mod+;", run: () => toggleGuidesHidden() },
  { ws: "vector", group: "Vista", label: "Bloquear o desbloquear las guías", keys: "mod+alt+;", run: () => toggleGuidesLocked() },
  { ws: "vector", group: "Herramientas", label: "Constructor de formas (unir o borrar regiones; Alt = borrar)", keys: "shift+m" },
  { ws: "vector", group: "Dibujo", label: "Terminar el trazado de la pluma", keys: "enter" },
  { ws: "vector", group: "Dibujo", label: "Quitar el último punto / cancelar", keys: "backspace / esc" },
  { ws: "vector", group: "Dibujo", label: "Mover la vista", keys: "space" },
  { ws: "vector", group: "Objetos", label: "Agrupar / desagrupar", keys: "mod+g / mod+shift+g" },
  { ws: "vector", group: "Objetos", label: "Duplicar", keys: "mod+j" },
  { ws: "vector", group: "Objetos", label: "Borrar", keys: "del" },
  { ws: "vector", group: "Objetos", label: "Mover 1 px (10 px con Mayús)", keys: "left / right / up / down" },
  { ws: "vector", group: "Orden", label: "Subir un nivel", keys: "mod+]", run: () => reorderSelection(1) },
  { ws: "vector", group: "Orden", label: "Bajar un nivel", keys: "mod+[", run: () => reorderSelection(-1) },
  { ws: "vector", group: "Orden", label: "Traer al frente", keys: "mod+shift+]", run: () => reorderSelection("top") },
  { ws: "vector", group: "Orden", label: "Enviar al fondo", keys: "mod+shift+[", run: () => reorderSelection("bottom") },
  { ws: "vector", group: "Selección", label: "Seleccionar todo", keys: "mod+a" },
  { ws: "vector", group: "Selección", label: "Deseleccionar", keys: "mod+shift+a / mod+d", run: () => selectIds([]) },

  // ---- Revelado (Lightroom) ----
  { ws: "revelado", group: "Comparar", label: "Mantener para ver el antes", keys: "\\" },
  { ws: "revelado", group: "Catálogo", label: "Valorar con estrellas (0 quita)", keys: "1 / 2 / 3 / 4 / 5 / 0" },
  { ws: "revelado", group: "Catálogo", label: "Marcar elegida / rechazada / quitar marca", keys: "p / x / u" },

  // ---- Video (Premiere / Final Cut) ----
  { ws: "video", group: "Reproducción", label: "Reproducir / pausar", keys: "space" },
  { ws: "video", group: "Reproducción", label: "Retroceder (repite para acelerar)", keys: "j" },
  { ws: "video", group: "Reproducción", label: "Pausa", keys: "k" },
  { ws: "video", group: "Reproducción", label: "Avanzar (repite para acelerar)", keys: "l" },
  { ws: "video", group: "Reproducción", label: "Fotograma anterior / siguiente", keys: "left / right" },
  { ws: "video", group: "Reproducción", label: "Un segundo atrás / adelante", keys: "shift+left / shift+right" },
  { ws: "video", group: "Reproducción", label: "Ir al inicio / al final", keys: "home / end" },
  { ws: "video", group: "Edición", label: "Cortar en el cabezal", keys: "s" },
  { ws: "video", group: "Edición", label: "Duplicar clip", keys: "mod+d" },
  { ws: "video", group: "Edición", label: "Congelar el fotograma bajo el cabezal (2 s)", keys: "f" },
  { ws: "video", group: "Edición", label: "Invertir el clip (reproducir al revés)", keys: "r" },
  { ws: "video", group: "Edición", label: "Insertar un medio abriendo hueco: Alt al soltarlo en la línea de tiempo", keys: "alt+drop" },
  { ws: "video", group: "Edición", label: "Borrar clip", keys: "del" },
  { ws: "video", group: "Edición", label: "Borrar y cerrar el hueco", keys: "shift+del" },
  { ws: "video", group: "Edición", label: "Poner o quitar marcador", keys: "m" },
  { ws: "video", group: "Edición", label: "Punch-in (acercamiento rápido) en el cabezal", keys: "p" },
  { ws: "video", group: "Edición", label: "Cortar el video en los golpes de la música", keys: "b" },
  { ws: "video", group: "Herramientas", label: "Cambiar la guía de zonas seguras (reel)", keys: "g" },
  { ws: "video", group: "Herramientas", label: "Selección", keys: "v" },
  { ws: "video", group: "Herramientas", label: "Cuchilla", keys: "c" },
  { ws: "video", group: "Herramientas", label: "Activar o desactivar el imán", keys: "n" },
  { ws: "video", group: "Línea de tiempo", label: "Acercar", keys: "=", run: () => { const v = useVideo.getState(); v.set({ pps: Math.min(400, Math.round(v.pps * 1.25)) }); } },
  { ws: "video", group: "Línea de tiempo", label: "Alejar", keys: "-", run: () => { const v = useVideo.getState(); v.set({ pps: Math.max(10, Math.round(v.pps / 1.25)) }); } },
  { ws: "video", group: "Archivo", label: "Exportar video", keys: "mod+e" },

  // ---- Motion (After Effects) ----
  { ws: "motion", group: "Vista", label: "Mostrar u ocultar reglas y guías", keys: "mod+r", run: () => app().setShowRulers(!app().showRulers) },
  { ws: "motion", group: "Vista", label: "Ocultar o mostrar las guías", keys: "mod+;", run: () => toggleGuidesHidden() },
  { ws: "motion", group: "Vista", label: "Bloquear o desbloquear las guías", keys: "mod+alt+;", run: () => toggleGuidesLocked() },
  { ws: "motion", group: "Reproducción", label: "Reproducir / pausar", keys: "space" },
  { ws: "motion", group: "Reproducción", label: "Fotograma anterior / siguiente", keys: "left / right" },
  { ws: "motion", group: "Reproducción", label: "10 fotogramas atrás / adelante", keys: "shift+left / shift+right" },
  { ws: "motion", group: "Reproducción", label: "Ir al inicio / al final", keys: "home / end" },
  { ws: "motion", group: "Animación", label: "Borrar fotogramas clave seleccionados", keys: "del" },

  // ---- UI / Web (Figma) ----
  ...([["V", "Mover"], ["F", "Marco"], ["R", "Rectángulo"], ["O", "Elipse"], ["T", "Texto"], ["H", "Mano"]] as const).map<Shortcut>(([k, l]) => ({ ws: "ui", group: "Herramientas", label: l, keys: k.toLowerCase() })),
  { ws: "ui", group: "Vista", label: "Mostrar u ocultar reglas y guías", keys: "mod+r", run: () => app().setShowRulers(!app().showRulers) },
  { ws: "ui", group: "Vista", label: "Ocultar o mostrar las guías", keys: "mod+;", run: () => toggleGuidesHidden() },
  { ws: "ui", group: "Vista", label: "Bloquear o desbloquear las guías", keys: "mod+alt+;", run: () => toggleGuidesLocked() },
  { ws: "ui", group: "Objetos", label: "Agrupar / desagrupar", keys: "mod+g / mod+shift+g" },
  { ws: "ui", group: "Objetos", label: "Duplicar", keys: "mod+d" },
  { ws: "ui", group: "Objetos", label: "Borrar", keys: "del" },
  { ws: "ui", group: "Objetos", label: "Auto layout", keys: "shift+a" },
  { ws: "ui", group: "Objetos", label: "Crear componente", keys: "mod+alt+k" },
  { ws: "ui", group: "Objetos", label: "Editar el texto seleccionado", keys: "enter" },
  { ws: "ui", group: "Objetos", label: "Mover 1 px (10 px con Mayús)", keys: "left / right / up / down" },
  { ws: "ui", group: "Orden", label: "Subir / bajar un nivel", keys: "mod+] / mod+[" },
  { ws: "ui", group: "Orden", label: "Traer al frente / enviar al fondo", keys: "mod+shift+] / mod+shift+[" },
  { ws: "ui", group: "Vista", label: "Ajustar a la pantalla", keys: "mod+0 / shift+1", run: () => useUi.getState().fit() },
  { ws: "ui", group: "Vista", label: "Reproducir el prototipo", keys: "mod+enter" },
  { ws: "ui", group: "Selección", label: "Quitar la selección", keys: "esc" },

  // ---- Contenido (carrusel) ----
  { ws: "contenido", group: "Carrusel", label: "Vista previa deslizando", keys: "p", run: () => inSocial(openPreview) },
  { ws: "contenido", group: "Carrusel", label: "Lámina anterior", keys: "left", run: () => inSocial(() => goToSlide(-1)) },
  { ws: "contenido", group: "Carrusel", label: "Lámina siguiente", keys: "right", run: () => inSocial(() => goToSlide(1)) },
  { ws: "contenido", group: "Carrusel", label: "Mover la lámina (o la publicación del perfil) antes", keys: "alt+left", run: () => { inSocial(() => moveCurrentSlide(-1)); inProfile(() => moveSelectedPost(-1)); } },
  { ws: "contenido", group: "Carrusel", label: "Mover la lámina (o la publicación del perfil) después", keys: "alt+right", run: () => { inSocial(() => moveCurrentSlide(1)); inProfile(() => moveSelectedPost(1)); } },
  { ws: "contenido", group: "Carrusel", label: "Duplicar lámina", keys: "mod+j", run: () => inSocial(duplicateCurrentSlide) },
  { ws: "contenido", group: "Perfil", label: "Quitar la publicación elegida (en el calendario, su fecha)", keys: "del", run: () => { inProfile(removeSelectedPost); inCalendar(unscheduleSelected); } },
];

export const SHORTCUT_SCOPES: { id: "global" | WorkspaceId; label: string }[] = [
  { id: "global", label: "Todos los modos" },
  ...WORKSPACES.filter((w) => SHORTCUTS.some((s) => s.ws === w.id)).map((w) => ({ id: w.id, label: w.label })),
];
