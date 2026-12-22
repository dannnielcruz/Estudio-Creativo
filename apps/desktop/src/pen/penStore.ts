import { create } from "zustand";
import { LatencyMeter, parsePenEvent, toPenEvent, type PenEvent } from "./protocol";
import { PenInjector, patchPointerCapture } from "./inject";
import { openChannel, openNetChannel, type Channel } from "../multiwin/channel";

/** Papel de esta pantalla: tableta (envía el lápiz), lienzo (lo recibe) o ninguno. */
export type PenRole = "off" | "pad" | "canvas";
export interface LatencyView { median: number; p95: number; jitter: number; count: number }

export interface NetInfo { port: number; code: string; addrs: string[] }
interface PenState {
  role: PenRole;
  /** El lápiz viaja por red local (Rust) en vez de entre ventanas del mismo equipo. */
  net: boolean;
  netInfo: NetInfo | null;
  /** Estado de la conexión de red: esperando, conectada, bloqueada tras códigos erróneos, cerrada. */
  netState: "idle" | "listening" | "connected" | "locked" | "closed";
  /** Diálogo abierto: recibir (mostrar dirección y código) o conectar (pedirlos). */
  dialog: "none" | "receive" | "connect";
  setDialog(d: PenState["dialog"]): void;
  /** Receptor por red: empieza a escuchar y devuelve dirección y código. */
  listenNet(): Promise<void>;
  /** Emisor por red: se conecta al receptor. Lanza si falla. */
  connectNet(addr: string, code: string): Promise<void>;
  latency: LatencyView;
  /** Hay otra pantalla respondiendo. */
  linked: boolean;
  setRole(r: PenRole, net?: boolean): void;
  send(ev: PenEvent): void;
}

/**
 * Deja el papel anterior antes de abrir otra conexión, sin cerrar el diálogo. La parada en Rust se espera aquí:
 * si quedara pendiente, podría llegar después y cortar la conexión nueva.
 */
async function release(invoke: (cmd: string) => Promise<unknown>) {
  if (usePen.getState().net) {
    await invoke("pen_net_stop").catch(() => undefined);
    usePen.setState({ net: false });
  }
  usePen.getState().setRole("off");
}

const me = Math.random().toString(36).slice(2, 8);
let ch: Channel | null = null;
let injector: PenInjector | null = null;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let lastPong = 0;
const meter = new LatencyMeter();

export const usePen = create<PenState>((set, get) => ({
  role: "off", net: false, netInfo: null, netState: "idle", dialog: "none",
  setDialog(d) { set({ dialog: d }); },
  async listenNet() {
    // Ya se está escuchando: se conserva la misma dirección y código (y la tablet conectada).
    if (get().role === "canvas" && get().net && get().netInfo) return;
    const { invoke } = await import("@tauri-apps/api/core");
    await release(invoke);
    const info = await invoke<NetInfo>("pen_net_listen");
    set({ netInfo: info, net: true, netState: "listening" });
    get().setRole("canvas", true);
    void watchNetState();
  },
  async connectNet(addr, code) {
    const { invoke } = await import("@tauri-apps/api/core");
    await release(invoke);
    await invoke("pen_net_connect", { addr, code });
    set({ net: true });
    get().setRole("pad", true);
    void watchNetState();
  },
  latency: { median: 0, p95: 0, jitter: 0, count: 0 },
  linked: false,
  setRole(r, net = false) {
    clearInterval(pingTimer);
    injector?.reset();
    if (r === "off") {
      ch?.close(); ch = null;
      if (get().net) void import("@tauri-apps/api/core").then(({ invoke }) => invoke("pen_net_stop")).catch(() => undefined);
      set({ role: "off", linked: false, net: false, netInfo: null, netState: "idle" });
      return;
    }
    if (!ch) {
      ch = net ? openNetChannel() : openChannel("estudio-pen");
      ch.listen((m) => {
        if (m.from === me) return;
        if (m.t === "ready") { lastPong = Date.now(); set({ linked: true }); return; }
        const role = get().role;
        if (m.t === "pen" && role === "canvas") {
          const ev = parsePenEvent(m.ev); if (!ev) return;
          patchPointerCapture();
          (injector ??= new PenInjector()).feed(ev);
          if (ev.k === "down" && !get().net) ch?.post({ t: "pong", doc: "", from: me, to: m.from, at: m.at });
        } else if (m.t === "ping" && role === "canvas") {
          ch?.post({ t: "pong", doc: "", from: me, to: m.from, at: m.at });
        } else if (m.t === "pong" && (m.to === me || m.from === "net") && role === "pad") {
          const rtt = performance.now() - Number(m.at);
          if (rtt >= 0 && rtt < 10000) { meter.add(rtt); lastPong = Date.now(); set({ latency: { median: meter.median, p95: meter.p95, jitter: meter.jitter, count: meter.count }, linked: true }); }
        }
      });
    }
    if (r === "pad") pingTimer = setInterval(() => {
      ch?.post({ t: "ping", doc: "", from: me, at: performance.now() });
      if (Date.now() - lastPong > 3000) set({ linked: false });
    }, 1000);
    set({ role: r, linked: false });
  },
  send(ev) { ch?.post({ t: "pen", doc: "", from: me, ev, at: performance.now() }); },
}));

let unlistenState: (() => void) | null = null;
async function watchNetState() {
  unlistenState?.();
  const { listen } = await import("@tauri-apps/api/event");
  unlistenState = await listen<string>("pen-net-state", (e) => {
    const st = e.payload as PenState["netState"];
    usePen.setState({ netState: st, linked: st === "connected" ? true : usePen.getState().linked });
    if (st === "closed" && usePen.getState().role === "pad") usePen.getState().setRole("off");
  });
}

export { toPenEvent };
