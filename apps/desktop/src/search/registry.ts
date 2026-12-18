import type { Command } from "./types";

const fixed = new Map<string, Command>();
const providers: (() => Command[])[] = [];

/** Registra comandos fijos. Llamar desde cualquier módulo (ver `commands/`): el id debe ser único. */
export function defineCommands(cmds: Command[]): void {
  for (const c of cmds) {
    if (fixed.has(c.id)) throw new Error(`Comando duplicado: ${c.id}`);
    fixed.set(c.id, c);
  }
}

/** Registra un proveedor de comandos dinámicos (capas del proyecto, recientes…). Se consulta en cada búsqueda. */
export function defineProvider(p: () => Command[]): void { providers.push(p); }

export const allCommands = (): Command[] => {
  const out = [...fixed.values()];
  for (const p of providers) out.push(...p());
  return out.filter((c) => !c.when || c.when());
};
