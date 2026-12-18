import type { MediaItem } from "../video";

export interface CandidateFile { name: string; size: number }
export interface RelinkResult<F extends CandidateFile> { matched: Map<string, F>; unmatched: string[] }

const base = (n: string) => n.split(/[\\/]/).pop()!.toLowerCase();

/**
 * Reconexión en lote: empareja medios faltantes con archivos elegidos (varios archivos o una carpeta).
 * Prefiere nombre + tamaño idénticos; si no, solo el nombre. Cada archivo se usa una sola vez.
 */
export function matchMediaFiles<F extends CandidateFile>(missing: MediaItem[], files: F[]): RelinkResult<F> {
  const pool = [...files];
  const matched = new Map<string, F>();
  const take = (item: MediaItem, pred: (f: F) => boolean) => {
    const i = pool.findIndex(pred);
    if (i < 0) return false;
    matched.set(item.id, pool.splice(i, 1)[0]); return true;
  };
  const rest = missing.filter((m) => !take(m, (f) => base(f.name) === base(m.name) && f.size === m.size));
  const unmatched = rest.filter((m) => !take(m, (f) => base(f.name) === base(m.name))).map((m) => m.id);
  return { matched, unmatched };
}
