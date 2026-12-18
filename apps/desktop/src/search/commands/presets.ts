import { PRESET_GROUPS } from "@estudio/document";
import { useApp } from "../../store";
import { defineCommands } from "../registry";

/** Un comando por tamaño predefinido: "post de instagram", "a4", "miniatura youtube"… Abre un proyecto nuevo en el espacio que le corresponde. */
defineCommands(PRESET_GROUPS.flatMap((g) => g.presets.map((p) => {
  const space = g.id === "social" ? "contenido" : g.id === "web" ? "ui" : g.id === "app" ? "ui" : g.id === "video" ? "video" : "foto";
  return {
    id: `nuevo.${p.id}`, title: `Nuevo: ${p.name}`, hint: `${p.width}×${p.height} px${p.note ? " · " + p.note : ""}`, group: "Nuevo proyecto" as const,
    keywords: `nuevo proyecto crear lienzo tamano size ${g.label} ${p.note ?? ""} ${p.width}x${p.height}`,
    run: () => useApp.getState().newProject({ name: p.name, width: p.width, height: p.height, background: "#ffffff" }, space),
  };
})));
