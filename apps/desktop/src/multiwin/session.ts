/**
 * Sesión de proyecto compartido entre ventanas (ADR 0056).
 *
 * Anfitrión: conserva el historial canónico y el autoguardado. Espejos: aplican en pantalla al instante lo que
 * editan, lo proponen al anfitrión como parche y reciben de vuelta el flujo ordenado. Todo viaja como parches
 * por capa (`diffDocs`/`applyPatch`), no como copias del documento.
 */
import { create } from "zustand";
import { applyPatch, diffDocs, isEmptyPatch, type DocPatch, type StudioDocument } from "@estudio/document";
import { useApp, syncHooks, historyInfo } from "../store";
import { ensureAssets } from "../render";
import { materializeSources, paintState } from "../raster";
import { runningInTauri } from "../platform";
import type { WorkspaceId } from "../workspaces";
import { openChannel, type Channel, type SyncMsg } from "./channel";

type Hist = { labels: string[]; index: number };
interface SessionUi { role: "none" | "host" | "mirror" | "joining" | "failed"; windows: number; docId: string | null }
export const useSession = create<SessionUi>(() => ({ role: "none", windows: 1, docId: null }));

const me = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
const PING_MS = 2000, GONE_MS = 6500, LIVE_MS = 120;
let ch: Channel | null = null;
let docId: string | null = null;
let role: SessionUi["role"] = "none";
let hostId: string | null = null;
let lastSent: StudioDocument | null = null;
const peers = new Map<string, number>(); // id -> última señal
let chain: Promise<unknown> = Promise.resolve();
let liveTimer: ReturnType<typeof setTimeout> | undefined;
let lastLive = 0;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let joinTimer: ReturnType<typeof setTimeout> | undefined;
let joinWs: WorkspaceId = "foto";
let hostSeen = 0;

const enqueue = <T,>(fn: () => Promise<T> | T) => { const p = chain.then(fn, fn); chain = p.catch(() => undefined); return p; };
const post = (t: string, extra: Record<string, unknown> = {}) => { if (ch && docId) ch.post({ t, doc: docId, from: me, ...extra }); };
const setRole = (r: SessionUi["role"]) => { role = r; useSession.setState({ role: r, docId }); };
const countWindows = () => { const now = Date.now(); let n = 1; for (const [, t] of peers) if (now - t < GONE_MS) n++; useSession.setState({ windows: n }); };

async function withSources(doc: StudioDocument, patch: DocPatch): Promise<DocPatch> {
  if (patch.assets) await materializeSources(doc);
  return patch;
}

function start() {
  if (ch) return;
  ch = openChannel();
  ch.listen((m) => { if (m.from === me || m.doc !== docId) return; void enqueue(() => onMsg(m)); });
  pingTimer = setInterval(tick, PING_MS);
  window.addEventListener("pagehide", () => { post("bye", { host: role === "host" }); });
  syncHooks.local = onLocal;
  syncHooks.request = (op) => post("req", { op });
  syncHooks.leave = leave;
}

function leave() {
  post("bye", { host: role === "host" });
  clearInterval(pingTimer); clearTimeout(liveTimer); clearTimeout(joinTimer);
  syncHooks.local = undefined; syncHooks.request = undefined; syncHooks.leave = undefined;
  ch?.close(); ch = null; docId = null; hostId = null; lastSent = null; peers.clear();
  setRole("none"); useSession.setState({ windows: 1 });
}

function tick() {
  if (!docId) return;
  post("ping", { host: role === "host" });
  const now = Date.now();
  for (const [id, t] of peers) if (now - t > GONE_MS * 2) peers.delete(id);
  countWindows();
  if (role === "mirror" && hostSeen && now - hostSeen > GONE_MS) electHost();
}

/** El anfitrión desapareció: toma su lugar la ventana viva con el id menor. */
function electHost() {
  const now = Date.now();
  const alive = [me, ...[...peers].filter(([id, t]) => id !== hostId && now - t < GONE_MS).map(([id]) => id)].sort();
  hostSeen = now;
  hostId = alive[0];
  if (hostId === me) { useApp.getState().remote.promote(); lastSent = useApp.getState().doc; setRole("host"); post("new-host"); }
}

/** Esta ventana pasa a ser el anfitrión del proyecto actual (al abrir la primera ventana extra). */
export function startHosting() {
  const doc = useApp.getState().doc; if (!doc) return;
  if (role === "host" && docId === doc.id) return;
  if (docId && docId !== doc.id) leave();
  docId = doc.id; hostId = me; lastSent = doc;
  start(); setRole("host");
}

/** Abre otra ventana con el mismo proyecto y el modo indicado. */
export async function openInNewWindow(ws: WorkspaceId) {
  startHosting();
  if (!docId) return;
  if (runningInTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try { await invoke("open_window", { docId, ws }); } catch (e) { useApp.getState().toast("No se pudo abrir otra ventana: " + String(e), "error"); }
  } else {
    window.open(`${location.pathname}?join=${encodeURIComponent(docId)}&ws=${ws}`, "_blank", "popup,width=1280,height=800");
  }
}

