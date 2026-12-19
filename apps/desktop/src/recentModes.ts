import type { StudioDocument } from "@estudio/document";
import type { WorkspaceId } from "./workspaces";

/** Modos que un proyecto realmente usa (para el recorrido de los recientes). Foto siempre; el resto según su contenido. */
export function modesUsed(doc: StudioDocument): WorkspaceId[] {
  const d = doc as unknown as {
    layers: { kind: string; adjustments?: Record<string, unknown> }[];
    timeline?: { tracks?: { clips?: unknown[] }[]; comps?: { anims?: Record<string, unknown> }[] };
    ui?: { nodes?: Record<string, unknown> };
    brand?: unknown;
  };
  const out: WorkspaceId[] = ["foto"];
  if (d.layers?.some((l) => l.kind === "path")) out.push("vector");
  if (d.layers?.some((l) => l.kind === "raster" && l.adjustments && Object.keys(l.adjustments).length > 0)) out.push("revelado");
  if (d.timeline?.tracks?.some((t) => (t.clips?.length ?? 0) > 0)) out.push("video");
  if (d.timeline?.comps?.some((c) => Object.keys(c.anims ?? {}).length > 0)) out.push("motion");
  if (d.ui?.nodes && Object.keys(d.ui.nodes).length > 0) out.push("ui");
  if (d.brand) out.push("marca");
  return out;
}
