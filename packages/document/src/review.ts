/**
 * Comentarios, visto bueno y organización del proyecto (ADR 0120 y 0121). Todo viaja dentro del `.estudio`, no se
 * dibuja ni se exporta, y dos copias del mismo proyecto se pueden juntar sin perder nada: cada cosa tiene un id
 * propio y nunca se borra de verdad (queda una marca), así que juntar es unir por id.
 */
export interface ReviewReply {
  id: string;
  author: string;
  /** Lo escribió un agente, no una persona. */
  agent?: true;
  at: number;
  text: string;
  editedAt?: number;
  /** Borrado por su autor. El texto se quita, la marca se queda para que juntar no lo resucite. */
  deleted?: number;
}

export interface CommentAnchor {
  /** Modo en el que se escribió (foto, vector, ui…). */
  space: string;
  layerId?: string;
  /** Punto señalado, en coordenadas del proyecto (en UI / Web, del lienzo infinito). */
  x?: number;
  y?: number;
  /** El mismo punto medido desde la capa, para que la marca la siga si se mueve. */
  dx?: number;
  dy?: number;
  /** Segundo señalado en Video o Motion. */
  time?: number;
}

export interface ReviewComment extends ReviewReply {
  anchor: CommentAnchor;
  replies: ReviewReply[];
  resolved?: { done: boolean; by: string; at: number };
}

export type ApprovalStatus = "approved" | "changes" | "withdrawn";

export interface Approval {
  id: string;
  author: string;
  at: number;
  status: ApprovalStatus;
  note?: string;
  /** Huella del diseño que se aprobó: si ya no coincide, el proyecto cambió después. */
  stamp: string;
}

export interface ReviewData {
  comments: ReviewComment[];
  /** Registro completo; vale el último de cada persona. */
  approvals: Approval[];
}

export interface ProjectInfo {
  client?: string;
  folder?: string;
  tags?: string[];
  /** Cuándo se cambió: al juntar gana lo más nuevo. */
  at: number;
}

export const REVIEW_LIMITS = { comments: 2000, replies: 500, approvals: 2000, text: 4000, name: 80, tags: 20 } as const;

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);
const id = (v: unknown): string | null => (typeof v === "string" && v.length > 0 && v.length <= 200 ? v : null);
const time = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e15 ? v : null);
const coord = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e7 ? v : null);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

function readReply(raw: unknown): ReviewReply | null {
  const o = rec(raw); if (!o) return null;
  const rid = id(o.id), author = str(o.author, REVIEW_LIMITS.name), at = time(o.at), text = str(o.text, REVIEW_LIMITS.text);
  if (!rid || !author || at === null || text === null) return null;
  const out: ReviewReply = { id: rid, author, at, text };
  if (o.agent === true) out.agent = true;
  const edited = time(o.editedAt), deleted = time(o.deleted);
  if (edited !== null) out.editedAt = edited;
  if (deleted !== null) { out.deleted = deleted; out.text = ""; }
  return out;
}

function readAnchor(raw: unknown): CommentAnchor {
  const o = rec(raw) ?? {};
  const out: CommentAnchor = { space: str(o.space, 40) || "foto" };
  const layerId = id(o.layerId);
  if (layerId) out.layerId = layerId;
  const x = coord(o.x), y = coord(o.y);
  if (x !== null && y !== null) {
    out.x = x; out.y = y;
    const dx = coord(o.dx), dy = coord(o.dy);
    if (layerId && dx !== null && dy !== null) { out.dx = dx; out.dy = dy; }
  }
  const t = time(o.time);
  if (t !== null) out.time = t;
  return out;
}

/** Lee la sección `review` de un archivo: lo que no se entiende se deja fuera. `undefined` si no queda nada. */
export function sanitizeReview(raw: unknown): ReviewData | undefined {
  const o = rec(raw); if (!o) return undefined;
  const seen = new Set<string>();
  const comments = list(o.comments, REVIEW_LIMITS.comments).flatMap((c): ReviewComment[] => {
    const base = readReply(c); const r = rec(c);
    if (!base || !r || seen.has(base.id)) return [];
    seen.add(base.id);
    const ids = new Set<string>();
    const replies = list(r.replies, REVIEW_LIMITS.replies).flatMap((x) => { const p = readReply(x); if (!p || ids.has(p.id)) return []; ids.add(p.id); return [p]; });
    const out: ReviewComment = { ...base, anchor: readAnchor(r.anchor), replies };
    const res = rec(r.resolved);
    if (res) { const by = str(res.by, REVIEW_LIMITS.name), at = time(res.at); if (by && at !== null) out.resolved = { done: res.done === true, by, at }; }
    return [out];
  });
  const got = new Set<string>();
  const approvals = list(o.approvals, REVIEW_LIMITS.approvals).flatMap((a): Approval[] => {
    const r = rec(a); if (!r) return [];
    const aid = id(r.id), author = str(r.author, REVIEW_LIMITS.name), at = time(r.at), stamp = str(r.stamp, 40);
    const status = r.status === "approved" || r.status === "changes" || r.status === "withdrawn" ? r.status : null;
    if (!aid || !author || at === null || stamp === null || !status || got.has(aid)) return [];
    got.add(aid);
    const note = str(r.note, REVIEW_LIMITS.text);
    return [{ id: aid, author, at, status, stamp, ...(note ? { note } : {}) }];
  });
  return comments.length || approvals.length ? { comments, approvals } : undefined;
}

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, REVIEW_LIMITS.name) : "");

