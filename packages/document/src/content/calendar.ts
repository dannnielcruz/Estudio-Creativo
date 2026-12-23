import type { Artboard, StudioDocument, TextLayer } from "../types";
import { contentOf, layersInArtboard } from "./social";
import { captionText, parseHashtags, setCarouselText, visibleLayers } from "./carousel";
import { PLATFORMS, platformLabel, type PlatformId } from "./formats";
import { addProfilePost, updateProfilePost, visiblePosts, type PostKind, type ProfilePost } from "./profile";

/**
 * Calendario de contenido (ADR 0063). No hay un modelo aparte: una publicación del calendario es la misma
 * `ProfilePost` de la cuadrícula, con fecha y red. Aquí solo hay lecturas, avisos y archivos de calendario.
 */

const oneLine = (s: string, max = 60) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
};

/** El texto más grande de la mesa: el título que la identifica a simple vista. */
export function headline(doc: StudioDocument, ab: Artboard): string {
  const texts = visibleLayers(doc, ab).filter((l): l is TextLayer => l.kind === "text" && !!l.text.trim());
  texts.sort((a, b) => b.fontSize - a.fontSize);
  return texts.length ? oneLine(texts[0].text, 40) : "";
}

/** Las imágenes importadas sin texto se distinguen por su lugar en la cuadrícula. */
function importedName(doc: StudioDocument, p: { id?: string; kind: PostKind }): string {
  const n = visiblePosts(doc).findIndex((x) => x.id === p.id) + 1;
  return (p.kind === "reel" ? "Portada de reel" : "Imagen") + (n ? ` ${n}` : " importada");
}

export function postTitle(doc: StudioDocument, p: Pick<ProfilePost, "kind" | "assetId" | "artboardId" | "carouselId" | "caption"> & { id?: string }): string {
  const car = p.carouselId ? contentOf(doc).carousels.find((c) => c.id === p.carouselId) : undefined;
  const id = p.artboardId ?? car?.slideIds[0];
  const ab = doc.artboards.find((a) => a.id === id);
  const title = ab ? headline(doc, ab) : "";
  if (title) return title;
  const caption = oneLine((car ? car.caption : p.caption) ?? "", 40);
  return caption || (car ? `${car.name} · ${car.slideIds.length} láminas` : ab?.name) || importedName(doc, p);
}

/** Texto y etiquetas de la publicación: en un carrusel viven en el carrusel (una sola copia). */
export function postText(doc: StudioDocument, p: ProfilePost): { caption: string; hashtags: string } {
  const src = p.carouselId ? contentOf(doc).carousels.find((c) => c.id === p.carouselId) : p;
  return { caption: src?.caption ?? "", hashtags: src?.hashtags ?? "" };
}
export function setPostText(doc: StudioDocument, id: string, patch: { caption?: string; hashtags?: string }): StudioDocument {
  const p = visiblePosts(doc).find((x) => x.id === id);
  if (!p) return doc;
  return p.carouselId ? setCarouselText(doc, p.carouselId, patch) : updateProfilePost(doc, id, patch);
}

/** El .txt que se pega en la red. */
export function postCaptionFile(doc: StudioDocument, p: ProfilePost): string {
  const car = p.carouselId ? contentOf(doc).carousels.find((c) => c.id === p.carouselId) : undefined;
  if (car) return captionText(car);
  const parts = [p.caption?.trim() ?? "", parseHashtags(p.hashtags ?? "").join(" ")].filter(Boolean);
  return parts.length ? parts.join("\n\n") + "\n" : "";
}

export interface Draft { key: string; label: string; kind: PostKind; source: Pick<ProfilePost, "carouselId" | "artboardId">; postId?: string }

/** Lo diseñado en «Crear» (carruseles y mesas sueltas con contenido), con la publicación que ya lo usa. */
export function projectDrafts(doc: StudioDocument): Draft[] {
  const content = contentOf(doc);
  const taken = new Set([...content.carousels.flatMap((c) => c.slideIds), ...content.carousels.map((c) => c.masterId)]);
  const posts = visiblePosts(doc);
  const draft = (key: string, kind: PostKind, source: Draft["source"]): Draft => ({
    key, kind, source, label: postTitle(doc, { kind, ...source }),
    postId: posts.find((p) => (source.carouselId ? p.carouselId === source.carouselId : p.artboardId === source.artboardId))?.id,
  });
  return [
    ...content.carousels.map((c) => draft(c.id, "carrusel", { carouselId: c.id })),
    ...doc.artboards.filter((a) => !taken.has(a.id) && layersInArtboard(doc, a).length > 0)
      .map((a) => draft(a.id, a.height / a.width > 1.6 ? "reel" : "foto", { artboardId: a.id })),
  ];
}

