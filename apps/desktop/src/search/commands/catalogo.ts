import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { RAW_ACCEPT } from "../../rawExt";
import { useApp } from "../../store";
import { pickFiles } from "../../platform";
import { makeSymbolFromSelection, updateSymbolFromSelection } from "../../vectorActions";
import type { Command } from "../types";

const rev = { space: "revelado" as const, needsDoc: true, group: "Espacio" as const };
const openRaw = async () => { const f = await pickFiles(RAW_ACCEPT, false); if (f[0]) await (useApp.getState().doc && useApp.getState().screen === "editor" ? useApp.getState().importImage(f[0]) : useApp.getState().openFile(f[0])); };

defineCommands(<Command[]>[
  { id: "revelado.abrir-raw", title: "Abrir foto RAW", hint: "CR2, NEF, ARW, DNG, RAF… con balance de blancos", space: "revelado", group: "Archivo" as const, keywords: "raw abrir importar camara cr2 cr3 nef arw dng raf orf rw2 negativo digital camera raw", run: () => void openRaw() },
  { id: "revelado.lente", title: "Corrección de lente", hint: "Distorsión, aberración cromática y viñeteo", ...rev, keywords: "lens correction lente distorsion barril cojin aberracion cromatica fringing viñeteo vignette gran angular perfil optica", run: () => goSpace("revelado") },
  { id: "revelado.catalogo", title: "Catálogo de fotos: valorar, marcar y filtrar", hint: "Estrellas, elegidas, etiquetas y palabras clave", ...rev, keywords: "catalog catalogo rating estrellas valorar flag bandera elegida rechazada etiqueta color keywords palabras clave filtrar biblioteca library ordenar fotos", run: () => goSpace("revelado") },
  { id: "revelado.sincronizar", title: "Sincronizar ajustes en lote", hint: "Copia luz, color o lente a varias fotos", ...rev, keywords: "sync synchronize sincronizar lote batch copiar pegar ajustes varias fotos todas aplicar mismos ajustes preset masivo", run: () => goSpace("revelado") },
  { id: "video.estabilizar", title: "Estabilizar video temblado", hint: "Analiza el clip y compensa el movimiento de la cámara", space: "video", needsDoc: true, group: "Espacio" as const, keywords: "stabilize stabilization estabilizar estabilizacion video temblor tembloroso sacudida camara en mano warp stabilizer gimbal shake", run: () => goSpace("video") },
  { id: "vector.simbolo-crear", title: "Crear símbolo con la selección", hint: "Dibujo reutilizable con instancias", space: "vector", needsDoc: true, group: "Capa" as const, keywords: "symbol simbolo componente instancia master maestro reutilizable logo icono repetir componente", run: () => { goSpace("vector"); makeSymbolFromSelection("Símbolo"); } },
  { id: "vector.simbolo-actualizar", title: "Actualizar símbolo desde la instancia", hint: "Cambia todas las instancias a la vez", space: "vector", needsDoc: true, group: "Capa" as const, keywords: "update symbol actualizar simbolo redefinir instancias sincronizar componente master", run: () => { goSpace("vector"); updateSymbolFromSelection(); } },
]);
