import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { cutSelectedNodes, offsetSelection, outlineStrokeSelection, simplifySelection } from "../../vectorActions";
import { toggleMarker } from "../../video/videoStore";
import { useApp } from "../../store";
import type { Command } from "../types";

const vec = { space: "vector" as const, needsDoc: true, group: "Capa" as const };
const vid = { space: "video" as const, needsDoc: true, group: "Espacio" as const };

defineCommands(<Command[]>[
  { id: "vector.contorno-trazo", title: "Contorno de trazo", hint: "Convierte el trazo en una forma rellena", ...vec, keywords: "outline stroke expand appearance expandir trazo convertir linea en forma", run: outlineStrokeSelection },
  { id: "vector.desplazar", title: "Desplazar trazado", hint: "Copia ensanchada o encogida de la forma", ...vec, keywords: "offset path contorno paralelo agrandar achicar forma inset outset borde", run: () => offsetSelection(8) },
  { id: "vector.simplificar", title: "Simplificar trazado", hint: "Menos nodos, misma forma", ...vec, keywords: "simplify reducir puntos nodos limpiar curva suavizar trazo", run: () => simplifySelection(2) },
  { id: "vector.tijeras", title: "Cortar trazado en los nodos", hint: "Tijeras (Selección directa)", ...vec, keywords: "scissors tijeras cortar path dividir abrir trazado nodo knife", run: cutSelectedNodes },
  { id: "foto.pinceles", title: "Preajustes de pincel y estabilizador", hint: "Aerógrafo, lápiz, tinta, marcador", space: "foto", needsDoc: true, group: "Herramienta", keywords: "brush presets pinceles aerografo airbrush lapiz pencil tinta ink marcador marker estabilizador suavizado stabilizer smoothing lazy mouse presion pressure wacom tableta espaciado", run: () => { const s = useApp.getState(); if (s.workspace !== "foto") s.switchWorkspace("foto"); useApp.getState().setTool("brush"); } },
  { id: "video.marcador", title: "Poner o quitar marcador", hint: "En el cabezal de la línea de tiempo", ...vid, shortcut: "M", keywords: "marker marcador bandera senalar punto cabezal capitulo beat sincronizar musica", run: () => { goSpace("video"); toggleMarker(); } },
  { id: "video.ecualizador", title: "Ecualizador y balance del audio del clip", hint: "Graves, medios, agudos y balance", ...vid, keywords: "equalizer eq audio graves bajos agudos medios tone pan balance estereo izquierda derecha sonido voz mejorar sonido volumen mezcla de audio", run: () => goSpace("video") },
  { id: "video.mezcla", title: "Modo de mezcla del clip", hint: "Multiplicar, trama, superponer…", ...vid, keywords: "blend mode multiply screen overlay mezcla capas superponer multiplicar transparencia doble exposicion", run: () => goSpace("video") },
  { id: "video.recorte-bordes", title: "Recortar bordes del clip", hint: "Quita franjas por lado", ...vid, keywords: "crop clip recortar bordes barras negras letterbox encuadre", run: () => goSpace("video") },
  { id: "video.croma", title: "Croma (pantalla verde)", hint: "Quita un color de fondo del clip", ...vid, keywords: "chroma key green screen pantalla verde fondo azul keying quitar fondo video ultra key", run: () => goSpace("video") },
  { id: "motion.recortar-trazo", title: "Recortar trazo y oscilación", hint: "Trim paths y wiggle en Motion", space: "motion", group: "Espacio", keywords: "trim paths dibujar linea animada trazo que se dibuja wiggle temblor vibrar aleatorio", run: () => goSpace("motion") },
  { id: "revelado.ajustes-locales", title: "Ajustes locales (degradado, radial, pincel)", hint: "Corrige solo una zona de la foto", space: "revelado", group: "Espacio", keywords: "local adjustments graduated filter radial filter adjustment brush degradado graduado filtro radial pincel de ajuste oscurecer cielo aclarar cara solo una parte retoque selectivo dodge burn", run: () => goSpace("revelado") },
  { id: "revelado.local", title: "Neblina, textura, grano y ruido", hint: "Controles de Revelado", space: "revelado", group: "Espacio", keywords: "dehaze neblina bruma niebla texture textura grain grano noise reduction reducir ruido graduacion de color split toning sombras luces", run: () => goSpace("revelado") },
  { id: "vista.reglas-vector", title: "Mostrar u ocultar reglas y guías", hint: "Arrastra desde una regla para crear una guía; las formas se pegan a ella", space: "vector", needsDoc: true, group: "Vista", shortcut: "Ctrl/⌘ R", keywords: "rulers guides reglas guias imán snap alinear lineas de guia medir cuadricula smart guides", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers) },
  { id: "vista.reglas-ui", title: "Mostrar u ocultar reglas y guías", hint: "Arrastra desde una regla para crear una guía; las formas se pegan a ella", space: "ui", needsDoc: true, group: "Vista", shortcut: "Ctrl/⌘ R", keywords: "rulers guides reglas guias imán snap alinear lineas de guia medir cuadricula smart guides", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers) },
  { id: "vista.reglas-motion", title: "Mostrar u ocultar reglas y guías", hint: "Arrastra desde una regla para crear una guía; las formas se pegan a ella", space: "motion", needsDoc: true, group: "Vista", shortcut: "Ctrl/⌘ R", keywords: "rulers guides reglas guias imán snap alinear lineas de guia medir cuadricula smart guides", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers) },
]);
