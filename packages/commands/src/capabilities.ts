/**
 * Inventario de lo que un agente puede pedir y de lo que sigue siendo solo de la interfaz (ADR 0075). Se le entrega
 * al agente para que sepa qué no existe en vez de intentarlo. Cada espacio que pase a comandos actualiza esta lista.
 */
import { command, type Command } from "./schema";

export const AVAILABLE_COMMANDS = command.options.map((o) => o.shape.type.value) as Command["type"][];

export const UI_ONLY: Record<string, string[]> = {
  video: ["subtítulos automáticos en la copia (se importan desde .srt)", "grabar voz"],
  contenido: ["publicar en redes (se preparan el calendario .ics y el paquete; publica la persona)"],
  proyecto: ["abrir otro archivo del equipo", "compartir, enviar, gastar, cuentas e IA externa o de pago"],
};