/** Arranque de una ventana abierta con `?join=<id>&ws=<modo>`. */
export function joinFromUrl(): boolean {
  const p = new URLSearchParams(location.search);
  const id = p.get("join"); if (!id) return false;
  docId = id; joinWs = (p.get("ws") as WorkspaceId) || "foto";
  start(); setRole("joining");
  const ask = () => post("hello");
  ask();
  const retry = setInterval(() => { if (role === "joining") ask(); else clearInterval(retry); }, 1000);
  joinTimer = setTimeout(() => { if (role === "joining") { clearInterval(retry); setRole("failed"); } }, 10000);
  return true;
}

async function snapshotFor(): Promise<{ doc: StudioDocument; hist: Hist }> {
  const doc = useApp.getState().doc!;
  await materializeSources(doc);
  return { doc, hist: historyInfo() };
}

/** Cambio hecho en esta ventana: se envía como parche (el anfitrión lo difunde; el espejo lo propone). */
function onLocal(kind: "commit" | "preview" | "history", label?: string) {
  const st = useApp.getState();
  if (!docId || !st.doc || st.doc.id !== docId || role === "joining" || role === "failed" || role === "none") return;
  if (kind === "preview") {
    if (paintState.active) return;
    const wait = LIVE_MS - (Date.now() - lastLive);
    if (wait > 0) { if (!liveTimer) liveTimer = setTimeout(() => { liveTimer = undefined; flushLocal("preview"); }, wait); return; }
    flushLocal("preview"); return;
  }
  clearTimeout(liveTimer); liveTimer = undefined;
  flushLocal(kind, label);
}

function flushLocal(kind: "commit" | "preview" | "history", label?: string) {
  lastLive = Date.now();
  void enqueue(async () => {
    const doc = useApp.getState().doc; if (!doc || !lastSent) return;
    const patch = diffDocs(lastSent, doc);
    if (isEmptyPatch(patch) && kind !== "history") return;
    lastSent = doc;
    await withSources(doc, patch);
    if (role === "host") {
      if (kind === "preview") post("live", { origin: me, patch });
      else post("commit", { origin: me, label: kind === "history" ? null : label, patch, hist: historyInfo() });
    } else post("propose", { live: kind === "preview", label: label ?? "Edición", patch });
  });
}

async function applyIncoming(patch: DocPatch, label: string | null, hist?: Hist) {
  const st = useApp.getState();
  const cur = st.doc; if (!cur) return;
  const next = applyPatch(cur, patch);
  await ensureAssets(next);
  // La base "ya enviada" avanza solo con lo que llegó, para que lo editado aquí y aún sin enviar siga pendiente.
  if (lastSent) lastSent = applyPatch(lastSent, patch);
  st.remote.apply(next, label, hist);
}

async function onMsg(m: SyncMsg) {
  const now = Date.now();
  if (m.t === "ping" || m.t === "hello" || m.t === "snapshot" || m.t === "propose" || m.t === "commit" || m.t === "live") {
    if (m.t !== "snapshot") peers.set(m.from, now);
  }
  if (m.t === "ping") { if (m.host) { hostId = m.from; hostSeen = now; } countWindows(); return; }
  if (m.t === "bye") {
    peers.delete(m.from);
    if (m.host && role === "mirror") electHost();
    countWindows(); return;
  }
  if (m.t === "new-host") { hostId = m.from; hostSeen = now; return; }
  if (role === "host") {
    if (m.t === "hello") {
      const snap = await snapshotFor();
      post("snapshot", { to: m.from, snap, peers: [...peers.keys()] });
    } else if (m.t === "propose") {
      const patch = m.patch as DocPatch;
      if (m.live) { await applyIncoming(patch, null); post("live", { origin: m.from, patch }); }
      else { await applyIncoming(patch, String(m.label ?? "Edición"), undefined); post("commit", { origin: m.from, label: m.label, patch, hist: historyInfo() }); }
    } else if (m.t === "req") {
      const op = m.op as "undo" | "redo" | { jump: number };
      const s = useApp.getState();
      if (op === "undo") s.undo(); else if (op === "redo") s.redo(); else s.jumpHistory(op.jump);
    }
    return;
  }
  if (role === "joining" && m.t === "snapshot" && m.to === me) {
    clearTimeout(joinTimer);
    const snap = m.snap as { doc: StudioDocument; hist: Hist };
    await ensureAssets(snap.doc);
    hostId = m.from; hostSeen = now; lastSent = snap.doc;
    useApp.getState().remote.join(snap.doc, snap.hist, joinWs);
    setRole("mirror");
    return;
  }
  if (role === "mirror" && (m.t === "commit" || m.t === "live")) {
    hostSeen = now;
    const hist = m.hist as Hist | undefined;
    if (m.origin === me) { if (hist) useApp.setState({ histLabels: hist.labels, histIndex: hist.index }); return; }
    await applyIncoming(m.patch as DocPatch, null, hist);
  }
}
