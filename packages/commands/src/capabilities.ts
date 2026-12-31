/**
 * Inventario de lo que un agente puede pedir y de lo que sigue siendo solo de la interfaz (ADR 0075). Se le entrega
 * al agente para que sepa qué no existe en vez de intentarlo. Cada espacio que pase a comandos actualiza esta lista.
 */
import { command, type Command } from "./schema";

export const AVAILABLE_COMMANDS = command.options.map((o) => o.shape.type.value) as Command["type"][];

export const UI_ONLY: Record<string, string[]> = {
  capas: [
    "crear imágenes, formas o trazados",
    "borrar, duplicar, combinar, agrupar o bloquear capas",
    "editar un texto que ya existe (contenido, fuente, tamaño o color)",
    "máscaras, estilos, ajustes y filtros",
  ],
  foto: ["selecciones, recorte, retoque, transformación y pintura"],
  dibujo: ["pinceles y trazos"],
  vector: ["nodos, rellenos, degradados y operaciones entre formas"],
  revelado: ["todos los ajustes de revelado"],
  video: ["clips, pistas, audio y subtítulos"],
  motion: ["composiciones y animaciones"],
  ui: ["componentes, páginas y prototipos"],
  contenido: ["carruseles, calendario y publicación"],
  marca: ["kit de marca"],
  comentarios: ["resolver, borrar y dar el visto bueno"],
  proyecto: ["crear, abrir, guardar, exportar, compartir y ajustes del lienzo"],
};
