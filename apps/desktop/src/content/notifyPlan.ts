import { platformLabel, postTitle, remindAt, scheduledPosts, type StudioDocument } from "@estudio/document";

/** Recordatorios que Android debe tener programados, y qué cambiar respecto a lo ya programado. Sin efectos. */
export interface PlannedNotice { id: number; at: number; title: string; body: string }

/** Identificador estable (entero positivo de 31 bits) para una publicación de un proyecto. */
export function noticeId(docId: string, postId: string): number {
  let h = 2166136261;
  for (const c of `${docId}/${postId}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 1) || 1;
}

export function planNotices(doc: StudioDocument, now: Date): PlannedNotice[] {
  return scheduledPosts(doc).flatMap((p) => {
    const when = remindAt(p);
    if (!when || when.getTime() <= now.getTime()) return [];
    return [{ id: noticeId(doc.id, p.id), at: when.getTime(), title: postTitle(doc, p), body: `Publicar en ${platformLabel(p.network ?? "instagram")} a las ${p.at!.slice(11)}` }];
  });
}

const signature = (n: PlannedNotice) => `${n.at}|${n.title}|${n.body}`;

/** `previous`: id → firma de lo que se programó la última vez para este proyecto. */
export function diffNotices(previous: Record<string, string>, wanted: PlannedNotice[]) {
  const next: Record<string, string> = Object.fromEntries(wanted.map((n) => [n.id, signature(n)]));
  return {
    cancel: Object.keys(previous).filter((id) => previous[id] !== next[id]).map(Number),
    add: wanted.filter((n) => previous[n.id] !== signature(n)),
    next,
  };
}
