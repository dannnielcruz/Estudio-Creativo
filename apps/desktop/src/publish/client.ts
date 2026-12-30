/** Puente con `src-tauri/src/publish/`. Los tokens nunca pasan por aquí de vuelta. */
import { invokeBytes } from "../ipcBytes";
import { create } from "zustand";
import { runningInTauri } from "../platform";

export type NetworkId = "facebook" | "youtube" | "instagram" | "linkedin" | "tiktok" | "pinterest" | "x";
export interface Connection { id: string; name: string; expires_at: number | null }
export interface NetworkStatus { network: NetworkId; label: string; enabled: boolean; account: Connection | null; expires_in_days: number | null; first_upload: boolean }
export interface PublishContent { message: string; title: string; images: string[]; video: string | null; privacy: string; made_for_kids: boolean | null }
export type Outcome = { kind: "published"; url: string | null; already: boolean } | { kind: "unknown"; message: string };

const REAUTH = "REAUTH:";
export class PublishError extends Error {
  constructor(message: string, readonly reauth: boolean) { super(message); }
}

/** Publicar solo existe en Mac y Windows: ahí hay llavero del sistema. */
export const canPublish = () => runningInTauri() && !/Android/i.test(navigator.userAgent);

async function call<T>(cmd: string, args?: Record<string, unknown> | Uint8Array): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  try { return await invoke<T>(cmd, args); }
  catch (e) {
    const text = typeof e === "string" ? e : (e as Error)?.message ?? "No se pudo completar.";
    throw new PublishError(text.replace(REAUTH, ""), text.startsWith(REAUTH));
  }
}

export const api = {
  open: (url: string) => call<void>("publish_open", { url }),
  status: () => call<NetworkStatus[]>("publish_status"),
  stage: (bytes: Uint8Array) => invokeBytes<string>("publish_stage", bytes),
  send: (network: NetworkId, post: string, content: PublishContent, notThere: boolean) => call<Outcome>("publish_send", { network, post, content, notThere }),
  facebookPages: (token: string) => call<{ id: string; name: string }[]>("publish_facebook_pages", { token }),
  facebookConnect: (token: string, page: string) => call<Connection>("publish_facebook_connect", { token, page }),
  instagramConnect: (token: string, page: string) => call<Connection>("publish_instagram_connect", { token, page }),
  linkedinConnect: (token: string) => call<Connection>("publish_linkedin_connect", { token }),
  youtubeConnect: (clientId: string, clientSecret: string) => call<Connection>("publish_youtube_connect", { clientId, clientSecret }),
  cancelConnect: () => call<void>("publish_cancel_connect"),
  test: (network: NetworkId) => call<Connection>("publish_test", { network }),
  disconnect: (network: NetworkId) => call<void>("publish_disconnect", { network }),
};

interface PublishState {
  /** Diálogo abierto: cuentas (con la red a mostrar) o confirmación de una publicación. */
  accounts: NetworkId | null;
  confirm: string | null;
  networks: NetworkStatus[];
  openAccounts: (n?: NetworkId) => void;
  openConfirm: (postId: string) => void;
  close: () => void;
  refresh: () => Promise<void>;
}

export const usePublish = create<PublishState>((set) => ({
  accounts: null, confirm: null, networks: [],
  openAccounts: (n = "facebook") => set({ accounts: n }),
  openConfirm: (confirm) => set({ confirm }),
  close: () => set({ accounts: null, confirm: null }),
  refresh: async () => { if (canPublish()) set({ networks: await api.status() }); },
}));

export const expiryWarning = (n: NetworkStatus): string | null => {
  const d = n.expires_in_days;
  if (d === null || !n.account) return null;
  const when = d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`;
  // El token de página no vence; lo que Meta puede cortar es el acceso a datos, 90 días después.
  if (n.network === "facebook" || n.network === "instagram")
    return d < 0 ? `Puede que Meta ya haya cortado el acceso de ${n.label}. Vuelve a conectar la cuenta.` : `Meta puede cortar el acceso de ${n.label} ${when}. Vuelve a conectar la cuenta para renovarlo.`;
  return d < 0 ? `El permiso de ${n.label} venció. Vuelve a conectar la cuenta.` : `El permiso de ${n.label} vence ${when}. Vuelve a conectar la cuenta.`;
};
