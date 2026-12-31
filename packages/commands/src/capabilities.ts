/**
 * Inventario de lo que un agente puede pedir y de lo que sigue siendo solo de la interfaz (ADR 0075). Se le entrega
 * al agente para que sepa qué no existe en vez de intentarlo. Cada espacio que pase a comandos actualiza esta lista.
 */
import { command, type Command } from "./schema";

export const AVAILABLE_COMMANDS = command.options.map((o) => o.shape.type.value) as Command["type"][];

export const UI_ONLY: Record<string, string[]> = {
  foto: ["sello de motivos, pincel de historia y rellenar con motivo"],
  vector: ["constructor de formas y pintura interactiva"],
  video: ["subtítulos automáticos en la copia (se importan desde .srt)", "grabar voz"],
  contenido: ["publicar, archivos de calendario (.ics), recordatorios y paquetes de publicación"],
  comentarios: ["resolver, borrar y dar el visto bueno"],
  proyecto: ["abrir otro archivo del equipo", "compartir, enviar, gastar, cuentas e IA externa o de pago"],
};
