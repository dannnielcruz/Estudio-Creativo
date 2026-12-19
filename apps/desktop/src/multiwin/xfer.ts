/**
 * Copiar capas entre proyectos abiertos en ventanas distintas (ADR 0056, bloque B).
 * Dos caminos: el menú Ventana ("Enviar a «proyecto»") y arrastrar una capa del panel fuera de la ventana
 * hasta soltarla sobre otra (se compara la posición de pantalla del soltar con el rectángulo de cada ventana).
 */
import { create } from "zustand";
import { extractLayers, insertLayers, remapPackage, type LayerPackage } from "@estudio/document";
import { selectedLayerIds, useApp } from "../store";
import { ensureAssets } from "../render";
import { materializeSources } from "../raster";
import { openChannel, type Channel, type SyncMsg } from "./channel";

export interface OtherWindow { id: string; docId: string; name: string; seen: number }
export const useXfer = create<{ others: OtherWindow[] }>(() => ({ others: [] }));

const me = Math.random().toString(36).slice(2, 8);
const PRESENCE_MS = 3000, GONE_MS = 8000;
let ch: Channel | null = null;

const myDoc = () => useApp.getState().doc;
const post = (t: string, extra: Record<string, unknown> = {}) => ch?.post({ t, doc: myDoc()?.id ?? "", from: me, ...extra });
const announce = () => { const d = myDoc(); if (d) post("presence", { name: d.name }); };

export function startXfer() {
  if (ch) return;
  ch = openChannel("estudio-xfer");
  ch.listen((m) => { if (m.from !== me) void onMsg(m); });
  window.addEventListener("pagehide", () => post("bye"));
  setInterval(() => {
    announce();
    const now = Date.now();
    const keep = useXfer.getState().others.filter((o) => now - o.seen < GONE_MS);
    if (keep.length !== useXfer.getState().others.length) useXfer.setState({ others: keep });
  }, PRESENCE_MS);
  post("who");
}

const inside = (sx: number, sy: number) => sx >= window.screenX && sx <= window.screenX + window.outerWidth && sy >= window.screenY && sy <= window.screenY + window.outerHeight;

async function receive(pkg: LayerPackage) {
  const st = useApp.getState();
  if (!st.doc || st.readOnly) return;
  const rp = remapPackage(pkg);
  await ensureAssets(insertLayers(st.doc, rp));
  st.commit(`Pegar desde «${pkg.from.name}»`, (d) => insertLayers(d, rp));
  st.setLayerSel(rp.layers.map((l) => l.id));
  st.toast(`Se copiaron ${rp.layers.length} ${rp.layers.length === 1 ? "capa" : "capas"} desde «${pkg.from.name}».`);
}

async function onMsg(m: SyncMsg) {
  if (m.t === "who") { announce(); return; }
  if (m.t === "presence") {
    const rest = useXfer.getState().others.filter((o) => o.id !== m.from);
    useXfer.setState({ others: [...rest, { id: m.from, docId: m.doc, name: String(m.name ?? "Proyecto"), seen: Date.now() }] });
    return;
  }
  if (m.t === "bye") { useXfer.setState({ others: useXfer.getState().others.filter((o) => o.id !== m.from) }); return; }
  if (m.t === "send" && m.to === me) { await receive(m.pkg as LayerPackage); return; }
  if (m.t === "drop") {
    const d = myDoc();
    if (!d || d.id === m.doc || !inside(Number(m.sx), Number(m.sy))) return;
    await receive(m.pkg as LayerPackage);
  }
}

async function packSelection(ids: string[]): Promise<LayerPackage | null> {
  const doc = myDoc(); if (!doc || !ids.length) return null;
  await materializeSources(doc);
  return extractLayers(doc, ids);
}

/** Menú: manda las capas elegidas a otra ventana. */
export async function sendSelectionTo(windowId: string) {
  const st = useApp.getState();
  const pkg = await packSelection(selectedLayerIds(st));
  if (!pkg) return st.toast("Elige primero las capas que quieres enviar.", "info");
  post("send", { to: windowId, pkg });
  st.toast(`Capas enviadas a «${useXfer.getState().others.find((o) => o.id === windowId)?.name ?? "otra ventana"}».`);
}

/** Al terminar de arrastrar una capa del panel: si se soltó fuera de esta ventana, se ofrece a las demás. */
export async function xferDragEnd(e: { screenX: number; screenY: number }, ids: string[]) {
  if (!ch || !useXfer.getState().others.length || inside(e.screenX, e.screenY)) return;
  const pkg = await packSelection(ids);
  if (pkg) post("drop", { sx: e.screenX, sy: e.screenY, pkg });
}