/** Etiquetas sin vacías ni repetidas (sin distinguir mayúsculas ni acentos). */
export function cleanTags(tags: unknown): string[] {
  const seen = new Set<string>();
  return list(tags, 200).flatMap((t) => {
    const v = clean(t).slice(0, 40); const k = foldText(v);
    if (!v || seen.has(k)) return [];
    seen.add(k); return [v];
  }).slice(0, REVIEW_LIMITS.tags);
}

/** Para comparar y buscar: sin mayúsculas ni acentos. */
export const foldText = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function sanitizeInfo(raw: unknown): ProjectInfo | undefined {
  const o = rec(raw); if (!o) return undefined;
  const client = clean(o.client), folder = clean(o.folder), tags = cleanTags(o.tags), at = time(o.at) ?? 0;
  // Vaciarlo todo también es un dato: conserva la fecha para que al juntar no vuelva lo anterior.
  if (!client && !folder && !tags.length && !at) return undefined;
  return { ...(client ? { client } : {}), ...(folder ? { folder } : {}), ...(tags.length ? { tags } : {}), at };
}

export const newestInfo = (a: ProjectInfo | undefined, b: ProjectInfo | undefined): ProjectInfo | undefined =>
  !a ? b : !b ? a : b.at > a.at ? b : a;

/** De dos versiones de lo mismo: la borrada o la editada más tarde. El empate se rompe igual en cualquier orden. */
function newerText<T extends ReviewReply>(a: T, b: T): T {
  const rank = (x: T) => [x.deleted ? 1 : 0, x.editedAt ?? x.at, x.text] as const;
  const [ra, rb] = [rank(a), rank(b)];
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i]! > rb[i]! ? a : b;
  return a;
}

const byDate = (a: { at: number; id: string }, b: { at: number; id: string }) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function mergeById<T extends { id: string; at: number }>(a: T[], b: T[], both: (x: T, y: T) => T): T[] {
  const out = new Map(a.map((x) => [x.id, x]));
  for (const y of b) { const x = out.get(y.id); out.set(y.id, x ? both(x, y) : y); }
  return [...out.values()].sort(byDate);
}

function mergeComment(a: ReviewComment, b: ReviewComment): ReviewComment {
  const top = newerText(a, b);
  const resolved = !a.resolved ? b.resolved : !b.resolved ? a.resolved
    : b.resolved.at > a.resolved.at || (b.resolved.at === a.resolved.at && !b.resolved.done) ? b.resolved : a.resolved;
  const out: ReviewComment = { ...top, anchor: top.anchor, replies: mergeById(a.replies, b.replies, newerText) };
  if (resolved) out.resolved = resolved; else delete out.resolved;
  return out;
}

export function mergeReview(a: ReviewData | undefined, b: ReviewData | undefined): ReviewData | undefined {
  if (!a) return b;
  if (!b) return a;
  return { comments: mergeById(a.comments, b.comments, mergeComment), approvals: mergeById(a.approvals, b.approvals, (x) => x) };
}

/** Cuántas cosas trae `from` que `into` no tiene (comentarios, respuestas, vistos buenos, borrados o resueltos). */
export function reviewNews(into: ReviewData | undefined, from: ReviewData | undefined): number {
  if (!from) return 0;
  const have = new Map((into?.comments ?? []).map((c) => [c.id, c]));
  let n = 0;
  for (const c of from.comments) {
    const mine = have.get(c.id);
    if (!mine) { n += 1 + c.replies.length; continue; }
    const merged = mergeComment(mine, c);
    n += merged.replies.filter((r) => !mine.replies.some((m) => m.id === r.id && m.text === r.text && m.deleted === r.deleted)).length;
    if (merged.text !== mine.text || merged.deleted !== mine.deleted || !!merged.resolved?.done !== !!mine.resolved?.done) n++;
  }
  const ap = new Set((into?.approvals ?? []).map((a) => a.id));
  return n + from.approvals.filter((a) => !ap.has(a.id)).length;
}

