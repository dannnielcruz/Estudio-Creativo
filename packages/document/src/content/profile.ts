import { uid } from "../ids";
import { addAsset } from "../document";
import type { Asset, StudioDocument } from "../types";
import { contentOf } from "./social";

/**
 * Maqueta de perfil (ADR 0062): datos de la cuenta y la cuadrícula en orden. Cada publicación apunta a una
 * imagen importada (asset del proyecto), a una mesa o a un carrusel; nada se copia ni se conecta a ninguna red.
 */
export type PostKind = "foto" | "carrusel" | "reel";
export interface ProfilePost {
  id: string;
  kind: PostKind;
  assetId?: string;
  artboardId?: string;
  carouselId?: string;
  /** Qué parte se ve al recortar en la cuadrícula: 0 = arriba o izquierda, 1 = abajo o derecha. */
  fx?: number;
  fy?: number;
}
export interface ProfileData { name: string; handle: string; bio: string; avatarAssetId?: string; posts: ProfilePost[] }

export const MAX_POSTS = 200;
export const emptyProfile = (): ProfileData => ({ name: "", handle: "", bio: "", posts: [] });
export const profileOf = (doc: Pick<StudioDocument, "content">): ProfileData => contentOf(doc).profile ?? emptyProfile();

const withProfile = (doc: StudioDocument, fn: (p: ProfileData) => ProfileData): StudioDocument => {
  const content = contentOf(doc);
  return { ...doc, updatedAt: Date.now(), content: { ...content, profile: fn(profileOf(doc)) } };
};

export const setProfileText = (doc: StudioDocument, patch: Partial<Pick<ProfileData, "name" | "handle" | "bio">>) => withProfile(doc, (p) => ({ ...p, ...patch }));
export const setProfileAvatar = (doc: StudioDocument, asset: Asset) => withProfile(addAsset(doc, asset), (p) => ({ ...p, avatarAssetId: asset.id }));

/** Las publicaciones nuevas entran arriba a la izquierda, como en una cuenta real. */
export function addProfilePost(doc: StudioDocument, post: Omit<ProfilePost, "id">): { doc: StudioDocument; id: string } {
  const id = uid("post");
  return { doc: withProfile(doc, (p) => (p.posts.length >= MAX_POSTS ? p : { ...p, posts: [{ ...post, id }, ...p.posts] })), id };
}
export function addImportedPost(doc: StudioDocument, asset: Asset, kind: PostKind = "foto") {
  return addProfilePost(addAsset(doc, asset), { kind, assetId: asset.id });
}
export const updateProfilePost = (doc: StudioDocument, id: string, patch: Partial<Omit<ProfilePost, "id">>) =>
  withProfile(doc, (p) => ({ ...p, posts: p.posts.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
export const removeProfilePost = (doc: StudioDocument, id: string) => withProfile(doc, (p) => ({ ...p, posts: p.posts.filter((x) => x.id !== id) }));
export function moveProfilePost(doc: StudioDocument, id: string, to: number): StudioDocument {
  const list = profileOf(doc).posts; const from = list.findIndex((x) => x.id === id);
  const t = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from === t) return doc;
  const posts = list.slice(); const [post] = posts.splice(from, 1); posts.splice(t, 0, post);
  return withProfile(doc, (p) => ({ ...p, posts }));
}

/** Publicaciones que todavía tienen de dónde dibujarse (una mesa o un carrusel borrados desaparecen de la cuadrícula). */
export function visiblePosts(doc: StudioDocument): ProfilePost[] {
  const boards = new Set(doc.artboards.map((a) => a.id)); const cars = new Set(contentOf(doc).carousels.map((c) => c.id));
  return profileOf(doc).posts.filter((p) => (p.assetId ? !!doc.assets[p.assetId] : p.artboardId ? boards.has(p.artboardId) : !!p.carouselId && cars.has(p.carouselId)));
}

/** Valida lo que vino del archivo. */
export function normalizeProfile(raw: any, refs: { assets: Record<string, unknown>; artboards: Set<string> }): ProfileData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const unit = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : undefined);
  const has = (id: unknown): id is string => typeof id === "string" && Object.prototype.hasOwnProperty.call(refs.assets, id);
  const posts: ProfilePost[] = [];
  for (const p of (Array.isArray(raw.posts) ? raw.posts : []).slice(0, MAX_POSTS)) {
    if (!p || typeof p !== "object") continue;
    const source = has(p.assetId) ? { assetId: p.assetId } : typeof p.artboardId === "string" && refs.artboards.has(p.artboardId) ? { artboardId: p.artboardId }
      : typeof p.carouselId === "string" ? { carouselId: p.carouselId.slice(0, 100) } : null;
    if (!source) continue;
    const post: ProfilePost = { id: text(p.id, 100) || uid("post"), kind: p.kind === "reel" || p.kind === "carrusel" ? p.kind : "foto", ...source };
    const fx = unit(p.fx), fy = unit(p.fy);
    if (fx !== undefined) post.fx = fx;
    if (fy !== undefined) post.fy = fy;
    posts.push(post);
  }
  const out: ProfileData = { name: text(raw.name, 100), handle: text(raw.handle, 60), bio: text(raw.bio, 600), posts };
  if (has(raw.avatarAssetId)) out.avatarAssetId = raw.avatarAssetId;
  return out;
}
