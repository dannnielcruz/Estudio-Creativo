/**
 * Trabajos largos en curso (exportar, transcribir, guardar un archivo…). Reiniciar la app los cortaría,
 * así que la actualización los consulta antes de instalar (ver desktopUpdate.ts y androidUpdate.ts).
 */
const running = new Map<symbol, string>();

/** Marca un trabajo como en curso; llamar a lo devuelto cuando termine (también si falla). */
export function beginTask(label: string): () => void {
  const key = Symbol(label);
  running.set(key, label);
  return () => { running.delete(key); };
}

export async function withTask<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const end = beginTask(label);
  try { return await fn(); } finally { end(); }
}

export const trackedTasks = () => [...running.values()];
