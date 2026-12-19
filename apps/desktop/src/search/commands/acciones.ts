import { defineCommands, defineProvider } from "../registry";
import { macroCommands, playMacro, startRecording, stopRecording, useMacros } from "../macros";

defineCommands([
  { id: "accion.grabar", title: "Grabar una acción", hint: "Guarda los comandos que ejecutes para repetirlos con un clic", group: "Edición", keywords: "macro accion grabar automatizar secuencia lote batch actions", icon: "circle", when: () => !useMacros.getState().recording, run: startRecording },
  { id: "accion.detener", title: "Detener grabación de la acción", group: "Edición", keywords: "macro accion detener terminar guardar grabacion", icon: "square", when: () => useMacros.getState().recording, run: () => { stopRecording(); } },
  { id: "accion.repetir", title: "Repetir la última acción grabada", group: "Edición", keywords: "macro accion repetir ultima reproducir", icon: "play", needsDoc: true, when: () => useMacros.getState().macros.length > 0 && !useMacros.getState().recording,
    run: () => { const m = useMacros.getState().macros.at(-1); if (m) return playMacro(m.id); } },
]);
defineProvider(macroCommands);
