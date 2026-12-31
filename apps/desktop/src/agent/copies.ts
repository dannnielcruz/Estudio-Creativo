/**
 * Regla de la copia (ADR 0080): un agente nunca trabaja sobre el proyecto de la persona. Al darle permiso, la app
 * crea una copia con otro id, la abre y el permiso queda atado a ella. La lista de copias es de este equipo: nada
 * escrito en un proyecto puede añadirse a ella.
 */
import { uid, type StudioDocument } from "@estudio/document";

const KEY = "estudio.agentes.copias";
const REMEMBERED = 500;

const list = (): string[] => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export const isAgentCopy = (id: string): boolean => list().includes(id);

/** Sin vínculos a archivos de fuera: la copia se queda con las imágenes incrustadas y no vuelve a leerlos. */
export const unlinked = (doc: StudioDocument): StudioDocument => ({
  ...doc,
  layers: doc.layers.map((l) => {
    if (l.kind !== "raster" || !l.link) return l;
    const { link: _link, ...rest } = l;
    return rest;
  }),
});

const two = (n: number) => String(n).padStart(2, "0");

/** La copia sobre la que trabajará `agent`, con un nombre que se reconoce entre los recientes. */
/** También cuenta como copia un proyecto que el propio agente creó: no hay original que proteger. */
export function rememberAgentProject(id: string): void {
  localStorage.setItem(KEY, JSON.stringify([...list(), id].slice(-REMEMBERED)));
}

export function agentCopy(doc: StudioDocument, agent: string, now = new Date()): StudioDocument {
  const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  const copy = { ...unlinked(doc), id: uid("doc"), name: `${doc.name.slice(0, 400)} — copia de ${agent} ${when}`, createdAt: now.getTime(), updatedAt: now.getTime() };
  rememberAgentProject(copy.id);
  return copy;
}