/* ───── Cambios ───── */

const EMPTY: ReviewData = { comments: [], approvals: [] };
type Doc = { review?: ReviewData };

const withComments = <D extends Doc>(doc: D, fn: (c: ReviewComment[]) => ReviewComment[]): D => {
  const r = doc.review ?? EMPTY; const comments = fn(r.comments);
  return comments === r.comments ? doc : { ...doc, review: { ...r, comments } };
};
const onComment = <D extends Doc>(doc: D, commentId: string, fn: (c: ReviewComment) => ReviewComment): D =>
  withComments(doc, (all) => (all.some((c) => c.id === commentId) ? all.map((c) => (c.id === commentId ? fn(c) : c)) : all));

export interface Who { name: string; agent?: boolean }
const stamped = (rid: string, who: Who, text: string, at: number): ReviewReply =>
  ({ id: rid, author: who.name.slice(0, REVIEW_LIMITS.name), ...(who.agent ? { agent: true as const } : {}), at, text: text.slice(0, REVIEW_LIMITS.text) });

export const addComment = <D extends Doc>(doc: D, o: { id: string; who: Who; text: string; anchor: CommentAnchor; at?: number }): D =>
  withComments(doc, (all) => (all.length >= REVIEW_LIMITS.comments || all.some((c) => c.id === o.id)
    ? all : [...all, { ...stamped(o.id, o.who, o.text, o.at ?? Date.now()), anchor: o.anchor, replies: [] }]));

export const addReply = <D extends Doc>(doc: D, commentId: string, o: { id: string; who: Who; text: string; at?: number }): D =>
  onComment(doc, commentId, (c) => (c.replies.length >= REVIEW_LIMITS.replies || c.replies.some((r) => r.id === o.id)
    ? c : { ...c, replies: [...c.replies, stamped(o.id, o.who, o.text, o.at ?? Date.now())] }));

export const setResolved = <D extends Doc>(doc: D, commentId: string, done: boolean, by: string, at = Date.now()): D =>
  onComment(doc, commentId, (c) => ({ ...c, resolved: { done, by: by.slice(0, REVIEW_LIMITS.name), at } }));

/** Borra un comentario o, con `replyId`, una respuesta. */
export const removeComment = <D extends Doc>(doc: D, commentId: string, replyId?: string, at = Date.now()): D =>
  onComment(doc, commentId, (c) => (replyId
    ? { ...c, replies: c.replies.map((r) => (r.id === replyId ? { ...r, text: "", deleted: at } : r)) }
    : { ...c, text: "", deleted: at }));

export function addApproval<D extends Doc>(doc: D, a: Approval): D {
  const r = doc.review ?? EMPTY;
  if (r.approvals.length >= REVIEW_LIMITS.approvals) return doc;
  return { ...doc, review: { ...r, approvals: [...r.approvals, a] } };
}

/** El último visto bueno de cada persona, sin los retirados. */
export function currentApprovals(review: ReviewData | undefined): Approval[] {
  const last = new Map<string, Approval>();
  for (const a of [...(review?.approvals ?? [])].sort(byDate)) last.set(a.author, a);
  return [...last.values()].filter((a) => a.status !== "withdrawn");
}

/** Los que se muestran: ni borrados sin respuestas ni (si se piden solo abiertos) resueltos. */
export function visibleComments(review: ReviewData | undefined, which: "open" | "done" | "all" = "all"): ReviewComment[] {
  return (review?.comments ?? []).filter((c) => {
    if (c.deleted && !c.replies.some((r) => !r.deleted)) return false;
    return which === "all" || (which === "done") === !!c.resolved?.done;
  });
}

/** Dónde dibujar la marca: sigue a su capa si todavía existe. */
export function anchorPoint(a: CommentAnchor, layers: readonly { id: string; x: number; y: number }[]): { x: number; y: number } | null {
  if (a.x === undefined || a.y === undefined) return null;
  const l = a.layerId && a.dx !== undefined ? layers.find((x) => x.id === a.layerId) : undefined;
  return l ? { x: l.x + a.dx!, y: l.y + a.dy! } : { x: a.x, y: a.y };
}

/** ¿Lo único distinto son comentarios u organización? Entonces no es un cambio del diseño. */
export function onlyNotes<D extends object>(a: D, b: D): boolean {
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  const skip = new Set(["review", "info", "updatedAt"]);
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => skip.has(k) || x[k] === y[k]) && (x.review !== y.review || x.info !== y.info);
}