/** Red sugerida al programar: la del carrusel, o la primera de la lista. */
export function defaultNetwork(doc: StudioDocument, p: Pick<ProfilePost, "carouselId" | "kind">): PlatformId {
  const car = contentOf(doc).carousels.find((c) => c.id === p.carouselId);
  const prefix = car?.formatId.split("-")[0];
  if (prefix === "li") return "linkedin";
  if (prefix === "tt") return "tiktok";
  if (prefix === "fb") return "facebook";
  return PLATFORMS[0].id;
}

/** Pone fecha a una publicación, completando red, estado y aviso la primera vez. */
export function schedulePost(doc: StudioDocument, id: string, at: string): StudioDocument {
  const p = visiblePosts(doc).find((x) => x.id === id);
  if (!p) return doc;
  return updateProfilePost(doc, id, {
    at,
    network: p.network ?? defaultNetwork(doc, p),
    status: !p.status || (p.status === "borrador" && !p.at) ? "programada" : p.status,
    remind: p.at ? p.remind : 0,
  });
}

/** Programa un borrador: usa la publicación que ya lo representa o crea una en la cuadrícula. */
export function scheduleDraft(doc: StudioDocument, draft: Draft, at: string): { doc: StudioDocument; id: string } {
  if (draft.postId) return { doc: schedulePost(doc, draft.postId, at), id: draft.postId };
  const added = addProfilePost(doc, { kind: draft.kind, ...draft.source });
  return { doc: schedulePost(added.doc, added.id, at), id: added.id };
}

export const unschedulePost = (doc: StudioDocument, id: string) => updateProfilePost(doc, id, { at: undefined, remind: undefined });

export const scheduledPosts = (doc: StudioDocument) => visiblePosts(doc).filter((p) => p.at).sort((a, b) => a.at!.localeCompare(b.at!));

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const atDate = (at: string) => { const [d, t] = at.split("T"); const [y, m, day] = d.split("-").map(Number); const [h, min] = t.split(":").map(Number); return new Date(y, m - 1, day, h, min); };

/** Seis semanas (lunes a domingo) que cubren el mes "AAAA-MM". */
export function monthGrid(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => dayKey(new Date(y, m - 1, 1 - lead + i)));
}
export const shiftMonth = (month: string, delta: number) => { const [y, m] = month.split("-").map(Number); return dayKey(new Date(y, m - 1 + delta, 1)).slice(0, 7); };

/** Momento del aviso, o null si no tiene. */
export function remindAt(p: ProfilePost): Date | null {
  if (!p.at || p.remind === undefined || p.status === "publicada") return null;
  return new Date(atDate(p.at).getTime() - p.remind * 60000);
}
/** Avisos que ya deben sonar; los de publicaciones con más de un día de atraso solo se marcan como atrasadas. */
export function dueReminders(doc: StudioDocument, now: Date): ProfilePost[] {
  return scheduledPosts(doc).filter((p) => {
    const when = remindAt(p);
    return !!when && when <= now && now.getTime() - atDate(p.at!).getTime() < 86400000;
  });
}
export const isOverdue = (p: ProfilePost, now: Date) => !!p.at && p.status !== "publicada" && atDate(p.at) < now;

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** RFC 5545: líneas de 75 octetos como máximo; la continuación empieza con un espacio. */
function fold(line: string): string {
  const enc = new TextEncoder();
  let out = "", len = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > 75) { out += "\r\n "; len = 1; }
    out += ch; len += n;
  }
  return out;
}
const icsLocal = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

/** Archivo .ics (hora local «flotante») para que el calendario del sistema avise aunque Estudio esté cerrado. */
export function postsToIcs(doc: StudioDocument, posts: ProfilePost[], now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Estudio Creativo//Calendario de contenido//ES", "CALSCALE:GREGORIAN"];
  for (const p of posts) {
    if (!p.at) continue;
    const start = atDate(p.at);
    const title = `Publicar en ${platformLabel(p.network ?? "instagram")}: ${postTitle(doc, p)}`;
    lines.push("BEGIN:VEVENT", `UID:${p.id}@estudio-creativo`, `DTSTAMP:${stamp}`, `DTSTART:${icsLocal(start)}`,
      `DTEND:${icsLocal(new Date(start.getTime() + 15 * 60000))}`, `SUMMARY:${icsText(title)}`);
    const text = postCaptionFile(doc, p).trim();
    if (text) lines.push(`DESCRIPTION:${icsText(text)}`);
    if (p.remind !== undefined) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(title)}`, `TRIGGER:-PT${p.remind}M`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
